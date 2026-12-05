# DrainGuard — IoT Smart Drainage Monitoring & Real-Time Alert System

End-to-end ultrasonic drainage monitoring platform built around an Arduino Nano + HC-SR04 prototype, a FastAPI + SQLite telemetry backend, and a dark industrial React control-room dashboard.

## Architecture

```mermaid
flowchart LR
    HC["HC-SR04 (Trig D2, Echo D4)"] --> NANO["Arduino Nano (9600 baud JSON, millis() LED/Buzzer)"]
    NANO -->|"USB Serial"| SER["SerialSource (Thread + Auto-Reconnect)"]
    SIM["SimulationSource (Scenarios + 60s Demo)"] --> PIPE["PipelineService (Validation, Hysteresis, Stale Watchdog)"]
    SER --> PIPE
    PIPE --> ALERT["AlertEngine (3-Sample Confirm + Dedup)"]
    PIPE --> DB[("SQLite (UTC, Source-Isolated)")]
    ALERT --> DB
    PIPE -->|"5 Hz WebSocket /ws"| UI["React + TypeScript Dashboard"]
    DB --> REST["FastAPI REST /api/*"]
    REST --> UI
```

## Hardware Wiring (Unchanged)

| Component | Arduino Nano Pin | Notes |
| --- | --- | --- |
| HC-SR04 `VCC` | `5V` | Regulated 5V supply |
| HC-SR04 `GND` | `GND` | Common ground |
| HC-SR04 `TRIG` | `D2` | 10 µs trigger pulse (`>= 60 ms` ping spacing) |
| HC-SR04 `ECHO` | `D4` | `pulseIn` echo return |
| Green LED | `D6` | Solid in `SAFE` & `WATCH`; alternating in `SENSOR FAULT` |
| Red LED | `D7` | Slow blink in `WATCH`; fast blink in `CRITICAL`; alternating in `SENSOR FAULT` |
| Buzzer | `D8` | `1000 Hz` pulse in `CRITICAL` (latches if echo lost while `CRITICAL`) |
| Serial | USB (`9600` baud) | Newline-delimited JSON (`hello`, `reading`, `ack`, `err`) + `SET,<watch>,<critical>` |

## Firmware Setup & Upload

1. Original prototype sketch (untouched): [`firmware/original/original.ino`](firmware/original/original.ino).
2. Upgraded telemetry sketch: [`firmware/drainage_monitor/drainage_monitor.ino`](firmware/drainage_monitor/drainage_monitor.ino).
3. Open `firmware/drainage_monitor/drainage_monitor.ino` in Arduino IDE, select **Board: Arduino Nano**, choose your COM port, and click **Upload**.
4. Close the Arduino IDE Serial Monitor before connecting from the web dashboard (only one app can hold a serial port open at a time).

## Quick Start (Windows / macOS / Linux)

### Prerequisites
- Python 3.11+ (`fastapi`, `uvicorn`, `pydantic`, `pydantic-settings`, `sqlalchemy`, `pyserial`)
- Node.js 20+ (only needed once to build the offline frontend bundle)

### One-Command Run
- **Windows:**
  ```bat
  scripts\start.bat
  ```
- **macOS / Linux:**
  ```bash
  chmod +x scripts/start.sh
  ./scripts/start.sh
  ```
Then open **http://127.0.0.1:8000** in your browser. OpenAPI docs are available at **http://127.0.0.1:8000/docs**.

For production and container deployment, see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). Hardware mode remains a direct-host deployment by default so the Arduino's serial port is never exposed or simulated implicitly.

## Calibration Guide

1. Measure the vertical distance in centimeters from the HC-SR04 transducer face down to the dry drain floor (`sensor_height_cm`).
2. Enter `sensor_height_cm` on the **Configuration** page so the dashboard computes water depth (`sensor_height_cm - distance_cm`) and fill percentage. Until configured, the dashboard honestly reports distance only and does not guess a fill percentage.
3. Hardware thresholds default to `watch_cm = 12.0` and `critical_cm = 5.0` (matching the Arduino firmware). Updating hardware thresholds in the UI immediately sends `SET,<watch_cm>,<critical_cm>` to the Nano and displays `SYNCED` once `ack` is received.
4. Simulation mode maintains its own isolated config profile (`sensor_height_cm = 45.0`, `watch_cm = 18.0`, `critical_cm = 10.0`) so simulation tests never alter hardware defaults.

## Troubleshooting

- **Port is busy / Access denied:** Close Arduino IDE Serial Monitor or any other terminal holding the COM/tty port, then click **Connect**.
- **No readings / STALE:** Check HC-SR04 wiring on `D2`/`D4` and confirm `9600` baud. After `3 s` without a reading, the dashboard marks data `STALE` rather than `SAFE`.
- **Sensor Fault:** Occurs when echo is lost (`duration == 0`) or outside `2–400 cm` for 3 consecutive pings.

## Screenshots

Working demo evidence is stored in [`docs/workingdemo`](docs/workingdemo), including hardware configuration, live monitoring, safe/critical states, alerts, analytics, and system health:

- [Hardware Test Evidence](docs/HARDWARE_TEST.md#working-demo-evidence)
- [Configuration screenshot](docs/workingdemo/drainagemonitor1pic.png)
- [Analytics screenshot](docs/workingdemo/drainagemonitor2.png)
- [Live monitoring screenshot](docs/workingdemo/drainagemonitor4pic.png)
- [Dashboard screenshot](docs/workingdemo/drainagemonitor5pic.png)
- [System health screenshot](docs/workingdemo/drainagemonitor6pic.png)

## Prototype Limitations & Safety Disclaimer

> **Important:** This system is an engineering prototype. It measures ultrasonic air-gap distance above a surface and **infers** possible drainage blockage from rising water levels. It does **not** directly detect physical debris or pipe obstructions, and it is **not** a certified safety, flood-warning, or life-safety product.
