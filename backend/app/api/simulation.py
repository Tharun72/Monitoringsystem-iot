from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import get_container
from app.container import AppContainer
from app.schemas import (
    SimulationDemoRequest,
    SimulationDistanceRequest,
    SimulationScenarioRequest,
    SimulationStateOut,
)

router = APIRouter(prefix="/simulation", tags=["simulation"])


def _require_simulation_mode(container: AppContainer) -> None:
    if container.pipeline.active_mode != "simulation":
        raise HTTPException(
            status_code=409,
            detail="Switch to simulation mode explicitly before controlling the simulator.",
        )


@router.get("/state", response_model=SimulationStateOut)
def get_simulation_state(container: AppContainer = Depends(get_container)):
    return container.simulation_source.get_state()


@router.post("/scenario", response_model=SimulationStateOut)
def set_simulation_scenario(
    req: SimulationScenarioRequest,
    container: AppContainer = Depends(get_container),
):
    _require_simulation_mode(container)
    container.simulation_source.set_scenario(req.scenario)
    return container.simulation_source.get_state()


@router.post("/demo", response_model=SimulationStateOut)
def control_simulation_demo(
    req: SimulationDemoRequest,
    container: AppContainer = Depends(get_container),
):
    _require_simulation_mode(container)
    if req.action == "start":
        container.simulation_source.start_demo()
    else:
        container.simulation_source.stop_demo()
    return container.simulation_source.get_state()


@router.post("/distance", response_model=SimulationStateOut)
def set_simulation_distance(
    req: SimulationDistanceRequest,
    container: AppContainer = Depends(get_container),
):
    _require_simulation_mode(container)
    container.simulation_source.set_manual_distance(req.distance_cm)
    return container.simulation_source.get_state()
