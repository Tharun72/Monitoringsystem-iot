from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from typing import Callable, Literal, Optional


SourceKind = Literal["hardware", "simulation"]


@dataclass(frozen=True)
class RawReadingFrame:
    source: SourceKind
    distance_cm: Optional[float]
    firmware_level: Optional[str]
    valid: bool
    seq: int
    timestamp: datetime
    raw_line: Optional[str] = None


@dataclass(frozen=True)
class DeviceLifecycleEvent:
    source: SourceKind
    status: str  # DISCONNECTED | CONNECTING | CONNECTED | RECONNECTING | ERROR
    port: Optional[str] = None
    baud_rate: Optional[int] = None
    fw_version: Optional[str] = None
    threshold_sync_status: Optional[str] = None
    error: Optional[str] = None
    malformed_count: int = 0
    unexpected_disconnect: bool = False


@dataclass(frozen=True)
class RawSerialLineEvent:
    line: str
    valid: bool
    reason: Optional[str]
    timestamp: datetime


class DataSource(ABC):
    """Unified interface for hardware serial and software simulation data sources."""

    @property
    @abstractmethod
    def source_kind(self) -> SourceKind:
        ...

    @abstractmethod
    def start(self) -> None:
        ...

    @abstractmethod
    def stop(self) -> None:
        ...

    @abstractmethod
    def apply_thresholds(self, watch_cm: float, critical_cm: float) -> None:
        ...


ReadingCallback = Callable[[RawReadingFrame], None]
LifecycleCallback = Callable[[DeviceLifecycleEvent], None]
RawLineCallback = Callable[[RawSerialLineEvent], None]
