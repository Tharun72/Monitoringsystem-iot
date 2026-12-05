from collections import deque
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Callable, Deque, Dict, Optional

from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker

from app.database import session_scope, utc_now
from app.models import Alert, Config, Device, Reading, SystemState
from app.services.alert_engine import AlertEngine
from app.services.classifier import classify_distance, compute_water_level_cm, is_valid_distance
from app.sources.base import DeviceLifecycleEvent, RawReadingFrame, RawSerialLineEvent, SourceKind


@dataclass
class SourceRuntimeSnapshot:
    source: SourceKind
    connected: bool = False
    device_status: str = "DISCONNECTED"
    port: Optional[str] = None
    baud_rate: int = 9600
    fw_version: Optional[str] = None
    threshold_sync_status: str = "UNSYNCED"
    last_error: Optional[str] = None
    malformed_count: int = 0

    distance_cm: Optional[float] = None
    water_level_cm: Optional[float] = None
    raw_level: str = "UNKNOWN"
    confirmed_level: Optional[str] = None
    effective_status: str = "OFFLINE"
    valid: bool = False
    stale: bool = False
    seq: int = 0
    last_reading_at: Optional[datetime] = None
    last_valid_reading_at: Optional[datetime] = None

    last_persisted_at: Optional[datetime] = None
    last_persisted_level: Optional[str] = None
    last_persisted_valid: Optional[bool] = None
    last_valid_level_for_hysteresis: Optional[str] = None


