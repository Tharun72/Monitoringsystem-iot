# Real Hardware Verification Checklist

Run these checks with your physical Arduino Nano + HC-SR04 + LEDs + buzzer:

## 1. Firmware Upload & Serial Monitor
- [ ] Upload `firmware/drainage_monitor/drainage_monitor.ino` via Arduino IDE (`9600` baud).
- [ ] Open Serial Monitor (`9600` baud, `Newline`): verify `{"type":"hello","fw":"1.0.0","watch_cm":12.0,"critical_cm":5.0}` appears on boot.
- [ ] Confirm `{"type":"reading",...}` streams steadily at ~5 lines/sec.
- [ ] Send `SET,15.0,6.0` and verify `{"type":"ack","watch_cm":15.0,"critical_cm":6.0}` replies immediately.
- [ ] Close Arduino IDE Serial Monitor before connecting the backend.

## 2. Physical LEDs, Buzzer & Dashboard Sync
- [ ] Target `>= 12.0 cm` (with default thresholds): Green LED solid, Red LED off, buzzer silent, dashboard `SAFE`.
- [ ] Target `5.0 .. 11.9 cm`: Green LED solid, Red LED slow blink, buzzer silent, dashboard `WATCH` after 3 consecutive readings.
- [ ] Target `< 5.0 cm`: Green LED off, Red LED fast blink, buzzer pulsing 1000 Hz, dashboard `CRITICAL` + global banner.
- [ ] Threshold sync: Change `watch_cm` / `critical_cm` in **Configuration** and verify `Threshold Sync` returns `SYNCED`.

## 3. Fault, Stale & Unplug Resilience
- [ ] Cover/disconnect echo while in `SAFE`: Red/Green alternating pattern, serial `valid:false`, dashboard `SENSOR FAULT`.
- [ ] Cover/disconnect echo while in `CRITICAL`: Physical Red LED + buzzer remain latched active while dashboard reports `SENSOR FAULT` (active `CRITICAL` alert preserved).
- [ ] Unplug USB cable: Dashboard transitions to `OFFLINE`, greyed-out last distance + age, and creates `DEVICE_DISCONNECTED` alert.
- [ ] Replug USB cable: Backend auto-reconnects, resolves `DEVICE_DISCONNECTED`, re-syncs thresholds, and resumes `5 Hz` updates.
- [ ] Restart backend server and confirm persisted readings & alerts reload from SQLite.

## Working Demo Evidence

These screenshots are captured from the running project with the hardware COM port connected. They demonstrate the local UI and backend integration, not certified or long-duration hardware testing.

### Hardware Configuration
![Hardware configuration and isolated source profiles](workingdemo/drainagemonitor1pic.png)

### Hardware Analytics
![Hardware analytics, status distribution, and distance history](workingdemo/drainagemonitor2.png)

### Live Monitoring - Safe State
![Hardware live monitoring showing SAFE readings](workingdemo/drainagemonitor4pic.png)

### Dashboard - Safe State
![Hardware dashboard showing a SAFE reading](workingdemo/drainagemonitor5pic.png)

### System Health
![Hardware system health diagnostics](workingdemo/drainagemonitor6pic.png)

### Live Monitoring - Critical State
![Hardware live monitoring showing CRITICAL readings](workingdemo/drainagemonitor7.png)

### Dashboard - Critical State
![Hardware dashboard showing a CRITICAL alert](workingdemo/drainagemonitor8.png)

### Analytics - Critical Period
![Hardware analytics during CRITICAL and resolved periods](workingdemo/drainagemonitor8pic.png)

### Alerts History
![Hardware alert history with rapid-rise and critical alerts](workingdemo/drainagemonitor10pic.png)

### Live Monitoring - Additional Safe Evidence
![Additional hardware live-monitoring SAFE evidence](workingdemo/Screenshot%202026-12-05%20174600.png)
