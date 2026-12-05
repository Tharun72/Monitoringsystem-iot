import json
import math
from dataclasses import dataclass
from typing import Literal, Union

VALID_LEVELS = {"SAFE", "WATCH", "CRITICAL", "UNKNOWN"}
MIN_DISTANCE_CM = 2.0
MAX_DISTANCE_CM = 400.0


@dataclass(frozen=True)
class ParsedHello:
    fw: str
    watch_cm: float
    critical_cm: float
    raw: str


@dataclass(frozen=True)
class ParsedReading:
    distance_cm: float | None
    level: Literal["SAFE", "WATCH", "CRITICAL", "UNKNOWN"]
    valid: bool
    seq: int
    raw: str


@dataclass(frozen=True)
class ParsedAck:
    watch_cm: float
    critical_cm: float
    raw: str


@dataclass(frozen=True)
class ParsedError:
    reason: str
    raw: str


@dataclass(frozen=True)
class MalformedLine:
    raw: str
    reason: str


ParsedFrame = Union[ParsedHello, ParsedReading, ParsedAck, ParsedError, MalformedLine]


def _parse_finite_float(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    f = float(value)
    if not math.isfinite(f):
        return None
    return f


def parse_serial_line(line: str) -> ParsedFrame:
    """Parse JSON telemetry or plain-text frames from the legacy Arduino sketch."""
    raw = line.strip()
    if not raw:
        return MalformedLine(raw=line, reason="empty_line")

    if raw.upper() == "NO ECHO":
        return ParsedReading(
            distance_cm=None,
            level="UNKNOWN",
            valid=False,
            seq=0,
            raw=raw,
        )

    if raw.startswith("Distance:") and raw.endswith(" cm"):
        distance_text = raw[len("Distance:"): -len(" cm")].strip()
        try:
            distance = _parse_finite_float(float(distance_text)) if distance_text else None
        except ValueError:
            distance = None
        if distance is None:
            return MalformedLine(raw=raw, reason="invalid_legacy_distance")
        if distance < MIN_DISTANCE_CM or distance > MAX_DISTANCE_CM:
            return ParsedReading(
                distance_cm=None,
                level="UNKNOWN",
                valid=False,
                seq=0,
                raw=raw,
            )
        return ParsedReading(
            distance_cm=round(distance, 2),
            level="UNKNOWN",
            valid=True,
            seq=0,
            raw=raw,
        )

    if not (raw.startswith("{") and raw.endswith("}")):
        return MalformedLine(raw=raw, reason="not_json_object")

    try:
        payload = json.loads(raw)
    except json.JSONDecodeError as exc:
        return MalformedLine(raw=raw, reason=f"json_decode_error: {exc.msg}")

    if not isinstance(payload, dict):
        return MalformedLine(raw=raw, reason="json_not_object")

    msg_type = payload.get("type")
    if msg_type == "hello":
        fw = payload.get("fw")
        watch_cm = _parse_finite_float(payload.get("watch_cm"))
        critical_cm = _parse_finite_float(payload.get("critical_cm"))
        if not isinstance(fw, str) or not fw or watch_cm is None or critical_cm is None:
            return MalformedLine(raw=raw, reason="invalid_hello_fields")
        if watch_cm <= critical_cm:
            return MalformedLine(raw=raw, reason="invalid_hello_thresholds")
        return ParsedHello(fw=fw, watch_cm=watch_cm, critical_cm=critical_cm, raw=raw)

    if msg_type == "ack":
        watch_cm = _parse_finite_float(payload.get("watch_cm"))
        critical_cm = _parse_finite_float(payload.get("critical_cm"))
        if watch_cm is None or critical_cm is None or watch_cm <= critical_cm:
            return MalformedLine(raw=raw, reason="invalid_ack_fields")
        return ParsedAck(watch_cm=watch_cm, critical_cm=critical_cm, raw=raw)

    if msg_type == "err":
        reason = payload.get("reason")
        if not isinstance(reason, str) or not reason:
            return MalformedLine(raw=raw, reason="invalid_err_fields")
        return ParsedError(reason=reason, raw=raw)

    if msg_type == "reading":
        valid = payload.get("valid")
        level = payload.get("level")
        seq = payload.get("seq")
        if not isinstance(valid, bool):
            return MalformedLine(raw=raw, reason="invalid_reading_valid_flag")
        if not isinstance(level, str) or level not in VALID_LEVELS:
            return MalformedLine(raw=raw, reason="invalid_reading_level")
        if isinstance(seq, bool) or not isinstance(seq, int) or seq < 0:
            return MalformedLine(raw=raw, reason="invalid_reading_seq")

        raw_dist = payload.get("distance_cm")
        if valid:
            dist = _parse_finite_float(raw_dist)
            if dist is None:
                return MalformedLine(raw=raw, reason="missing_distance_for_valid_reading")
            # Enforce HC-SR04 valid bounds in backend as well
            if dist < MIN_DISTANCE_CM or dist > MAX_DISTANCE_CM:
                return ParsedReading(
                    distance_cm=None,
                    level="UNKNOWN",
                    valid=False,
                    seq=seq,
                    raw=raw,
                )
            return ParsedReading(
                distance_cm=round(dist, 2),
                level=level,  # type: ignore[arg-type]
                valid=True,
                seq=seq,
                raw=raw,
            )

        # valid == False
        return ParsedReading(
            distance_cm=None,
            level="UNKNOWN",
            valid=False,
            seq=seq,
            raw=raw,
        )

    return MalformedLine(raw=raw, reason="unknown_message_type")


def format_set_thresholds_command(watch_cm: float, critical_cm: float) -> str:
    """Format threshold command for the Arduino firmware."""
    if not (math.isfinite(watch_cm) and math.isfinite(critical_cm)):
        raise ValueError("Thresholds must be finite numbers")
    if critical_cm < MIN_DISTANCE_CM or watch_cm > MAX_DISTANCE_CM:
        raise ValueError(f"Thresholds must be within {MIN_DISTANCE_CM}..{MAX_DISTANCE_CM} cm")
    if watch_cm <= critical_cm:
        raise ValueError("watch_cm must be strictly greater than critical_cm")
    return f"SET,{watch_cm:.2f},{critical_cm:.2f}\n"
