from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from typing import Deque, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.database import utc_now
from app.models import Alert
from app.sources.base import SourceKind


@dataclass
class _SourceAlertState:
    confirmed_level: Optional[str] = None
    pending_level: Optional[str] = None
    pending_count: int = 0
    recent_valid_samples: Deque[Tuple[datetime, float]] = field(default_factory=deque)


class AlertEngine:
    """
    Stateful alert engine implementing:
    - 3-reading confirmation window for state transitions
    - One active (unresolved) alert per (source, type)
    - Automatic resolution when the triggering condition clears
    - Optional rapid-rise rate detection
    - Acknowledgement independent of resolution
    """

    def __init__(self, confirmation_count: int = 3, rapid_rise_window_s: float = 10.0) -> None:
        self._confirmation_count = max(1, confirmation_count)
        self._rapid_rise_window_s = rapid_rise_window_s
        self._states: Dict[str, _SourceAlertState] = {
            "hardware": _SourceAlertState(),
            "simulation": _SourceAlertState(),
        }

    def reset_source(self, source: SourceKind) -> None:
        self._states[source] = _SourceAlertState()

    def get_confirmed_level(self, source: SourceKind) -> Optional[str]:
        return self._states[source].confirmed_level

    def process_reading(
        self,
        session: Session,
        source: SourceKind,
        classified_level: str,
        valid: bool,
        distance_cm: Optional[float],
        timestamp: datetime,
        rapid_rise_enabled: bool = True,
        rapid_rise_cm_per_min: float = 10.0,
    ) -> List[Alert]:
        """Process one classified reading and return newly created or resolved Alert objects."""
        state = self._states[source]
        changed_alerts: List[Alert] = []

        target_level = classified_level if valid else "UNKNOWN"

        if target_level == state.confirmed_level:
            state.pending_level = None
            state.pending_count = 0
        else:
            if state.pending_level == target_level:
                state.pending_count += 1
            else:
                state.pending_level = target_level
                state.pending_count = 1

            if state.pending_count >= self._confirmation_count:
                state.confirmed_level = target_level
                state.pending_level = None
                state.pending_count = 0
                changed_alerts.extend(
                    self._apply_confirmed_level(session, source, target_level, distance_cm, timestamp)
                )

        if valid and distance_cm is not None:
            changed_alerts.extend(
                self._evaluate_rapid_rise(
                    session=session,
                    source=source,
                    state=state,
                    distance_cm=distance_cm,
                    timestamp=timestamp,
                    enabled=rapid_rise_enabled,
                    threshold_cm_per_min=rapid_rise_cm_per_min,
                )
            )

        return changed_alerts

    def on_unexpected_disconnect(
        self, session: Session, source: SourceKind, reason: Optional[str], timestamp: Optional[datetime] = None
    ) -> List[Alert]:
        ts = timestamp or utc_now()
        desc = reason or "Sensor device disconnected unexpectedly."
        alert = self._ensure_active_alert(
            session=session,
            source=source,
            alert_type="DEVICE_DISCONNECTED",
            severity="warning",
            description=desc,
            timestamp=ts,
        )
        return [alert] if alert is not None else []

    def on_reconnected(
        self, session: Session, source: SourceKind, timestamp: Optional[datetime] = None
    ) -> List[Alert]:
        ts = timestamp or utc_now()
        resolved = self._resolve_alert_type(session, source, "DEVICE_DISCONNECTED", ts)
        return [resolved] if resolved is not None else []

    def acknowledge_alert(self, session: Session, alert_id: int) -> Optional[Alert]:
        alert = session.get(Alert, alert_id)
        if alert is None:
            return None
        if not alert.acknowledged:
            alert.acknowledged = True
            alert.acknowledged_at = utc_now()
            session.flush()
        return alert

    def acknowledge_all(self, session: Session, source: SourceKind) -> List[Alert]:
        unacked = (
            session.query(Alert)
            .filter(Alert.source == source, Alert.acknowledged.is_(False))
            .all()
        )
        now = utc_now()
        for alert in unacked:
            alert.acknowledged = True
            alert.acknowledged_at = now
        session.flush()
        return unacked

    def _apply_confirmed_level(
        self,
        session: Session,
        source: SourceKind,
        level: str,
        distance_cm: Optional[float],
        timestamp: datetime,
    ) -> List[Alert]:
        events: List[Alert] = []

        if level == "SAFE":
            for t in ("CRITICAL", "WATCH", "SENSOR_FAULT"):
                res = self._resolve_alert_type(session, source, t, timestamp)
                if res is not None:
                    events.append(res)
            return events

        if level == "WATCH":
            for t in ("CRITICAL", "SENSOR_FAULT"):
                res = self._resolve_alert_type(session, source, t, timestamp)
                if res is not None:
                    events.append(res)
            dist_txt = f"{distance_cm:.1f} cm" if distance_cm is not None else "unknown distance"
            created = self._ensure_active_alert(
                session=session,
                source=source,
                alert_type="WATCH",
                severity="warning",
                description=f"Water level entered WATCH threshold ({dist_txt} from sensor).",
                timestamp=timestamp,
            )
            if created is not None:
                events.append(created)
            return events

        if level == "CRITICAL":
            for t in ("WATCH", "SENSOR_FAULT"):
                res = self._resolve_alert_type(session, source, t, timestamp)
                if res is not None:
                    events.append(res)
            dist_txt = f"{distance_cm:.1f} cm" if distance_cm is not None else "unknown distance"
            created = self._ensure_active_alert(
                session=session,
                source=source,
                alert_type="CRITICAL",
                severity="critical",
                description=f"CRITICAL water level reached ({dist_txt} from sensor). Immediate inspection required.",
                timestamp=timestamp,
            )
            if created is not None:
                events.append(created)
            return events

        # level == "UNKNOWN" (confirmed sensor fault after consecutive invalid readings)
        # Do not resolve an active CRITICAL alert during echo loss so critical status stays visible.
        created = self._ensure_active_alert(
            session=session,
            source=source,
            alert_type="SENSOR_FAULT",
            severity="warning",
            description="Ultrasonic sensor echo lost or out of valid range (2–400 cm).",
            timestamp=timestamp,
        )
        if created is not None:
            events.append(created)
        return events

    def _evaluate_rapid_rise(
        self,
        session: Session,
        source: SourceKind,
        state: _SourceAlertState,
        distance_cm: float,
        timestamp: datetime,
        enabled: bool,
        threshold_cm_per_min: float,
    ) -> List[Alert]:
        if not enabled:
            state.recent_valid_samples.clear()
            res = self._resolve_alert_type(session, source, "RAPID_RISE", timestamp)
            return [res] if res is not None else []

        state.recent_valid_samples.append((timestamp, distance_cm))
        while state.recent_valid_samples:
            oldest_ts, _ = state.recent_valid_samples[0]
            if (timestamp - oldest_ts).total_seconds() > self._rapid_rise_window_s:
                state.recent_valid_samples.popleft()
            else:
                break

        if len(state.recent_valid_samples) < 2:
            return []

        oldest_ts, oldest_dist = state.recent_valid_samples[0]
        elapsed_s = (timestamp - oldest_ts).total_seconds()
        if elapsed_s < 3.0:
            return []

        # Distance dropping means water level is rising
        drop_cm = oldest_dist - distance_cm
        rate_cm_per_min = (drop_cm / elapsed_s) * 60.0

        if rate_cm_per_min >= threshold_cm_per_min:
            created = self._ensure_active_alert(
                session=session,
                source=source,
                alert_type="RAPID_RISE",
                severity="warning",
                description=(
                    f"Rapid water rise detected ({rate_cm_per_min:.1f} cm/min, "
                    f"threshold {threshold_cm_per_min:.1f} cm/min)."
                ),
                timestamp=timestamp,
            )
            return [created] if created is not None else []

        if rate_cm_per_min < threshold_cm_per_min * 0.5:
            res = self._resolve_alert_type(session, source, "RAPID_RISE", timestamp)
            return [res] if res is not None else []

        return []

    def _ensure_active_alert(
        self,
        session: Session,
        source: SourceKind,
        alert_type: str,
        severity: str,
        description: str,
        timestamp: datetime,
    ) -> Optional[Alert]:
        existing = (
            session.query(Alert)
            .filter(
                Alert.source == source,
                Alert.type == alert_type,
                Alert.resolved_at.is_(None),
            )
            .first()
        )
        if existing is not None:
            return None

        alert = Alert(
            type=alert_type,
            severity=severity,
            description=description,
            source=source,
            created_at=timestamp,
            resolved_at=None,
            acknowledged=False,
            acknowledged_at=None,
        )
        session.add(alert)
        session.flush()
        return alert

    def _resolve_alert_type(
        self,
        session: Session,
        source: SourceKind,
        alert_type: str,
        timestamp: datetime,
    ) -> Optional[Alert]:
        active = (
            session.query(Alert)
            .filter(
                Alert.source == source,
                Alert.type == alert_type,
                Alert.resolved_at.is_(None),
            )
            .first()
        )
        if active is None:
            return None
        active.resolved_at = timestamp
        session.flush()
        return active
