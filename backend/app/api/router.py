from fastapi import APIRouter

from app.api import alerts, config_routes, device, health, readings, simulation

api_router = APIRouter(prefix="/api")
api_router.include_router(health.router)
api_router.include_router(readings.router)
api_router.include_router(alerts.router)
api_router.include_router(device.router)
api_router.include_router(config_routes.router)
api_router.include_router(simulation.router)
