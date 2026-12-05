from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.deps import get_container
from app.container import AppContainer
from app.database import session_scope
from app.models import Alert
from app.schemas import AlertOut, AlertsPageOut, SourceType

router = APIRouter(tags=["alerts"])


def _to_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _to_alert_out(a: Alert) -> AlertOut:
    return AlertOut(
        id=a.id,
        type=a.type,
        severity=a.severity,
        description=a.description,
        source=a.source,  # type: ignore[arg-type]
        created_at=a.created_at,
        resolved_at=a.resolved_at,
        acknowledged=a.acknowledged,
        acknowledged_at=a.acknowledged_at,
    )


@router.get("/alerts", response_model=AlertsPageOut)
def list_alerts(
    source: Optional[SourceType] = Query(None),
    severity: Optional[str] = Query(None),
    type: Optional[str] = Query(None),
    status: Literal["active", "resolved", "all"] = Query("all"),
    acknowledged: Optional[bool] = Query(None),
    start: Optional[datetime] = Query(None),
    end: Optional[datetime] = Query(None),
    limit: int = Query(200, ge=1, le=2000),
    offset: int = Query(0, ge=0),
    container: AppContainer = Depends(get_container),
):
    target_source: SourceType = source or container.pipeline.active_mode
    start_utc = _to_utc(start)
    end_utc = _to_utc(end)

    with session_scope(container.session_factory) as session:
        q = session.query(Alert).filter(Alert.source == target_source)
        if severity:
            q = q.filter(Alert.severity == severity)
        if type:
            q = q.filter(Alert.type == type)
        if status == "active":
            q = q.filter(Alert.resolved_at.is_(None))
        elif status == "resolved":
            q = q.filter(Alert.resolved_at.is_not(None))
        if acknowledged is not None:
            q = q.filter(Alert.acknowledged.is_(acknowledged))
        if start_utc is not None:
            q = q.filter(Alert.created_at >= start_utc)
        if end_utc is not None:
            q = q.filter(Alert.created_at <= end_utc)

        total = q.count()
        rows = q.order_by(Alert.created_at.desc()).offset(offset).limit(limit).all()
        items = [_to_alert_out(a) for a in rows]

    return AlertsPageOut(source=target_source, total=total, items=items)


@router.post("/alerts/{alert_id}/acknowledge", response_model=AlertOut)
def acknowledge_alert(alert_id: int, container: AppContainer = Depends(get_container)):
    with session_scope(container.session_factory) as session:
        alert = container.pipeline.alert_engine.acknowledge_alert(session, alert_id)
        if alert is None:
            raise HTTPException(status_code=404, detail="Alert not found")
        payload = container.pipeline.serialize_alert(alert)
        out = _to_alert_out(alert)

    container.ws_manager.broadcast_threadsafe("alert", payload)
    return out


@router.post("/alerts/acknowledge-all")
def acknowledge_all_alerts(
    source: Optional[SourceType] = Query(None),
    container: AppContainer = Depends(get_container),
):
    target_source: SourceType = source or container.pipeline.active_mode
    with session_scope(container.session_factory) as session:
        updated = container.pipeline.alert_engine.acknowledge_all(session, target_source)
        payloads = [container.pipeline.serialize_alert(a) for a in updated]

    for p in payloads:
        container.ws_manager.broadcast_threadsafe("alert", p)
    return {"acknowledged_count": len(payloads), "source": target_source}
