import logging
import threading
import time
from dataclasses import dataclass
from typing import Callable, List, Optional, Protocol

import serial
import serial.tools.list_ports

from app.database import utc_now
from app.services.parser import (
    MalformedLine,
    ParsedAck,
    ParsedError,
    ParsedHello,
    ParsedReading,
    format_set_thresholds_command,
    parse_serial_line,
)
from app.sources.base import (
    DataSource,
    DeviceLifecycleEvent,
    LifecycleCallback,
    RawLineCallback,
    RawReadingFrame,
    RawSerialLineEvent,
    ReadingCallback,
    SourceKind,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SerialPortInfo:
    device: str
    description: str
    hwid: str


class SerialPortLike(Protocol):
    is_open: bool

    def readline(self) -> bytes: ...
    def write(self, data: bytes) -> int: ...
    def flush(self) -> None: ...
    def close(self) -> None: ...


def default_serial_factory(port: str, baud_rate: int, timeout: float = 0.5) -> SerialPortLike:
    return serial.Serial(port=port, baudrate=baud_rate, timeout=timeout, write_timeout=1.0)


def list_serial_ports() -> List[SerialPortInfo]:
    ports = []
    for p in serial.tools.list_ports.comports():
        ports.append(
            SerialPortInfo(
                device=p.device,
                description=p.description or "Serial Port",
                hwid=p.hwid or "",
            )
        )
    return sorted(ports, key=lambda x: x.device)


def classify_serial_error(exc: Exception, port: str) -> str:
    msg = str(exc)
    lower = msg.lower()
    if (
        isinstance(exc, PermissionError)
        or "permission" in lower
        or "access is denied" in lower
        or "resource busy" in lower
        or "could not open port" in lower
        or "in use" in lower
    ):
        return (
            f"Port {port} is busy or access was denied (it may be open in Arduino IDE "
            "Serial Monitor or another app). Close the other app and reconnect."
        )
    if "filenotfound" in lower or "no such file" in lower or "cannot find" in lower:
        return f"Port {port} was not found. Check the USB cable and refresh available ports."
    return f"Serial error on {port}: {msg}"


class SerialSource(DataSource):
    """
    Threaded pyserial reader with Nano DTR hello handshake, threshold ack tracking,
    malformed-line resilience, and exponential backoff auto-reconnect.
    """

    def __init__(
        self,
        on_reading: ReadingCallback,
        on_lifecycle: LifecycleCallback,
        on_raw_line: Optional[RawLineCallback] = None,
        serial_factory: Callable[[str, int, float], SerialPortLike] = default_serial_factory,
        hello_timeout_s: float = 4.0,
        ack_timeout_s: float = 2.0,
        backoff_schedule: tuple[float, ...] = (1.0, 2.0, 4.0, 8.0, 15.0),
    ) -> None:
        self._on_reading = on_reading
        self._on_lifecycle = on_lifecycle
        self._on_raw_line = on_raw_line
        self._serial_factory = serial_factory
        self._hello_timeout_s = hello_timeout_s
        self._ack_timeout_s = ack_timeout_s
        self._backoff_schedule = backoff_schedule

        self._lock = threading.RLock()
        self._write_lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._serial: Optional[SerialPortLike] = None

        self._port: Optional[str] = None
        self._baud_rate: int = 9600
        self._manual_disconnect: bool = True
        self._status: str = "DISCONNECTED"
        self._fw_version: Optional[str] = None
        self._malformed_count: int = 0
        self._legacy_seq: int = 0

        self._target_watch_cm: float = 12.0
        self._target_critical_cm: float = 5.0
        self._sync_status: str = "UNSYNCED"
        self._pending_ack_deadline: Optional[float] = None
        self._hello_received: bool = False

    @property
    def source_kind(self) -> SourceKind:
        return "hardware"

    @property
    def status(self) -> str:
        with self._lock:
            return self._status

    @property
    def malformed_count(self) -> int:
        with self._lock:
            return self._malformed_count

    def configure_thresholds(self, watch_cm: float, critical_cm: float) -> None:
        with self._lock:
            self._target_watch_cm = watch_cm
            self._target_critical_cm = critical_cm

    def connect(
        self,
        port: str,
        baud_rate: int = 9600,
        watch_cm: Optional[float] = None,
        critical_cm: Optional[float] = None,
    ) -> None:
        self.stop()
        with self._lock:
            if watch_cm is not None:
                self._target_watch_cm = watch_cm
            if critical_cm is not None:
                self._target_critical_cm = critical_cm
            self._port = port
            self._baud_rate = baud_rate
            self._manual_disconnect = False
            self._stop_event.clear()
            self._sync_status = "UNSYNCED"
            self._fw_version = None
            self._status = "CONNECTING"

        self._emit_lifecycle(status="CONNECTING", threshold_sync_status="UNSYNCED", error=None)
        self._thread = threading.Thread(
            target=self._run_loop, name=f"serial-reader-{port}", daemon=True
        )
        self._thread.start()

    def start(self) -> None:
        with self._lock:
            port = self._port
            baud = self._baud_rate
        if port:
            self.connect(port, baud)

    def stop(self) -> None:
        """Manual disconnect: stops auto-reconnect and closes the port cleanly."""
        with self._lock:
            self._manual_disconnect = True
            self._stop_event.set()
            ser = self._serial
            self._serial = None
            thread = self._thread
            self._thread = None

        if ser is not None:
            try:
                ser.close()
            except Exception:
                pass

        if thread is not None and thread.is_alive() and threading.current_thread() is not thread:
            thread.join(timeout=3.0)

        with self._lock:
            self._status = "DISCONNECTED"
            self._sync_status = "UNSYNCED"
            self._pending_ack_deadline = None

        self._emit_lifecycle(status="DISCONNECTED", threshold_sync_status="UNSYNCED", error=None)

    def apply_thresholds(self, watch_cm: float, critical_cm: float) -> None:
        with self._lock:
            self._target_watch_cm = watch_cm
            self._target_critical_cm = critical_cm
            is_connected = self._status == "CONNECTED" and self._serial is not None
        if is_connected:
            self._send_thresholds_now(watch_cm, critical_cm)

    def _send_thresholds_now(self, watch_cm: float, critical_cm: float) -> None:
        cmd = format_set_thresholds_command(watch_cm, critical_cm)
        with self._write_lock:
            ser = self._serial
            if ser is None:
                return
            try:
                ser.write(cmd.encode("ascii"))
                ser.flush()
            except Exception as exc:
                logger.warning("Failed writing SET command: %s", exc)
                with self._lock:
                    self._sync_status = "FAILED"
                self._emit_lifecycle(
                    status=self._status,
                    threshold_sync_status="FAILED",
                    error=f"Failed to send thresholds: {exc}",
                )
                return

        with self._lock:
            self._sync_status = "PENDING"
            self._pending_ack_deadline = time.monotonic() + self._ack_timeout_s
        self._emit_lifecycle(status=self._status, threshold_sync_status="PENDING", error=None)

    def _emit_lifecycle(
        self,
        status: str,
        threshold_sync_status: Optional[str] = None,
        error: Optional[str] = None,
        unexpected_disconnect: bool = False,
    ) -> None:
        with self._lock:
            event = DeviceLifecycleEvent(
                source="hardware",
                status=status,
                port=self._port,
                baud_rate=self._baud_rate,
                fw_version=self._fw_version,
                threshold_sync_status=threshold_sync_status or self._sync_status,
                error=error,
                malformed_count=self._malformed_count,
                unexpected_disconnect=unexpected_disconnect,
            )
        self._on_lifecycle(event)

    def _run_loop(self) -> None:
        attempt = 0
        while not self._stop_event.is_set():
            with self._lock:
                port = self._port
                baud = self._baud_rate
                manual = self._manual_disconnect
            if manual or not port:
                break

            try:
                ser = self._serial_factory(port, baud, 0.4)
            except Exception as exc:
                err_msg = classify_serial_error(exc, port)
                logger.warning("Serial open failed: %s", err_msg)
                delay = self._backoff_schedule[min(attempt, len(self._backoff_schedule) - 1)]
                attempt += 1
                with self._lock:
                    self._status = "ERROR"
                self._emit_lifecycle(
                    status="ERROR",
                    threshold_sync_status="UNSYNCED",
                    error=err_msg,
                )
                if self._stop_event.wait(delay):
                    break
                with self._lock:
                    if not self._manual_disconnect:
                        self._status = "RECONNECTING"
                self._emit_lifecycle(
                    status="RECONNECTING",
                    threshold_sync_status="UNSYNCED",
                    error=err_msg,
                )
                continue

            # Port opened successfully
            attempt = 0
            with self._lock:
                self._serial = ser
                self._hello_received = False
                self._pending_ack_deadline = None
                self._status = "CONNECTED"
                self._sync_status = "PENDING"
            self._emit_lifecycle(status="CONNECTED", threshold_sync_status="PENDING", error=None)

            hello_deadline = time.monotonic() + self._hello_timeout_s
            sent_initial_set = False
            unexpected_error: Optional[str] = None

            try:
                while not self._stop_event.is_set():
                    now_mono = time.monotonic()

                    # Send DB thresholds after hello or after hello timeout
                    if not sent_initial_set and (
                        self._hello_received or now_mono >= hello_deadline
                    ):
                        sent_initial_set = True
                        with self._lock:
                            w, c = self._target_watch_cm, self._target_critical_cm
                        self._send_thresholds_now(w, c)

                    # Check ack timeout
                    with self._lock:
                        ack_dl = self._pending_ack_deadline
                        sync_st = self._sync_status
                    if sync_st == "PENDING" and ack_dl is not None and now_mono >= ack_dl:
                        with self._lock:
                            self._sync_status = "FAILED"
                            self._pending_ack_deadline = None
                        self._emit_lifecycle(
                            status="CONNECTED",
                            threshold_sync_status="FAILED",
                            error="Device did not acknowledge threshold update in time.",
                        )

                    raw_bytes = ser.readline()
                    if not raw_bytes:
                        continue

                    line = raw_bytes.decode("utf-8", errors="replace").strip()
                    if not line:
                        continue

                    self._handle_line(line)

            except Exception as exc:
                if not self._stop_event.is_set() and not self._manual_disconnect:
                    unexpected_error = classify_serial_error(exc, port)
                    logger.warning("Serial read failed on %s: %s", port, unexpected_error)
            finally:
                with self._lock:
                    if self._serial is ser:
                        self._serial = None
                try:
                    ser.close()
                except Exception:
                    pass

            if self._stop_event.is_set() or self._manual_disconnect:
                break

            # Unexpected unplug / drop: emit disconnect alert trigger and retry
            with self._lock:
                self._status = "RECONNECTING"
                self._sync_status = "UNSYNCED"
            self._emit_lifecycle(
                status="RECONNECTING",
                threshold_sync_status="UNSYNCED",
                error=unexpected_error or f"Connection lost on {port}. Reconnecting...",
                unexpected_disconnect=True,
            )

            delay = self._backoff_schedule[min(attempt, len(self._backoff_schedule) - 1)]
            attempt += 1
            if self._stop_event.wait(delay):
                break

    def _handle_line(self, line: str) -> None:
        now = utc_now()
        parsed = parse_serial_line(line)

        if isinstance(parsed, MalformedLine):
            with self._lock:
                self._malformed_count += 1
                count = self._malformed_count
            if self._on_raw_line:
                self._on_raw_line(
                    RawSerialLineEvent(
                        line=line, valid=False, reason=parsed.reason, timestamp=now
                    )
                )
            self._emit_lifecycle(status=self._status, error=None)
            logger.debug("Malformed serial line (#%d): %s (%s)", count, line, parsed.reason)
            return

        if self._on_raw_line:
            self._on_raw_line(
                RawSerialLineEvent(line=line, valid=True, reason=None, timestamp=now)
            )

        if isinstance(parsed, ParsedHello):
            with self._lock:
                self._hello_received = True
                self._fw_version = parsed.fw
            self._emit_lifecycle(status="CONNECTED", error=None)
            return

        if isinstance(parsed, ParsedAck):
            with self._lock:
                matches = (
                    abs(parsed.watch_cm - self._target_watch_cm) < 0.05
                    and abs(parsed.critical_cm - self._target_critical_cm) < 0.05
                )
                self._pending_ack_deadline = None
                self._sync_status = "SYNCED" if matches else "FAILED"
                err = (
                    None
                    if matches
                    else f"Device ack mismatch: got ({parsed.watch_cm}, {parsed.critical_cm})"
                )
            self._emit_lifecycle(
                status="CONNECTED",
                threshold_sync_status=self._sync_status,
                error=err,
            )
            return

        if isinstance(parsed, ParsedError):
            with self._lock:
                self._pending_ack_deadline = None
                self._sync_status = "FAILED"
            self._emit_lifecycle(
                status="CONNECTED",
                threshold_sync_status="FAILED",
                error=f"Arduino rejected command: {parsed.reason}",
            )
            return

        if isinstance(parsed, ParsedReading):
            is_legacy_frame = line.upper() == "NO ECHO" or (
                line.startswith("Distance:") and line.endswith(" cm")
            )
            if is_legacy_frame:
                with self._lock:
                    parsed_seq = self._legacy_seq
                    self._legacy_seq += 1
                    if self._fw_version is None:
                        self._fw_version = "LEGACY_PLAIN_TEXT"
                self._emit_lifecycle(status=self._status, error=None)
            else:
                parsed_seq = parsed.seq

            self._on_reading(
                RawReadingFrame(
                    source="hardware",
                    distance_cm=parsed.distance_cm,
                    firmware_level=parsed.level,
                    valid=parsed.valid,
                    seq=parsed_seq,
                    timestamp=now,
                    raw_line=parsed.raw,
                )
            )
