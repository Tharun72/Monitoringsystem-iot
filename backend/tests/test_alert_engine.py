from datetime import datetime, timedelta, timezone

from app.models import Alert
from app.services.alert_engine import AlertEngine


def _ts(offset_s: float) -> datetime:
    return datetime(2026, 12, 3, 12, 0, 0, tzinfo=timezone.utc) + timedelta(seconds=offset_s)


def test_requires_three_consecutive_readings_and_deduplicates(db_session):
    engine = AlertEngine(confirmation_count=3)

    # First 2 WATCH readings do NOT create an alert yet
    assert engine.process_reading(db_session, "hardware", "WATCH", True, 10.0, _ts(0)) == []
    assert engine.process_reading(db_session, "hardware", "WATCH", True, 10.0, _ts(0.2)) == []
    assert db_session.query(Alert).count() == 0

    # 3rd WATCH reading confirms and creates one WATCH alert
    created = engine.process_reading(db_session, "hardware", "WATCH", True, 10.0, _ts(0.4))
    assert len(created) == 1
    assert created[0].type == "WATCH"
    assert created[0].resolved_at is None

    # Additional WATCH readings do NOT create duplicate alerts
    assert engine.process_reading(db_session, "hardware", "WATCH", True, 9.5, _ts(0.6)) == []
    assert db_session.query(Alert).filter(Alert.type == "WATCH").count() == 1


def test_transition_ack_vs_resolve_lifecycle(db_session):
    engine = AlertEngine(confirmation_count=3)

    for i in range(3):
        engine.process_reading(db_session, "simulation", "WATCH", True, 17.0, _ts(i * 0.2))

    watch_alert = db_session.query(Alert).filter(Alert.type == "WATCH").one()
    # Acknowledging must NOT resolve the alert
    acked = engine.acknowledge_alert(db_session, watch_alert.id)
    assert acked is not None
    assert acked.acknowledged is True
    assert acked.acknowledged_at is not None
    assert acked.resolved_at is None

    # Escalating to CRITICAL (3 readings) resolves WATCH and creates CRITICAL
    events = []
    for i in range(3):
        events.extend(
            engine.process_reading(db_session, "simulation", "CRITICAL", True, 9.0, _ts(1 + i * 0.2))
        )
    types = {e.type for e in events}
    assert types == {"WATCH", "CRITICAL"}
    db_session.refresh(watch_alert)
    assert watch_alert.resolved_at is not None

    # Recovering to SAFE (3 readings) resolves CRITICAL
    for i in range(3):
        engine.process_reading(db_session, "simulation", "SAFE", True, 26.4, _ts(2 + i * 0.2))

    crit_alert = db_session.query(Alert).filter(Alert.type == "CRITICAL").one()
    assert crit_alert.resolved_at is not None


def test_sensor_fault_and_rapid_rise(db_session):
    engine = AlertEngine(confirmation_count=3)

    # Start SAFE
    for i in range(3):
        engine.process_reading(db_session, "hardware", "SAFE", True, 35.0, _ts(i * 1.0))

    # Drop rapidly over 4 seconds (35 -> 25 = 10 cm in 4s = 150 cm/min)
    events = engine.process_reading(
        db_session, "hardware", "SAFE", True, 25.0, _ts(4.0), rapid_rise_enabled=True, rapid_rise_cm_per_min=10.0
    )
    assert any(e.type == "RAPID_RISE" for e in events)

    # 3 consecutive invalid readings trigger SENSOR_FAULT
    fault_events = []
    for i in range(3):
        fault_events.extend(
            engine.process_reading(db_session, "hardware", "UNKNOWN", False, None, _ts(5.0 + i * 0.2))
        )
    assert any(e.type == "SENSOR_FAULT" for e in fault_events)
