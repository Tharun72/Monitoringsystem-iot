import pytest

from app.services.parser import (
    MalformedLine,
    ParsedAck,
    ParsedError,
    ParsedHello,
    ParsedReading,
    format_set_thresholds_command,
    parse_serial_line,
)


def test_parse_hello():
    res = parse_serial_line('{"type":"hello","fw":"1.0.0","watch_cm":12.0,"critical_cm":5.0}')
    assert isinstance(res, ParsedHello)
    assert res.fw == "1.0.0"
    assert res.watch_cm == 12.0
    assert res.critical_cm == 5.0


def test_parse_valid_reading():
    res = parse_serial_line('{"type":"reading","distance_cm":25.4,"level":"SAFE","valid":true,"seq":12}')
    assert isinstance(res, ParsedReading)
    assert res.valid is True
    assert res.distance_cm == 25.4
    assert res.level == "SAFE"
    assert res.seq == 12


def test_parse_invalid_reading_null_distance():
    res = parse_serial_line('{"type":"reading","distance_cm":null,"level":"UNKNOWN","valid":false,"seq":13}')
    assert isinstance(res, ParsedReading)
    assert res.valid is False
    assert res.distance_cm is None
    assert res.level == "UNKNOWN"
    assert res.seq == 13


def test_parse_out_of_range_reading_marked_invalid():
    res = parse_serial_line('{"type":"reading","distance_cm":1.5,"level":"CRITICAL","valid":true,"seq":14}')
    assert isinstance(res, ParsedReading)
    assert res.valid is False
    assert res.distance_cm is None
    assert res.level == "UNKNOWN"

    res_high = parse_serial_line('{"type":"reading","distance_cm":401.0,"level":"SAFE","valid":true,"seq":15}')
    assert isinstance(res_high, ParsedReading)
    assert res_high.valid is False
    assert res_high.level == "UNKNOWN"


def test_parse_legacy_plain_text_reading():
    res = parse_serial_line("Distance: 33.5 cm")
    assert isinstance(res, ParsedReading)
    assert res.valid is True
    assert res.distance_cm == 33.5


def test_parse_legacy_no_echo():
    res = parse_serial_line("NO ECHO")
    assert isinstance(res, ParsedReading)
    assert res.valid is False
    assert res.distance_cm is None


def test_parse_ack_and_err():
    ack = parse_serial_line('{"type":"ack","watch_cm":15.0,"critical_cm":6.0}')
    assert isinstance(ack, ParsedAck)
    assert ack.watch_cm == 15.0
    assert ack.critical_cm == 6.0

    err = parse_serial_line('{"type":"err","reason":"invalid_thresholds"}')
    assert isinstance(err, ParsedError)
    assert err.reason == "invalid_thresholds"


@pytest.mark.parametrize(
    "line",
    [
        "",
        "   ",
        "Distance: not-a-number cm",
        '{"type":"reading","distance_cm":25.4',
        '{"type":"reading","distance_cm":"abc","level":"SAFE","valid":true,"seq":1}',
        '{"type":"reading","distance_cm":25.4,"level":"BAD","valid":true,"seq":1}',
        '{"type":"ack","watch_cm":5.0,"critical_cm":12.0}',
        '{"type":"unknown","x":1}',
    ],
)
def test_parse_malformed_lines(line: str):
    res = parse_serial_line(line)
    assert isinstance(res, MalformedLine)


def test_format_set_thresholds_command():
    assert format_set_thresholds_command(15.0, 6.0) == "SET,15.00,6.00\n"
    with pytest.raises(ValueError):
        format_set_thresholds_command(5.0, 12.0)
    with pytest.raises(ValueError):
        format_set_thresholds_command(12.0, 1.0)
    with pytest.raises(ValueError):
        format_set_thresholds_command(450.0, 10.0)
