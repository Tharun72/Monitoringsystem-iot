import time

from fastapi import APIRouter, Depends
from sqlalchemy import text

from app.api.deps import get_container
from app.container import AppContainer
from app.database import session_scope
from app.models import Alert, Config, Reading
from app.schemas import ConfigOut, SystemDiagnosticsOut, SystemStateOut

router = APIRouter(tags=["health"])


@router.get("/health")
def get_health(container: AppContainer = Depends(get_container)):
    db_ok = False
    try:
        with session_scope(container.session_factory) as session:
            session.execute(text("SELECT 1"))
            db_ok = True
    except Exception:
        db_ok = False

    mode = container.pipeline.active_mode
    dev = container.pipeline.serialize_device_status(mode)
    return {
        "status": "ok" if db_ok else "degraded",
        "database_ok": db_ok,
        "active_mode": mode,
        "device_status": dev["status"],
        "ws_clients": container.ws_manager.client_count,
    }


@router.get("/state", response_model=SystemStateOut)
def get_state(container: AppContainer = Depends(get_container)):
    mode = container.pipeline.active_mode
    with session_scope(container.session_factory) as session:
        cfg = session.query(Config).filter(Config.source == mode).one()
        reading_data = container.pipeline.serialize_live_reading(mode, cfg)
        device_data = container.pipeline.serialize_device_status(mode)
        active_alert_count = (
            session.query(Alert)
            .filter(Alert.source == mode, Alert.resolved_at.is_(None))
            .count()
        )
        unack_count = (
            session.query(Alert)
            .filter(Alert.source == mode, Alert.acknowledged.is_(False))
            .count()
        )
        cfg_out = ConfigOut(
            source=cfg.source,  # type: ignore[arg-type]
            watch_cm=cfg.watch_cm,
            critical_cm=cfg.critical_cm,
            hysteresis_cm=cfg.hysteresis_cm,
            sensor_height_cm=cfg.sensor_height_cm,
            persist_interval_s=cfg.persist_interval_s,
            stale_after_s=cfg.stale_after_s,
            rapid_rise_enabled=cfg.rapid_rise_enabled,
            rapid_rise_cm_per_min=cfg.rapid_rise_cm_per_min,
            boundary_inclusive=cfg.boundary_inclusive,
        )

    return SystemStateOut(
        active_mode=mode,
        reading=reading_data,  # type: ignore[arg-type]
        device=device_data,  # type: ignore[arg-type]
        config=cfg_out,
        active_alert_count=active_alert_count,
        unacknowledged_alert_count=unack_count,
        simulation=container.simulation_source.get_state(),
    )


@router.get("/system", response_model=SystemDiagnosticsOut)
def get_system_diagnostics(container: AppContainer = Depends(get_container)):
    db_ok = False
    hw_count = 0
    sim_count = 0
    try:
        with session_scope(container.session_factory) as session:
            session.execute(text("SELECT 1"))
            db_ok = True
            hw_count = session.query(Reading).filter(Reading.source == "hardware").count()
            sim_count = session.query(Reading).filter(Reading.source == "simulation").count()
    except Exception:
        db_ok = False

    mode = container.pipeline.active_mode
    snap = container.pipeline.get_snapshot(mode)
    return SystemDiagnosticsOut(
        backend_version="1.0.0",
        uptime_s=round(time.monotonic() - container.started_at, 1),
        database_ok=db_ok,
        active_mode=mode,
        ws_clients=container.ws_manager.client_count,
        device=container.pipeline.serialize_device_status(mode),  # type: ignore[arg-type]
        last_reading_at=snap.last_reading_at,
        total_readings_hardware=hw_count,
        total_readings_simulation=sim_count,
    )
