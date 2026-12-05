import math
from typing import Literal, Optional

LevelType = Literal["SAFE", "WATCH", "CRITICAL", "UNKNOWN"]

MIN_DISTANCE_CM = 2.0
MAX_DISTANCE_CM = 400.0


def is_valid_distance(distance_cm: Optional[float]) -> bool:
    """Return True if distance_cm is finite and within HC-SR04 valid bounds (2..400 cm)."""
    if distance_cm is None or isinstance(distance_cm, bool):
        return False
    if not math.isfinite(distance_cm):
        return False
    return MIN_DISTANCE_CM <= distance_cm <= MAX_DISTANCE_CM


def compute_water_level_cm(
    distance_cm: Optional[float],
    sensor_height_cm: Optional[float],
) -> Optional[float]:
    """Compute water depth = sensor_height_cm - distance_cm, clamped to [0, sensor_height_cm]."""
    if not is_valid_distance(distance_cm) or sensor_height_cm is None:
        return None
    if not math.isfinite(sensor_height_cm) or sensor_height_cm <= 0:
        return None
    depth = sensor_height_cm - float(distance_cm)  # type: ignore[arg-type]
    clamped = max(0.0, min(float(sensor_height_cm), depth))
    return round(clamped, 2)


def classify_distance(
    distance_cm: Optional[float],
    prev_valid_level: Optional[str],
    watch_cm: float,
    critical_cm: float,
    hysteresis_cm: float = 0.5,
    boundary_inclusive: bool = False,
) -> LevelType:
    """
    Classify ultrasonic distance (cm) into SAFE / WATCH / CRITICAL / UNKNOWN.

    Smaller distance means higher water:
    - When boundary_inclusive=False (matches Arduino firmware):
        CRITICAL: distance < critical_cm
        WATCH:    critical_cm <= distance < watch_cm
        SAFE:     distance >= watch_cm
    - When boundary_inclusive=True (matches 18 cm / 10 cm DEMO test dataset):
        CRITICAL: distance <= critical_cm
        WATCH:    critical_cm < distance <= watch_cm
        SAFE:     distance > watch_cm
    """
    if not is_valid_distance(distance_cm):
        return "UNKNOWN"

    d = float(distance_cm)  # type: ignore[arg-type]
    gap = watch_cm - critical_cm
    if gap <= 0:
        raise ValueError("watch_cm must be strictly greater than critical_cm")

    h = max(0.0, float(hysteresis_cm))
    if gap <= h:
        h = gap * 0.4

    def is_below_critical(val: float, offset: float = 0.0) -> bool:
        thresh = critical_cm + offset
        return val <= thresh if boundary_inclusive else val < thresh

    def is_below_watch(val: float, offset: float = 0.0) -> bool:
        thresh = watch_cm + offset
        return val <= thresh if boundary_inclusive else val < thresh

    if prev_valid_level == "CRITICAL":
        if is_below_critical(d, h):
            return "CRITICAL"
        if is_below_watch(d, 0.0):
            return "WATCH"
        return "SAFE"

    if prev_valid_level == "WATCH":
        if is_below_critical(d, 0.0):
            return "CRITICAL"
        if is_below_watch(d, h):
            return "WATCH"
        return "SAFE"

    # From SAFE, UNKNOWN, or None: drop downward immediately at threshold
    if is_below_critical(d, 0.0):
        return "CRITICAL"
    if is_below_watch(d, 0.0):
        return "WATCH"
    return "SAFE"
