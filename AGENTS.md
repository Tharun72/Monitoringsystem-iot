# Agent Rules — IoT Smart Drainage Monitoring System

These rules are non-negotiable and must be followed in every session:

1. Never fabricate readings in hardware mode.
2. Never switch to simulation mode automatically.
3. Every stored reading and alert carries its source: `hardware` or `simulation`. Analytics, charts, and exports never mix the two.
4. A missing, invalid, or stale reading must never be shown as SAFE. Show OFFLINE, STALE, or SENSOR FAULT.
5. Do not change the wiring or pin numbers (`trigPin=2`, `echoPin=4`, `greenLED=6`, `redLED=7`, `buzzer=8`, `9600` baud).
6. Do not claim anything was tested on real hardware unless the user confirms it.
7. Never show raw stack traces in the UI, and never use placeholder pages, dead buttons, TODO stubs, or hardcoded dashboard numbers.
