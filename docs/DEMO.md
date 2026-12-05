# 5-Minute Live Demonstration Script

## 0:00 – 1:00 | Architecture & Honest Telemetry Overview
1. Launch the platform via `scripts\start.bat` (or `./scripts/start.sh`) and open `http://127.0.0.1:8000`.
2. Point out the **Hardware Mode** defaults (`OFFLINE` when no Arduino is plugged in—never fabricated as `SAFE`) and unconfigured `sensor_height_cm` prompt on the tank gauge.

## 1:00 – 3:00 | Isolated Simulation Demo (6-Case Validation & 60s Run)
1. Navigate to **Configuration**, click **Switch to Simulation Mode**, and confirm in the modal.
2. Highlight the persistent **SIMULATION** banner at the top and confirm the separate simulation profile (`45 cm` height, `18 cm` WATCH, `10 cm` CRITICAL).
3. Step through the 6 DEMO presets (`26.4 -> 18.0 -> 17.0 -> 10.1 -> 10.0 -> 9.0 cm`) or click **Run Demo (60s Sequence)** and return to **Dashboard**:
   - Watch the SVG tank gauge move from `18.6 cm` (`SAFE`) to `27.0–34.9 cm` (`WATCH`) to `35.0–36.0 cm` (`CRITICAL`).
   - Observe the global **CRITICAL** banner appear and trigger an active alert.
4. Open **Alerts**, acknowledge the alert (showing that acknowledging does not resolve an active condition), then watch **Recovery** resolve it automatically.

## 3:00 – 4:30 | Live Hardware Check (When Arduino Nano Is Connected)
1. Switch back to **Hardware Mode** in **Configuration**, select the Nano COM port, and click **Connect**.
2. Open **Live Monitoring** to display the raw 9600-baud JSON serial console alongside the 5 Hz chart.
3. Move an obstacle toward the HC-SR04 below `12 cm` (`WATCH`) and `5 cm` (`CRITICAL`), confirming the physical green/red LEDs, 1000 Hz buzzer, and dashboard status agree.
4. Unplug the USB cable briefly to demonstrate immediate `OFFLINE` detection + `DEVICE_DISCONNECTED` alert, then replug to show automatic backoff reconnect.

## 4:30 – 5:00 | Analytics & Source-Isolated CSV Export
1. Open **Analytics**, inspect min/max/avg distance and time-weighted status distribution, and click **Export CSV** to show strictly separated `hardware` vs `simulation` rows.
