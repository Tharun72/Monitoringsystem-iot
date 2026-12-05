# Deployment Guide

## Local hardware host (recommended for an Arduino Nano)

The host that owns the Arduino's USB serial port must run the service directly. The backend begins in **hardware** mode but remains `OFFLINE` until an operator selects the detected port and explicitly clicks **Connect**. It never invents readings or switches to simulation mode.

1. Install Python 3.11+ and Node.js 20+.
2. From the repository root, run `scripts\start.bat` on Windows or `./scripts/start.sh` on Linux/macOS. The scripts create `.env` from `.env.example`, install missing dependencies, build the frontend, and start the service.
3. Leave `APP_HOST=127.0.0.1` for a single-machine installation. For a trusted private network, set `APP_HOST=0.0.0.0` and protect access with a firewall or authenticated reverse proxy.
4. Open `http://<host>:<APP_PORT>` and use **Configuration** to select the Arduino port. The firmware and API only use 9600 baud.
5. Complete the unchecked physical checks in [HARDWARE_TEST.md](HARDWARE_TEST.md) before relying on the installation. This repository does not claim that real hardware has been tested.

## Container deployment (simulation or API-only)

```bash
docker compose up --build -d
docker compose ps
```

The Compose service stores SQLite data in the named `drainage-data` volume and serves the dashboard and API on `127.0.0.1:8000` by default. Set `DRAINGUARD_PORT` before startup to publish a different host port. To expose it beyond the host, set `DRAINGUARD_BIND_HOST` only on a trusted private network and place an authenticated reverse proxy in front of it.

Containers do not automatically receive a Windows COM port or a Linux USB device. Use the local hardware-host method above for a Nano unless you deliberately configure your container runtime to pass through the correct serial device and secure the resulting network endpoint.

## Operational checks

After startup, verify `GET /api/health` returns `status: "ok"`, then visit **System Health** in the dashboard. The database counters intentionally report hardware and simulation totals separately; analytics and CSV exports require one source at a time.
