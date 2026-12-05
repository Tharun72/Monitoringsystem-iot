# Architectural Decisions Log

## 1. Default `sensor_height_cm` is `null` (unconfigured)
- **Context:** Computing water depth (`sensor_height_cm - distance_cm`) and tank fill percentage requires knowing the physical mounting height of the HC-SR04 above the drain floor.
- **Decision:** Default `sensor_height_cm` to `null` in the database `config` table.
- **Rationale:** Guessing a height would display fabricated fill percentages. When `null`, the tank gauge displays raw distance (`cm`) with threshold markers and prompts the operator to calibrate sensor height in Configuration.

## 2. Firmware Echo-Loss Debounce (3 Consecutive Invalid Pings)
- **Context:** Ultrasonic sensors occasionally drop a single echo (`duration == 0`) or return an out-of-range spike (`< 2 cm` or `> 400 cm`) due to surface ripples or acoustic interference.
- **Decision:** Pings run every `70 ms`. A sensor fault (`valid: false`, `distance_cm: null`, `level: "UNKNOWN"`) is declared after `3` consecutive invalid pings (`~210 ms`), clearing the 5-sample rolling median buffer so stale distances do not linger on recovery.
- **Rationale:** Eliminates single-ping noise while still detecting real echo loss well inside the backend's `3.0 s` stale threshold.

## 3. Hysteresis Clamping When Thresholds Are Close
- **Context:** Default hysteresis is `0.5 cm`. If an operator configures `watch_cm - critical_cm <= 0.5`, naive hysteresis could overlap thresholds.
- **Decision:** Firmware and backend enforce `watch_cm > critical_cm` and clamp effective hysteresis to `min(hysteresis_cm, (watch_cm - critical_cm) * 0.4)` if the gap is narrow.
- **Rationale:** Guarantees deterministic state ordering (`CRITICAL < WATCH < SAFE`) under all valid threshold configurations.

## 4. Rapid-Rise Alert Window and Default Rate
- **Context:** Section 5 specifies an optional rapid-rise alert when distance drops faster than a configurable rate.
- **Decision:** Enabled by default (`rapid_rise_enabled = true`, `rapid_rise_cm_per_min = 10.0`) evaluated across a `10 s` rolling window of valid readings (requiring at least 2 readings spanning >= `3 s` to prevent single-sample jitter).
- **Rationale:** Sensitive enough to catch sudden blockages within seconds during live demos while ignoring normal measurement noise.

## 5. Raw Serial Console Stream Scope
- **Context:** The Live Monitoring page includes a raw serial console to prove real hardware data flow.
- **Decision:** Stream raw serial lines (and malformed line indicators) over `/ws` (`serial_raw` events) and keep a bounded ring buffer in memory rather than persisting every raw text line in SQLite.
- **Rationale:** Keeps SQLite focused on structured `readings`, `alerts`, `device`, and `config` tables without unbounded text growth.

## 6. Separate Configuration Profiles per Source (`hardware` vs `simulation`)
- **Context:** Hardware mode uses Arduino firmware defaults (`watch_cm = 12.0`, `critical_cm = 5.0`, `sensor_height_cm = null`) while the 6-case DEMO/Simulation validation dataset uses `watch_cm = 18.0`, `critical_cm = 10.0`, `sensor_height_cm = 45.0`.
- **Decision:** Store per-source configuration in the `config` table keyed by `source` (`"hardware"` and `"simulation"`), plus a global `system_settings` / `active_mode` state so hardware and simulation thresholds never silently overwrite or mix with each other.
- **Rationale:** Preserves real hardware calibration separately from simulation/demo scenarios and guarantees firmware thresholds (`12.0` / `5.0`) remain untouched by simulation experiments.

## 7. Boundary Inclusivity (`<` vs `<=`) Across Hardware & Demo Validation
- **Context:** The Arduino firmware (`drainage_monitor.ino`) classifies `CRITICAL` at `distance < critical_cm` and `WATCH` at `critical_cm <= distance < watch_cm` (so `5.0` is `WATCH` and `12.0` is `SAFE`). The 6-case DEMO validation dataset explicitly defines `18.0` as the `WATCH` boundary ("WATCH begins at 18 cm") and `10.0` as the `CRITICAL` boundary ("CRITICAL begins at 10 cm").
- **Decision:** Support a per-source `boundary_inclusive` flag (`false` for `hardware` to match the Arduino firmware; `true` for the `simulation` DEMO profile so `<= 18.0` is `WATCH` and `<= 10.0` is `CRITICAL`, configurable via API/UI).
- **Rationale:** Keeps the backend 100% consistent with the Arduino Nano LEDs/buzzer in hardware mode while accurately validating every boundary case in the 6-case DEMO dataset.
