import time
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.main import create_app
from app.models import Reading


def _make_test_client(session_factory, fake_port=None):
    def serial_factory(_port, _baud, _timeout):
        if fake_port is None:
            raise FileNotFoundError("No serial port")
        return fake_port

    app = create_app(
        session_factory=session_factory,
        serial_factory=serial_factory,
        enable_background_tasks=False,
    )
    return TestClient(app)


def test_health_openapi_and_config_validation(session_factory):
    with _make_test_client(session_factory) as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/openapi.json").status_code == 200
        state = client.get("/api/state").json()
        assert state["active_mode"] == "hardware"
        assert state["reading"]["effective_status"] == "OFFLINE"
        assert state["config"]["watch_cm"] == 12.0
        assert state["config"]["critical_cm"] == 5.0

        # Reject watch_cm <= critical_cm
        bad = client.put(
            "/api/config",
            json={"watch_cm": 5.0, "critical_cm": 12.0},
        )
        assert bad.status_code == 422

        # Simulation controls blocked in hardware mode
        locked = client.post("/api/simulation/distance", json={"distance_cm": 20.0})
        assert locked.status_code == 409


def test_simulation_six_demo_cases_alerts_stats_and_csv_isolation(session_factory):
    with _make_test_client(session_factory) as client:
        # Insert one hardware reading directly to prove source isolation
        with session_factory() as session:
            session.add(
                Reading(
                    distance_cm=30.0,
                    level="SAFE",
                    valid=True,
                    timestamp=datetime(2026, 12, 3, 10, 0, 0, tzinfo=timezone.utc),
                    source="hardware",
                )
            )
            session.commit()

        # Explicitly switch to simulation mode
        res = client.post("/api/mode", json={"mode": "simulation"})
        assert res.status_code == 200
        assert res.json()["active_mode"] == "simulation"

        # Verify simulation profile uses 18.0 / 10.0 / 45.0 while hardware stays 12.0 / 5.0 / None
        configs = client.get("/api/configs").json()
        assert configs["hardware"]["watch_cm"] == 12.0
        assert configs["hardware"]["critical_cm"] == 5.0
        assert configs["hardware"]["sensor_height_cm"] is None
        assert configs["simulation"]["watch_cm"] == 18.0
        assert configs["simulation"]["critical_cm"] == 10.0
        assert configs["simulation"]["sensor_height_cm"] == 45.0

        demo_cases = [
            (26.4, 18.6, "SAFE"),
            (18.0, 27.0, "WATCH"),
            (17.0, 28.0, "WATCH"),
            (10.1, 34.9, "WATCH"),
            (10.0, 35.0, "CRITICAL"),
            (9.0, 36.0, "CRITICAL"),
        ]
        for idx, (dist, exp_water, exp_status) in enumerate(demo_cases):
            if idx == len(demo_cases) - 1:
                # Allow 1.0 s persist interval to elapse so same-state CRITICAL 9.0 cm persists
                time.sleep(1.05)
            # Send 3 consecutive frames so 3-reading alert confirmation fires for WATCH and CRITICAL
            for _ in range(3):
                client.post("/api/simulation/distance", json={"distance_cm": dist})
            st = client.get("/api/state").json()
            assert st["reading"]["source"] == "simulation"
            assert st["reading"]["distance_cm"] == dist
            assert st["reading"]["water_level_cm"] == exp_water
            assert st["reading"]["effective_status"] == exp_status

        # Check alerts created only in simulation source
        sim_alerts = client.get("/api/alerts?source=simulation").json()
        hw_alerts = client.get("/api/alerts?source=hardware").json()
        assert hw_alerts["total"] == 0
        types = {a["type"]: a for a in sim_alerts["items"]}
        assert "WATCH" in types
        assert "CRITICAL" in types
        assert types["WATCH"]["resolved_at"] is not None
        assert types["CRITICAL"]["resolved_at"] is None

        # Acknowledge CRITICAL alert -> must stay unresolved
        crit_id = types["CRITICAL"]["id"]
        ack_res = client.post(f"/api/alerts/{crit_id}/acknowledge").json()
        assert ack_res["acknowledged"] is True
        assert ack_res["resolved_at"] is None

        # CSV export strictly contains simulation rows only
        csv_res = client.get("/api/export.csv?source=simulation")
        assert csv_res.status_code == 200
        lines = csv_res.text.strip().splitlines()
        assert len(lines) >= 4
        assert all(",simulation," in row for row in lines[1:])
        assert all(",hardware," not in row for row in lines[1:])

        # Stats endpoint
        stats = client.get("/api/stats?source=simulation").json()
        assert stats["source"] == "simulation"
        assert stats["min_distance_cm"] == 9.0
        assert stats["max_distance_cm"] == 26.4
        assert len(stats["distribution"]) == 4


def test_hardware_connect_ws_and_downsample(session_factory, fake_serial_cls):
    fake = fake_serial_cls(
        lines=[
            b'{"type":"hello","fw":"1.0.0","watch_cm":12.0,"critical_cm":5.0}\n',
            b'{"type":"ack","watch_cm":12.0,"critical_cm":5.0}\n',
            b'{"type":"reading","distance_cm":24.5,"level":"SAFE","valid":true,"seq":1}\n',
        ]
    )
    with _make_test_client(session_factory, fake_port=fake) as client:
        with client.websocket_connect("/ws") as ws:
            conn = client.post("/api/device/connect", json={"port": "COM9", "baud_rate": 9600})
            assert conn.status_code == 200

            deadline = time.monotonic() + 2.0
            got_reading = False
            while time.monotonic() < deadline:
                st = client.get("/api/state").json()
                if st["reading"]["distance_cm"] == 24.5:
                    got_reading = True
                    break
                time.sleep(0.03)
            assert got_reading is True

            # Verify WS received typed messages
            msg = ws.receive_json()
            assert msg["type"] in {"device_status", "serial_raw", "reading", "alert", "config_updated"}

        console = client.get("/api/serial/console").json()
        assert len(console["lines"]) >= 2

        down = client.get("/api/readings?source=hardware&downsample_s=60").json()
        assert down["total"] >= 1
        assert down["items"][0]["distance_cm"] == 24.5

        disc = client.post("/api/device/disconnect").json()
        assert disc["status"] == "DISCONNECTED"
