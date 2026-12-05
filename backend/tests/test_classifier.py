import math
import pytest

from app.services.classifier import classify_distance, compute_water_level_cm


def test_hardware_exact_boundaries():
    # Firmware defaults: watch=12.0, critical=5.0, boundary_inclusive=False
    assert classify_distance(12.0, None, 12.0, 5.0, 0.5, boundary_inclusive=False) == "SAFE"
    assert classify_distance(11.99, "SAFE", 12.0, 5.0, 0.5, boundary_inclusive=False) == "WATCH"
    assert classify_distance(5.0, "WATCH", 12.0, 5.0, 0.5, boundary_inclusive=False) == "WATCH"
    assert classify_distance(4.99, "WATCH", 12.0, 5.0, 0.5, boundary_inclusive=False) == "CRITICAL"


def test_hysteresis_prevents_boundary_flicker():
    # Rising out of CRITICAL (5.0 + 0.5 = 5.5)
    assert classify_distance(5.2, "CRITICAL", 12.0, 5.0, 0.5, boundary_inclusive=False) == "CRITICAL"
    assert classify_distance(5.49, "CRITICAL", 12.0, 5.0, 0.5, boundary_inclusive=False) == "CRITICAL"
    assert classify_distance(5.5, "CRITICAL", 12.0, 5.0, 0.5, boundary_inclusive=False) == "WATCH"

    # Rising out of WATCH (12.0 + 0.5 = 12.5)
    assert classify_distance(12.2, "WATCH", 12.0, 5.0, 0.5, boundary_inclusive=False) == "WATCH"
    assert classify_distance(12.49, "WATCH", 12.0, 5.0, 0.5, boundary_inclusive=False) == "WATCH"
    assert classify_distance(12.5, "WATCH", 12.0, 5.0, 0.5, boundary_inclusive=False) == "SAFE"


@pytest.mark.parametrize(
    "case_num,distance_cm,expected_water_cm,expected_status",
    [
        (1, 26.4, 18.6, "SAFE"),
        (2, 18.0, 27.0, "WATCH"),
        (3, 17.0, 28.0, "WATCH"),
        (4, 10.1, 34.9, "WATCH"),
        (5, 10.0, 35.0, "CRITICAL"),
        (6, 9.0, 36.0, "CRITICAL"),
    ],
)
def test_demo_six_cases_classification_and_water_level(
    case_num: int, distance_cm: float, expected_water_cm: float, expected_status: str
):
    # DEMO profile: sensor_height=45.0, watch=18.0, critical=10.0, boundary_inclusive=True
    water = compute_water_level_cm(distance_cm, sensor_height_cm=45.0)
    assert water == expected_water_cm, f"Case #{case_num} water level mismatch"

    status = classify_distance(
        distance_cm=distance_cm,
        prev_valid_level=None,
        watch_cm=18.0,
        critical_cm=10.0,
        hysteresis_cm=0.5,
        boundary_inclusive=True,
    )
    assert status == expected_status, f"Case #{case_num} status mismatch"


def test_invalid_and_unconfigured_height():
    assert classify_distance(None, "SAFE", 12.0, 5.0) == "UNKNOWN"
    assert classify_distance(1.5, "SAFE", 12.0, 5.0) == "UNKNOWN"
    assert classify_distance(405.0, "SAFE", 12.0, 5.0) == "UNKNOWN"
    assert classify_distance(math.nan, "SAFE", 12.0, 5.0) == "UNKNOWN"

    assert compute_water_level_cm(20.0, None) is None
    assert compute_water_level_cm(None, 45.0) is None
    # Clamping when distance > sensor height
    assert compute_water_level_cm(50.0, 45.0) == 0.0
