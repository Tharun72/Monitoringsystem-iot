import pytest
from pydantic import ValidationError

from app.schemas import DeviceConnectRequest


def test_device_connect_request_only_accepts_firmware_baud_rate():
    request = DeviceConnectRequest(port="COM4", baud_rate=9600)
    assert request.baud_rate == 9600

    with pytest.raises(ValidationError):
        DeviceConnectRequest(port="COM4", baud_rate=115200)
