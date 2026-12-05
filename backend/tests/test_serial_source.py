import threading
import time

from app.models import Alert
from app.services.pipeline import PipelineService
from app.sources.serial_source import SerialSource


def test_serial_source_hello_ack_and_malformed_lines(session_factory, fake_serial_cls):
    pipeline = PipelineService(session_factory=session_factory)
    fake_port = fake_serial_cls(
        lines=[
            b'{"type":"hello","fw":"1.0.0","watch_cm":12.0,"critical_cm":5.0}\n',
            b"BAD GARBAGE LINE\n",
            b'{"type":"reading","distance_cm":25.4,"level":"SAFE","valid":true,"seq":0}\n',
        ]
    )

    def factory(_port, _baud, _timeout):
        return fake_port

    src = SerialSource(
        on_reading=pipeline.handle_reading,
        on_lifecycle=pipeline.handle_lifecycle,
        on_raw_line=pipeline.handle_raw_serial_line,
        serial_factory=factory,
        hello_timeout_s=1.0,
        ack_timeout_s=1.0,
    )
    src.connect("COM99", 9600, watch_cm=12.0, critical_cm=5.0)

    deadline = time.monotonic() + 2.0
    while time.monotonic() < deadline and not fake_port.written:
        time.sleep(0.02)
    assert any(b"SET,12.00,5.00" in w for w in fake_port.written)

    fake_port.push(b'{"type":"ack","watch_cm":12.0,"critical_cm":5.0}\n')
    deadline = time.monotonic() + 2.0
    while time.monotonic() < deadline:
        snap = pipeline.get_snapshot("hardware")
        if snap.threshold_sync_status == "SYNCED" and snap.distance_cm == 25.4:
            break
        time.sleep(0.02)

    snap = pipeline.get_snapshot("hardware")
    assert snap.connected is True
    assert snap.fw_version == "1.0.0"
    assert snap.threshold_sync_status == "SYNCED"
    assert snap.malformed_count == 1
    assert snap.distance_cm == 25.4
    assert snap.effective_status == "SAFE"

    src.stop()
    assert pipeline.get_snapshot("hardware").device_status == "DISCONNECTED"


def test_serial_source_busy_port_message(session_factory):
    pipeline = PipelineService(session_factory=session_factory)

    def busy_factory(_port, _baud, _timeout):
        raise PermissionError("Access is denied")

    src = SerialSource(
        on_reading=pipeline.handle_reading,
        on_lifecycle=pipeline.handle_lifecycle,
        serial_factory=busy_factory,
        backoff_schedule=(0.5,),
    )
    src.connect("COM5", 9600)
    deadline = time.monotonic() + 1.5
    while time.monotonic() < deadline:
        if pipeline.get_snapshot("hardware").last_error:
            break
        time.sleep(0.02)

    err = pipeline.get_snapshot("hardware").last_error or ""
    assert "Arduino IDE Serial Monitor" in err
    src.stop()


def test_serial_source_unplug_and_auto_reconnect(session_factory, fake_serial_cls):
    pipeline = PipelineService(session_factory=session_factory)
    calls = 0
    lock = threading.Lock()
    second_port = fake_serial_cls(
        lines=[b'{"type":"hello","fw":"1.0.0","watch_cm":12.0,"critical_cm":5.0}\n']
    )

    def factory(_port, _baud, _timeout):
        nonlocal calls
        with lock:
            calls += 1
            c = calls
        if c == 1:
            return fake_serial_cls(
                lines=[b'{"type":"hello","fw":"1.0.0","watch_cm":12.0,"critical_cm":5.0}\n'],
                fail_after_lines=True,
            )
        return second_port

    src = SerialSource(
        on_reading=pipeline.handle_reading,
        on_lifecycle=pipeline.handle_lifecycle,
        serial_factory=factory,
        backoff_schedule=(0.1,),
    )
    src.connect("COM7", 9600)

    deadline = time.monotonic() + 3.0
    resolved = False
    while time.monotonic() < deadline:
        with session_factory() as session:
            alerts = session.query(Alert).filter(Alert.type == "DEVICE_DISCONNECTED").all()
            if alerts and alerts[0].resolved_at is not None:
                resolved = True
                break
        time.sleep(0.05)

    assert resolved is True
    src.stop()
