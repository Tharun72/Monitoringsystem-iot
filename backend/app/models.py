from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, Index, Integer, String, Text, TypeDecorator
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class UTCDateTime(TypeDecorator):
    """Store UTC datetimes in SQLite and always return timezone-aware UTC datetimes."""

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value: Optional[datetime], dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            return value
        return value.astimezone(timezone.utc).replace(tzinfo=None)

    def process_result_value(self, value: Optional[datetime], dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


class Reading(Base):
    __tablename__ = "readings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    distance_cm: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    level: Mapped[str] = mapped_column(String(16), nullable=False)
    valid: Mapped[bool] = mapped_column(Boolean, nullable=False)
    timestamp: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)
    source: Mapped[str] = mapped_column(String(16), nullable=False, index=True)

    __table_args__ = (Index("ix_readings_source_timestamp", "source", "timestamp"),)


class Alert(Base):
    __tablename__ = "alerts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(UTCDateTime, nullable=True)
    acknowledged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    acknowledged_at: Mapped[Optional[datetime]] = mapped_column(UTCDateTime, nullable=True)

    __table_args__ = (
        Index("ix_alerts_source_resolved_created", "source", "resolved_at", "created_at"),
    )


class Device(Base):
    __tablename__ = "device"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False, default="Arduino Nano Drainage Node")
    port: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    baud_rate: Mapped[int] = mapped_column(Integer, nullable=False, default=9600)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="DISCONNECTED")
    last_connected_at: Mapped[Optional[datetime]] = mapped_column(UTCDateTime, nullable=True)
    last_reading_at: Mapped[Optional[datetime]] = mapped_column(UTCDateTime, nullable=True)
    fw_version: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    threshold_sync_status: Mapped[str] = mapped_column(String(24), nullable=False, default="UNSYNCED")
    last_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class Config(Base):
    __tablename__ = "config"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    source: Mapped[str] = mapped_column(String(16), nullable=False, unique=True)
    watch_cm: Mapped[float] = mapped_column(Float, nullable=False, default=12.0)
    critical_cm: Mapped[float] = mapped_column(Float, nullable=False, default=5.0)
    hysteresis_cm: Mapped[float] = mapped_column(Float, nullable=False, default=0.5)
    sensor_height_cm: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    persist_interval_s: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    stale_after_s: Mapped[float] = mapped_column(Float, nullable=False, default=3.0)
    rapid_rise_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    rapid_rise_cm_per_min: Mapped[float] = mapped_column(Float, nullable=False, default=10.0)
    boundary_inclusive: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class SystemState(Base):
    __tablename__ = "system_state"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    active_mode: Mapped[str] = mapped_column(String(16), nullable=False, default="hardware")