class PipelineService:
    """
    Central coordinator feeding both SerialSource and SimulationSource through identical
    validation, hysteresis classification, alert evaluation, persistence throttling,
    stale detection, and WebSocket broadcasting.
    """

    def __init__(
        self,
        session_factory: sessionmaker,
        alert_engine: Optional[AlertEngine] = None,
        on_event: Optional[Callable[[str, Dict[str, Any]], None]] = None,
    ) -> None:
        self._session_factory = session_factory
        self._alert_engine = alert_engine or AlertEngine()
        self._on_event = on_event

        self._snapshots: Dict[SourceKind, SourceRuntimeSnapshot] = {
            "hardware": SourceRuntimeSnapshot(source="hardware"),
            "simulation": SourceRuntimeSnapshot(
                source="simulation",
                connected=True,
                device_status="CONNECTED",
                threshold_sync_status="SYNCED",
            ),
        }
        self._raw_console_buffer: Deque[Dict[str, Any]] = deque(maxlen=200)
        self._active_mode: SourceKind = self._load_active_mode()

    def _load_active_mode(self) -> SourceKind:
        try:
            with session_scope(self._session_factory) as session:
                st = session.get(SystemState, 1)
                if st and st.active_mode in ("hardware", "simulation"):
                    return st.active_mode  # type: ignore[return-value]
        except OperationalError:
            return "hardware"
        return "hardware"

    def reload_active_mode(self) -> SourceKind:
        self._active_mode = self._load_active_mode()
        return self._active_mode

    @property
    def active_mode(self) -> SourceKind:
        return self._active_mode

    @property
    def alert_engine(self) -> AlertEngine:
        return self._alert_engine

    def get_snapshot(self, source: Optional[SourceKind] = None) -> SourceRuntimeSnapshot:
        return self._snapshots[source or self._active_mode]

    def get_raw_console_history(self) -> list[Dict[str, Any]]:
        return list(self._raw_console_buffer)

    def set_active_mode(self, mode: SourceKind) -> SourceKind:
        if mode not in ("hardware", "simulation"):
            raise ValueError(f"Unsupported mode: {mode}")
        with session_scope(self._session_factory) as session:
            st = session.get(SystemState, 1)
            if st is None:
                st = SystemState(id=1, active_mode=mode)
                session.add(st)
            else:
                st.active_mode = mode
        self._active_mode = mode
        return mode

    def _emit(self, msg_type: str, data: Dict[str, Any]) -> None:
        if self._on_event is not None:
            self._on_event(msg_type, data)

    def _get_config(self, session, source: SourceKind) -> Config:
        cfg = session.query(Config).filter(Config.source == source).first()
        if cfg is None:
            raise RuntimeError(f"Missing Config row for source={source}")
        return cfg

    def handle_raw_serial_line(self, ev: RawSerialLineEvent) -> None:
        payload = {
            "line": ev.line,
            "valid": ev.valid,
            "reason": ev.reason,
            "timestamp": ev.timestamp.isoformat(),
        }
        self._raw_console_buffer.append(payload)
        self._emit("serial_raw", payload)

    def handle_lifecycle(self, ev: DeviceLifecycleEvent) -> None:
        snap = self._snapshots[ev.source]
        prev_status = snap.device_status
        snap.device_status = ev.status
        snap.connected = ev.status == "CONNECTED"
        snap.port = ev.port
        snap.baud_rate = ev.baud_rate or snap.baud_rate
        if ev.fw_version is not None:
            snap.fw_version = ev.fw_version
        if ev.threshold_sync_status is not None:
            snap.threshold_sync_status = ev.threshold_sync_status
        snap.last_error = ev.error
        snap.malformed_count = ev.malformed_count

        now = utc_now()
        alert_events: list[Alert] = []

        with session_scope(self._session_factory) as session:
            if ev.source == "hardware":
                dev = session.get(Device, 1)
                if dev is not None:
                    dev.port = ev.port
                    if ev.baud_rate is not None:
                        dev.baud_rate = ev.baud_rate
                    dev.status = ev.status
                    if ev.fw_version is not None:
                        dev.fw_version = ev.fw_version
                    if ev.threshold_sync_status is not None:
                        dev.threshold_sync_status = ev.threshold_sync_status
                    dev.last_error = ev.error
                    if ev.status == "CONNECTED" and prev_status != "CONNECTED":
                        dev.last_connected_at = now

            if ev.unexpected_disconnect:
                alert_events.extend(
                    self._alert_engine.on_unexpected_disconnect(session, ev.source, ev.error, now)
                )
                snap.effective_status = "OFFLINE"
                snap.valid = False
            elif ev.status in ("DISCONNECTED", "ERROR", "RECONNECTING", "CONNECTING"):
                snap.effective_status = "OFFLINE"
                if ev.status == "DISCONNECTED":
                    snap.valid = False
            elif ev.status == "CONNECTED" and prev_status != "CONNECTED":
                alert_events.extend(self._alert_engine.on_reconnected(session, ev.source, now))
                if snap.last_reading_at is None:
                    snap.effective_status = "OFFLINE"

        self._emit("device_status", self.serialize_device_status(ev.source))
        for alert in alert_events:
            self._emit("alert", self.serialize_alert(alert))

    def handle_reading(self, frame: RawReadingFrame) -> Dict[str, Any]:
        snap = self._snapshots[frame.source]
        snap.connected = True
        if snap.device_status != "CONNECTED":
            snap.device_status = "CONNECTED"

        alert_events: list[Alert] = []
        with session_scope(self._session_factory) as session:
            cfg = self._get_config(session, frame.source)
            valid = frame.valid and is_valid_distance(frame.distance_cm)

            if valid and frame.distance_cm is not None:
                classified = classify_distance(
                    distance_cm=frame.distance_cm,
                    prev_valid_level=snap.last_valid_level_for_hysteresis,
                    watch_cm=cfg.watch_cm,
                    critical_cm=cfg.critical_cm,
                    hysteresis_cm=cfg.hysteresis_cm,
                    boundary_inclusive=cfg.boundary_inclusive,
                )
                snap.last_valid_level_for_hysteresis = classified
                snap.distance_cm = round(float(frame.distance_cm), 2)
                snap.water_level_cm = compute_water_level_cm(snap.distance_cm, cfg.sensor_height_cm)
                snap.raw_level = classified
                snap.effective_status = classified
                snap.valid = True
                snap.stale = False
                snap.last_valid_reading_at = frame.timestamp
            else:
                classified = "UNKNOWN"
                snap.distance_cm = None
                snap.water_level_cm = None
                snap.raw_level = "UNKNOWN"
                snap.effective_status = "SENSOR_FAULT"
                snap.valid = False
                snap.stale = False

            snap.seq = frame.seq
            snap.last_reading_at = frame.timestamp

            alert_events.extend(
                self._alert_engine.process_reading(
                    session=session,
                    source=frame.source,
                    classified_level=classified,
                    valid=valid,
                    distance_cm=snap.distance_cm,
                    timestamp=frame.timestamp,
                    rapid_rise_enabled=cfg.rapid_rise_enabled,
                    rapid_rise_cm_per_min=cfg.rapid_rise_cm_per_min,
                )
            )
            snap.confirmed_level = self._alert_engine.get_confirmed_level(frame.source)

            should_persist = (
                snap.last_persisted_at is None
                or classified != snap.last_persisted_level
                or valid != snap.last_persisted_valid
                or (frame.timestamp - snap.last_persisted_at).total_seconds() >= cfg.persist_interval_s
            )

            if should_persist:
                session.add(
                    Reading(
                        distance_cm=snap.distance_cm,
                        level=classified,
                        valid=valid,
                        timestamp=frame.timestamp,
                        source=frame.source,
                    )
                )
                if frame.source == "hardware":
                    dev = session.get(Device, 1)
                    if dev is not None:
                        dev.last_reading_at = frame.timestamp
                snap.last_persisted_at = frame.timestamp
                snap.last_persisted_level = classified
                snap.last_persisted_valid = valid

            reading_payload = self.serialize_live_reading(frame.source, cfg)

        self._emit("reading", reading_payload)
        for alert in alert_events:
            self._emit("alert", self.serialize_alert(alert))

        return reading_payload

    def check_stale(self, now: Optional[datetime] = None) -> bool:
        """
        Check active source for staleness (> stale_after_s without a reading).
        Returns True if the state transitioned to STALE.
        """
        check_now = now or utc_now()
        source = self._active_mode
        snap = self._snapshots[source]

        if not snap.connected or snap.device_status != "CONNECTED":
            return False
        if snap.last_reading_at is None:
            return False

        with session_scope(self._session_factory) as session:
            cfg = self._get_config(session, source)
            age_s = (check_now - snap.last_reading_at).total_seconds()
            if age_s > cfg.stale_after_s and not snap.stale:
                snap.stale = True
                snap.effective_status = "STALE"
                payload = self.serialize_live_reading(source, cfg)
                self._emit("reading", payload)
                return True
        return False

    def serialize_live_reading(self, source: SourceKind, cfg: Config) -> Dict[str, Any]:
        snap = self._snapshots[source]
        return {
            "source": source,
            "distance_cm": snap.distance_cm,
            "water_level_cm": snap.water_level_cm,
            "sensor_height_cm": cfg.sensor_height_cm,
            "level": snap.raw_level,
            "confirmed_level": snap.confirmed_level,
            "effective_status": snap.effective_status,
            "valid": snap.valid,
            "stale": snap.stale,
            "seq": snap.seq,
            "timestamp": snap.last_reading_at.isoformat() if snap.last_reading_at else None,
            "last_valid_at": (
                snap.last_valid_reading_at.isoformat() if snap.last_valid_reading_at else None
            ),
        }

    def serialize_device_status(self, source: Optional[SourceKind] = None) -> Dict[str, Any]:
        src = source or self._active_mode
        snap = self._snapshots[src]
        return {
            "source": src,
            "connected": snap.connected,
            "status": snap.device_status,
            "port": snap.port,
            "baud_rate": snap.baud_rate,
            "fw_version": snap.fw_version,
            "threshold_sync_status": snap.threshold_sync_status,
            "last_error": snap.last_error,
            "malformed_count": snap.malformed_count,
            "last_reading_at": (
                snap.last_reading_at.isoformat() if snap.last_reading_at else None
            ),
        }

    @staticmethod
    def serialize_alert(alert: Alert) -> Dict[str, Any]:
        return {
            "id": alert.id,
            "type": alert.type,
            "severity": alert.severity,
            "description": alert.description,
            "source": alert.source,
            "created_at": alert.created_at.isoformat(),
            "resolved_at": alert.resolved_at.isoformat() if alert.resolved_at else None,
            "acknowledged": alert.acknowledged,
            "acknowledged_at": (
                alert.acknowledged_at.isoformat() if alert.acknowledged_at else None
            ),
        }
