from datetime import datetime, timedelta, timezone

from app.models import Alert, Config, Reading
from app.services.pipeline import PipelineService
from app.sources.base import RawReadingFrame


def _ts(sec: float) -> datetime:
    return datetime(2026, 12, 3, 12, 0, 0, tzinfo=timezone.utc) + timedelta(seconds=sec)


def test_source_isolation_and_separate_configs(session_factory):
    pipeline = PipelineService(session_factory=session_factory)

    with session_factory() as session:
        hw_cfg = session.query(Config).filter(Config.source == "hardware").one()
        sim_cfg = session.query(Config).filter(Config.source == "simulation").one()
        assert hw_cfg.watch_cm == 12.0
        assert hw_cfg.critical_cm == 5.0
        assert hw_cfg.sensor_height_cm is None
        assert sim_cfg.watch_cm == 18.0
        assert sim_cfg.critical_cm == 10.0
        assert sim_cfg.sensor_height_cm == 45.0

    # Feed all 6 DEMO cases sequentially into simulation source (with >=1s spacing so each persists)
    demo_cases = [
        (26.4, 18.6, "SAFE"),
        (18.0, 27.0, "WATCH"),
        (17.0, 28.0, "WATCH"),
        (10.1, 34.9, "WATCH"),
        (10.0, 35.0, "CRITICAL"),
        (9.0, 36.0, "CRITICAL"),
    ]
    for idx, (dist, exp_water, exp_status) in enumerate(demo_cases):
        out = pipeline.handle_reading(
            RawReadingFrame(
                source="simulation",
                distance_cm=dist,
                firmware_level=None,
                valid=True,
                seq=idx,
                timestamp=_ts(idx * 1.1),
            )
        )
        assert out["water_level_cm"] == exp_water
        assert out["effective_status"] == exp_status
        assert out["source"] == "simulation"

    with session_factory() as session:
        assert session.query(Reading).filter(Reading.source == "simulation").count() == 6
        assert session.query(Reading).filter(Reading.source == "hardware").count() == 0
        # Hardware config still untouched
        hw_cfg = session.query(Config).filter(Config.source == "hardware").one()
        assert hw_cfg.watch_cm == 12.0
        assert hw_cfg.critical_cm == 5.0


def test_persist_throttling_and_stale_detection(session_factory):
    events = []
    pipeline = PipelineService(
        session_factory=session_factory,
        on_event=lambda t, d: events.append((t, d)),
    )
    pipeline.set_active_mode("simulation")

    # 5 readings within 0.8s (all SAFE) -> only 1 persisted because persist_interval_s = 1.0
    for i in range(5):
        pipeline.handle_reading(
            RawReadingFrame(
                source="simulation",
                distance_cm=26.4,
                firmware_level=None,
                valid=True,
                seq=i,
                timestamp=_ts(i * 0.2),
            )
        )
    with session_factory() as session:
        assert session.query(Reading).filter(Reading.source == "simulation").count() == 1

    # Immediate state change at t=0.9s MUST persist immediately even before 1.0s interval
    pipeline.handle_reading(
        RawReadingFrame(
            source="simulation",
            distance_cm=10.0,
            firmware_level=None,
            valid=True,
            seq=5,
            timestamp=_ts(0.9),
        )
    )
    with session_factory() as session:
        assert session.query(Reading).filter(Reading.source == "simulation").count() == 2

    # Stale watchdog after > 3.0s without a reading -> effective_status becomes STALE (never SAFE)
    assert pipeline.check_stale(now=_ts(5.0)) is True
    snap = pipeline.get_snapshot("simulation")
    assert snap.stale is True
    assert snap.effective_status == "STALE"
    assert snap.effective_status != "SAFE"
