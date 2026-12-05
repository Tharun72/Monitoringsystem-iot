from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings


class Base(DeclarativeBase):
    pass


def utc_now() -> datetime:
    """Return timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def _create_engine(database_url: str):
    connect_args = {}
    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    eng = create_engine(database_url, connect_args=connect_args, future=True)

    if database_url.startswith("sqlite"):
        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA synchronous=NORMAL;")
            cursor.close()

    return eng


engine = _create_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db(target_engine=None, target_session_factory=None) -> None:
    """Create tables and ensure default singleton device/config/system_state rows exist."""
    from app.models import Config, Device, SystemState  # noqa: F401

    eng = target_engine or engine
    Base.metadata.create_all(bind=eng)

    factory = target_session_factory or sessionmaker(
        bind=eng, autoflush=False, autocommit=False, expire_on_commit=False
    )
    with factory() as session:
        if session.get(Device, 1) is None:
            session.add(
                Device(
                    id=1,
                    name="Arduino Nano Drainage Node",
                    port=None,
                    baud_rate=settings.default_baud_rate,
                    status="DISCONNECTED",
                    threshold_sync_status="UNSYNCED",
                )
            )

        if session.get(SystemState, 1) is None:
            session.add(SystemState(id=1, active_mode="hardware"))

        # Hardware configuration profile (preserved separately from simulation)
        hw_cfg = session.query(Config).filter(Config.source == "hardware").first()
        if hw_cfg is None:
            session.add(
                Config(
                    source="hardware",
                    watch_cm=settings.default_watch_cm,
                    critical_cm=settings.default_critical_cm,
                    hysteresis_cm=settings.default_hysteresis_cm,
                    sensor_height_cm=None,
                    persist_interval_s=settings.default_persist_interval_s,
                    stale_after_s=settings.default_stale_after_s,
                    rapid_rise_enabled=settings.default_rapid_rise_enabled,
                    rapid_rise_cm_per_min=settings.default_rapid_rise_cm_per_min,
                    boundary_inclusive=False,
                )
            )

        # Simulation configuration profile (pre-configured for the 45 cm / 18 cm / 10 cm demo profile)
        sim_cfg = session.query(Config).filter(Config.source == "simulation").first()
        if sim_cfg is None:
            session.add(
                Config(
                    source="simulation",
                    watch_cm=settings.sim_default_watch_cm,
                    critical_cm=settings.sim_default_critical_cm,
                    hysteresis_cm=settings.default_hysteresis_cm,
                    sensor_height_cm=settings.sim_default_sensor_height_cm,
                    persist_interval_s=settings.default_persist_interval_s,
                    stale_after_s=settings.default_stale_after_s,
                    rapid_rise_enabled=settings.default_rapid_rise_enabled,
                    rapid_rise_cm_per_min=settings.default_rapid_rise_cm_per_min,
                    boundary_inclusive=True,
                )
            )

        session.commit()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def session_scope(factory=None) -> Generator[Session, None, None]:
    sf = factory or SessionLocal
    session = sf()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
