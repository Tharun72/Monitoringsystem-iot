import time
from typing import Any


class AppContainer:
    """Holds runtime singletons wired into FastAPI app.state."""

    def __init__(
        self,
        session_factory: Any,
        pipeline: Any,
        serial_source: Any,
        simulation_source: Any,
        ws_manager: Any,
    ) -> None:
        self.session_factory = session_factory
        self.pipeline = pipeline
        self.serial_source = serial_source
        self.simulation_source = simulation_source
        self.ws_manager = ws_manager
        self.started_at = time.monotonic()
