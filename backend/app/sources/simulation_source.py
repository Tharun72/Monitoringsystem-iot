import asyncio
import math
import threading
from typing import Optional

from app.database import utc_now
from app.sources.base import (
    DataSource,
    DeviceLifecycleEvent,
    LifecycleCallback,
    RawReadingFrame,
    ReadingCallback,
    SourceKind,
)


class SimulationSource(DataSource):
    """
    Deterministic software simulation source emitting 5 Hz frames tagged `source="simulation"`.
    Supports standard scenarios, a 60-second end-to-end demo (including the 6 DEMO test cases),
    and manual distance slider control.
    """

    DEMO_DURATION_S = 60.0

    def __init__(
        self,
        on_reading: ReadingCallback,
        on_lifecycle: LifecycleCallback,
        tick_interval_s: float = 0.2,
    ) -> None:
        self._on_reading = on_reading
        self._on_lifecycle = on_lifecycle
        self._tick_interval_s = tick_interval_s

        self._lock = threading.RLock()
        self._task: Optional[asyncio.Task] = None
        self._running = False

        self._scenario: str = "normal_flow"
        self._manual_distance_cm: float = 26.4
        self._current_distance_cm: Optional[float] = 26.4
        self._seq: int = 0
        self._tick_count: int = 0
        self._demo_running: bool = False
        self._demo_elapsed_s: float = 0.0
        self._disconnected_emitted: bool = False

    @property
    def source_kind(self) -> SourceKind:
        return "simulation"

    def get_state(self) -> dict:
        with self._lock:
            return {
                "active": self._running,
                "scenario": self._scenario,
                "manual_distance_cm": round(self._manual_distance_cm, 2),
                "current_distance_cm": (
                    round(self._current_distance_cm, 2)
                    if self._current_distance_cm is not None
                    else None
                ),
                "demo_running": self._demo_running,
                "demo_elapsed_s": round(self._demo_elapsed_s, 1),
                "demo_duration_s": self.DEMO_DURATION_S,
            }

    def start(self) -> None:
        with self._lock:
            if self._running:
                return
            self._running = True
            self._disconnected_emitted = False

        self._on_lifecycle(
            DeviceLifecycleEvent(
                source="simulation",
                status="CONNECTED",
                port="SIMULATOR",
                baud_rate=0,
                fw_version="SIM-1.0.0",
                threshold_sync_status="SYNCED",
                error=None,
            )
        )
        try:
            loop = asyncio.get_running_loop()
            self._task = loop.create_task(self._loop())
        except RuntimeError:
            self._task = None

    def stop(self) -> None:
        with self._lock:
            self._running = False
            self._demo_running = False
            task = self._task
            self._task = None
        if task is not None and not task.done():
            task.cancel()

    def apply_thresholds(self, watch_cm: float, critical_cm: float) -> None:
        # Simulation reads latest DB thresholds dynamically on every frame
        pass

    def set_scenario(self, scenario: str) -> None:
        with self._lock:
            was_disconnected = self._scenario == "disconnect"
            self._scenario = scenario
            self._demo_running = scenario == "demo_60s"
            self._demo_elapsed_s = 0.0
            self._tick_count = 0
            if scenario == "normal_flow":
                self._current_distance_cm = 26.4
            elif scenario == "slow_rise":
                self._current_distance_cm = 26.4
            elif scenario == "sudden_blockage":
                self._current_distance_cm = 26.0
            elif scenario == "recovery":
                if self._current_distance_cm is None:
                    self._current_distance_cm = 9.0
            elif scenario == "manual":
                self._current_distance_cm = self._manual_distance_cm

        if was_disconnected and scenario != "disconnect":
            self._disconnected_emitted = False
            self._on_lifecycle(
                DeviceLifecycleEvent(
                    source="simulation",
                    status="CONNECTED",
                    port="SIMULATOR",
                    baud_rate=0,
                    fw_version="SIM-1.0.0",
                    threshold_sync_status="SYNCED",
                    error=None,
                )
            )
        if self._running:
            self.step_once()

    def start_demo(self) -> None:
        self.set_scenario("demo_60s")

    def stop_demo(self) -> None:
        with self._lock:
            self._demo_running = False
            if self._scenario == "demo_60s":
                self._scenario = "normal_flow"

    def set_manual_distance(self, distance_cm: float) -> None:
        with self._lock:
            self._manual_distance_cm = float(distance_cm)
            self._current_distance_cm = float(distance_cm)
            self._scenario = "manual"
            self._demo_running = False
            was_disconnected = self._disconnected_emitted
            self._disconnected_emitted = False

        if was_disconnected:
            self._on_lifecycle(
                DeviceLifecycleEvent(
                    source="simulation",
                    status="CONNECTED",
                    port="SIMULATOR",
                    baud_rate=0,
                    fw_version="SIM-1.0.0",
                    threshold_sync_status="SYNCED",
                    error=None,
                )
            )
        if self._running:
            self.step_once()

    def step_once(self) -> None:
        """Advance simulation by one tick and emit reading/lifecycle event."""
        with self._lock:
            scenario = self._scenario
            self._tick_count += 1
            t = self._tick_count

            if scenario == "disconnect":
                should_emit = not self._disconnected_emitted
                self._disconnected_emitted = True
                self._current_distance_cm = None
                if should_emit:
                    pass
            else:
                should_emit = False

        if scenario == "disconnect":
            if should_emit:
                self._on_lifecycle(
                    DeviceLifecycleEvent(
                        source="simulation",
                        status="DISCONNECTED",
                        port="SIMULATOR",
                        baud_rate=0,
                        fw_version="SIM-1.0.0",
                        threshold_sync_status="UNSYNCED",
                        error="Simulated device disconnect triggered.",
                        unexpected_disconnect=True,
                    )
                )
            return

        valid = True
        distance: Optional[float]

        with self._lock:
            if scenario == "sensor_fault":
                valid = False
                distance = None
                self._current_distance_cm = None

            elif scenario == "manual":
                distance = self._manual_distance_cm
                self._current_distance_cm = distance

            elif scenario == "normal_flow":
                distance = round(26.4 + 0.3 * math.sin(t * 0.25), 2)
                self._current_distance_cm = distance

            elif scenario == "slow_rise":
                cur = self._current_distance_cm if self._current_distance_cm is not None else 26.4
                distance = round(max(8.0, cur - 0.12), 2)
                self._current_distance_cm = distance

            elif scenario == "sudden_blockage":
                cur = self._current_distance_cm if self._current_distance_cm is not None else 26.0
                distance = round(max(7.5, cur - 0.8), 2)
                self._current_distance_cm = distance

            elif scenario == "recovery":
                cur = self._current_distance_cm if self._current_distance_cm is not None else 9.0
                distance = round(min(26.4, cur + 0.35), 2)
                self._current_distance_cm = distance

            elif scenario == "demo_60s":
                elapsed = self._demo_elapsed_s
                # Scripted 60s demo passing through the exact 6 DEMO validation points:
                # 0-15s: SAFE (26.4)
                # 15-30s: WATCH (18.0 -> 17.0 -> 10.1)
                # 30-45s: CRITICAL (10.0 -> 9.0)
                # 45-60s: RECOVERY (14.0 -> 26.4)
                if elapsed < 15.0:
                    distance = 26.4
                elif elapsed < 20.0:
                    distance = 18.0
                elif elapsed < 25.0:
                    distance = 17.0
                elif elapsed < 30.0:
                    distance = 10.1
                elif elapsed < 37.0:
                    distance = 10.0
                elif elapsed < 45.0:
                    distance = 9.0
                elif elapsed < 52.0:
                    distance = 19.5
                else:
                    distance = 26.4

                self._current_distance_cm = distance
                self._demo_elapsed_s += self._tick_interval_s
                if self._demo_elapsed_s >= self.DEMO_DURATION_S:
                    self._demo_running = False
                    self._scenario = "normal_flow"
                    self._demo_elapsed_s = 0.0
            else:
                distance = 26.4
                self._current_distance_cm = distance

            seq = self._seq
            self._seq += 1

        self._on_reading(
            RawReadingFrame(
                source="simulation",
                distance_cm=distance,
                firmware_level=None,
                valid=valid,
                seq=seq,
                timestamp=utc_now(),
            )
        )

    async def _loop(self) -> None:
        try:
            while self._running:
                self.step_once()
                await asyncio.sleep(self._tick_interval_s)
        except asyncio.CancelledError:
            pass
