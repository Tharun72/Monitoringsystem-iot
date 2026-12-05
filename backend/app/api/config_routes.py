from typing import Dict, Optional

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_container
from app.container import AppContainer
from app.database import session_scope
from app.models import Config
from app.schemas import ConfigOut, ConfigUpdateRequest, ModeResponse, ModeSwitchRequest, SourceType

router = APIRouter(tags=["config"])


def _to_config_out(cfg: Config) -> ConfigOut:
    return ConfigOut(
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


@router.get("/config", response_model=ConfigOut)
def get_config(
    source: Optional[SourceType] = Query(None),
    container: AppContainer = Depends(get_container),
):
    target_source: SourceType = source or container.pipeline.active_mode
    with session_scope(container.session_factory) as session:
        cfg = session.query(Config).filter(Config.source == target_source).one()
        return _to_config_out(cfg)


@router.get("/configs", response_model=Dict[SourceType, ConfigOut])
def get_all_configs(container: AppContainer = Depends(get_container)):
    with session_scope(container.session_factory) as session:
        rows = session.query(Config).all()
        return {r.source: _to_config_out(r) for r in rows}  # type: ignore[dict-item]


@router.put("/config", response_model=ConfigOut)
def update_config(
    req: ConfigUpdateRequest,
    source: Optional[SourceType] = Query(None),
    container: AppContainer = Depends(get_container),
):
    target_source: SourceType = req.source or source or container.pipeline.active_mode
    with session_scope(container.session_factory) as session:
        cfg = session.query(Config).filter(Config.source == target_source).one()
        cfg.watch_cm = req.watch_cm
        cfg.critical_cm = req.critical_cm
        cfg.hysteresis_cm = req.hysteresis_cm
        cfg.sensor_height_cm = req.sensor_height_cm
        cfg.persist_interval_s = req.persist_interval_s
        cfg.stale_after_s = req.stale_after_s
        cfg.rapid_rise_enabled = req.rapid_rise_enabled
        cfg.rapid_rise_cm_per_min = req.rapid_rise_cm_per_min
        cfg.boundary_inclusive = req.boundary_inclusive
        session.flush()
        out = _to_config_out(cfg)

    if target_source == "hardware":
        container.serial_source.apply_thresholds(req.watch_cm, req.critical_cm)

    container.ws_manager.broadcast_threadsafe(
        "config_updated",
        {
            "active_mode": container.pipeline.active_mode,
            "config": out.model_dump(mode="json"),
        },
    )
    return out


@router.get("/mode", response_model=ModeResponse)
def get_mode(container: AppContainer = Depends(get_container)):
    return ModeResponse(active_mode=container.pipeline.active_mode)


@router.post("/mode", response_model=ModeResponse)
def set_mode(req: ModeSwitchRequest, container: AppContainer = Depends(get_container)):
    current = container.pipeline.active_mode
    if req.mode != current:
        if req.mode == "simulation":
            container.serial_source.stop()
            container.pipeline.set_active_mode("simulation")
            container.simulation_source.start()
        else:
            container.simulation_source.stop()
            container.pipeline.set_active_mode("hardware")

    with session_scope(container.session_factory) as session:
        cfg = session.query(Config).filter(Config.source == req.mode).one()
        cfg_out = _to_config_out(cfg)
        reading_data = container.pipeline.serialize_live_reading(req.mode, cfg)
        device_data = container.pipeline.serialize_device_status(req.mode)

    container.ws_manager.broadcast_threadsafe(
        "config_updated",
        {
            "active_mode": req.mode,
            "config": cfg_out.model_dump(mode="json"),
        },
    )
    container.ws_manager.broadcast_threadsafe("device_status", device_data)
    container.ws_manager.broadcast_threadsafe("reading", reading_data)
    return ModeResponse(active_mode=req.mode)
