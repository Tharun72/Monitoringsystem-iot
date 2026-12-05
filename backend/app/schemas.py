from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, model_validator


SourceType = Literal["hardware", "simulation"]
SimulationScenarioType = Literal[
    "normal_flow",
    "slow_rise",
    "sudden_blockage",
    "recovery",
    "sensor_fault",
    "disconnect",
    "manual",
    "demo_60s",
]


class ConfigOut(BaseModel):
    source: SourceType
    watch_cm: float
    critical_cm: float
    hysteresis_cm: float
    sensor_height_cm: Optional[float]
    persist_interval_s: float
    stale_after_s: float
    rapid_rise_enabled: bool
    rapid_rise_cm_per_min: float
    boundary_inclusive: bool


class ConfigUpdateRequest(BaseModel):
    source: Optional[SourceType] = None
    watch_cm: float = Field(..., gt=2.0, le=400.0)
    critical_cm: float = Field(..., ge=2.0, lt=400.0)
    hysteresis_cm: float = Field(0.5, ge=0.0, le=20.0)
    sensor_height_cm: Optional[float] = Field(None, ge=5.0, le=500.0)
    persist_interval_s: float = Field(1.0, ge=0.2, le=300.0)
    stale_after_s: float = Field(3.0, ge=1.0, le=60.0)
    rapid_rise_enabled: bool = True
    rapid_rise_cm_per_min: float = Field(10.0, ge=1.0, le=200.0)
    boundary_inclusive: bool = False

    @model_validator(mode="after")
    def validate_thresholds(self) -> "ConfigUpdateRequest":
        if self.watch_cm <= self.critical_cm:
            raise ValueError("watch_cm must be strictly greater than critical_cm")
        return self


class ModeResponse(BaseModel):
    active_mode: SourceType


class ModeSwitchRequest(BaseModel):
    mode: SourceType


class PortInfoOut(BaseModel):
    device: str
    description: str
    hwid: str


class DeviceConnectRequest(BaseModel):
    port: str = Field(..., min_length=1, max_length=64)
    # The deployed Arduino firmware is intentionally fixed at 9600 baud.
    # Keeping this constrained at the API boundary prevents a UI or client
    # from silently breaking the physical telemetry link.
    baud_rate: Literal[9600] = 9600


class DeviceStatusOut(BaseModel):
    source: SourceType
    connected: bool
    status: str
    port: Optional[str]
    baud_rate: int
    fw_version: Optional[str]
    threshold_sync_status: str
    last_error: Optional[str]
    malformed_count: int
    last_reading_at: Optional[datetime]


class LiveReadingOut(BaseModel):
    source: SourceType
    distance_cm: Optional[float]
    water_level_cm: Optional[float]
    sensor_height_cm: Optional[float]
    level: str
    confirmed_level: Optional[str]
    effective_status: str
    valid: bool
    stale: bool
    seq: int
    timestamp: Optional[datetime]
    last_valid_at: Optional[datetime]


class ReadingRecordOut(BaseModel):
    id: Optional[int] = None
    distance_cm: Optional[float]
    min_distance_cm: Optional[float] = None
    max_distance_cm: Optional[float] = None
    level: str
    valid: bool
    timestamp: datetime
    source: SourceType


class ReadingsPageOut(BaseModel):
    source: SourceType
    total: int
    items: List[ReadingRecordOut]


class AlertOut(BaseModel):
    id: int
    type: str
    severity: str
    description: str
    source: SourceType
    created_at: datetime
    resolved_at: Optional[datetime]
    acknowledged: bool
    acknowledged_at: Optional[datetime]


class AlertsPageOut(BaseModel):
    source: SourceType
    total: int
    items: List[AlertOut]


class StatusDistributionItem(BaseModel):
    level: str
    seconds: float
    percent: float


class StatsOut(BaseModel):
    source: SourceType
    total_readings: int
    valid_readings: int
    min_distance_cm: Optional[float]
    max_distance_cm: Optional[float]
    avg_distance_cm: Optional[float]
    distribution: List[StatusDistributionItem]


class SimulationStateOut(BaseModel):
    active: bool
    scenario: str
    manual_distance_cm: float
    current_distance_cm: Optional[float]
    demo_running: bool
    demo_elapsed_s: float
    demo_duration_s: float


class SimulationScenarioRequest(BaseModel):
    scenario: SimulationScenarioType


class SimulationDemoRequest(BaseModel):
    action: Literal["start", "stop"] = "start"


class SimulationDistanceRequest(BaseModel):
    distance_cm: float = Field(..., ge=2.0, le=400.0)


class SystemStateOut(BaseModel):
    active_mode: SourceType
    reading: LiveReadingOut
    device: DeviceStatusOut
    config: ConfigOut
    active_alert_count: int
    unacknowledged_alert_count: int
    simulation: SimulationStateOut


class SystemDiagnosticsOut(BaseModel):
    backend_version: str
    uptime_s: float
    database_ok: bool
    active_mode: SourceType
    ws_clients: int
    device: DeviceStatusOut
    last_reading_at: Optional[datetime]
    total_readings_hardware: int
    total_readings_simulation: int
