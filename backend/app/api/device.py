from typing import List

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import get_container
from app.container import AppContainer
from app.database import session_scope
from app.models import Config
from app.schemas import DeviceConnectRequest, DeviceStatusOut, PortInfoOut
from app.sources.serial_source import list_serial_ports

router = APIRouter(tags=["device"])


def _require_hardware_mode(container: AppContainer) -> None:
    if container.pipeline.active_mode != "hardware":
        raise HTTPException(
            status_code=409,
            detail="Switch to hardware mode explicitly before controlling the Arduino connection.",
        )


@router.get("/ports", response_model=List[PortInfoOut])
def get_ports():
    return [
        PortInfoOut(device=p.device, description=p.description, hwid=p.hwid)
        for p in list_serial_ports()
    ]


@router.post("/device/connect", response_model=DeviceStatusOut)
def connect_device(
    req: DeviceConnectRequest,
    container: AppContainer = Depends(get_container),
):
    _require_hardware_mode(container)
    with session_scope(container.session_factory) as session:
        hw_cfg = session.query(Config).filter(Config.source == "hardware").one()
        watch_cm = hw_cfg.watch_cm
        critical_cm = hw_cfg.critical_cm

    container.serial_source.connect(
        port=req.port,
        baud_rate=req.baud_rate,
        watch_cm=watch_cm,
        critical_cm=critical_cm,
    )
    return container.pipeline.serialize_device_status("hardware")  # type: ignore[return-value]


@router.post("/device/disconnect", response_model=DeviceStatusOut)
def disconnect_device(container: AppContainer = Depends(get_container)):
    _require_hardware_mode(container)
    container.serial_source.stop()
    return container.pipeline.serialize_device_status("hardware")  # type: ignore[return-value]


@router.get("/serial/console")
def get_serial_console(container: AppContainer = Depends(get_container)):
    return {"lines": container.pipeline.get_raw_console_history()}
