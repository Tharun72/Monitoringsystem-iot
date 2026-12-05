import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Callable, Optional

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.router import api_router
from app.container import AppContainer
from app.database import SessionLocal, init_db
from app.services.pipeline import PipelineService
from app.services.ws_manager import WebSocketManager
from app.sources.serial_source import SerialPortLike, SerialSource, default_serial_factory
from app.sources.simulation_source import SimulationSource

logger = logging.getLogger(__name__)


def create_app(
    session_factory=None,
    serial_factory: Callable[[str, int, float], SerialPortLike] = default_serial_factory,
    enable_background_tasks: bool = True,
    frontend_dist_dir: Optional[Path] = None,
) -> FastAPI:
    sf = session_factory or SessionLocal
    owns_default_db = session_factory is None

    ws_manager = WebSocketManager()
    pipeline = PipelineService(
        session_factory=sf,
        on_event=ws_manager.broadcast_threadsafe,
    )
    serial_source = SerialSource(
        on_reading=pipeline.handle_reading,
        on_lifecycle=pipeline.handle_lifecycle,
        on_raw_line=pipeline.handle_raw_serial_line,
        serial_factory=serial_factory,
    )
    simulation_source = SimulationSource(
        on_reading=pipeline.handle_reading,
        on_lifecycle=pipeline.handle_lifecycle,
    )
    container = AppContainer(
        session_factory=sf,
        pipeline=pipeline,
        serial_source=serial_source,
        simulation_source=simulation_source,
        ws_manager=ws_manager,
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if owns_default_db:
            init_db()
        pipeline.reload_active_mode()
        loop = asyncio.get_running_loop()
        ws_manager.set_loop(loop)

        watchdog_task: Optional[asyncio.Task] = None
        if enable_background_tasks:
            if pipeline.active_mode == "simulation":
                simulation_source.start()

            async def _stale_watchdog():
                try:
                    while True:
                        await asyncio.sleep(0.5)
                        pipeline.check_stale()
                except asyncio.CancelledError:
                    pass

            watchdog_task = loop.create_task(_stale_watchdog())

        try:
            yield
        finally:
            if watchdog_task is not None and not watchdog_task.done():
                watchdog_task.cancel()
                try:
                    await watchdog_task
                except asyncio.CancelledError:
                    pass
            simulation_source.stop()
            serial_source.stop()

    app = FastAPI(
        title="IoT Smart Drainage Monitoring API",
        version="1.0.0",
        description="Real-time ultrasonic drainage monitoring backend with Arduino serial and simulation pipelines.",
        lifespan=lifespan,
    )
    app.state.container = container

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:8000",
            "http://localhost:8000",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(Exception)
    async def _unhandled_exception_handler(_request: Request, exc: Exception):
        logger.exception("Unhandled API error: %s", exc)
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})

    app.include_router(api_router)

    @app.websocket("/ws")
    async def websocket_endpoint(websocket: WebSocket):
        await ws_manager.connect(websocket)
        try:
            while True:
                # Keep connection open; ignore client pings/text
                await websocket.receive_text()
        except WebSocketDisconnect:
            ws_manager.disconnect(websocket)
        except Exception:
            ws_manager.disconnect(websocket)

    dist_dir = frontend_dist_dir or (
        Path(__file__).resolve().parents[2] / "frontend" / "dist"
    )
    if dist_dir.is_dir() and (dist_dir / "index.html").is_file():
        assets_dir = dist_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa(full_path: str):
            candidate = (dist_dir / full_path).resolve()
            if full_path and candidate.is_file() and str(candidate).startswith(str(dist_dir.resolve())):
                return FileResponse(str(candidate))
            return FileResponse(str(dist_dir / "index.html"))

    return app


app = create_app()
