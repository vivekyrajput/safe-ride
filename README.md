# SAFE-RIDE — Smart Accident Detection, Verification & Emergency Response

Complete full-stack **SAFE-RIDE** implementation featuring:
1. **ESP32 Firmware (`firmware/safe_ride/`)** — runs without a physical MPU6050 sensor using hardcoded motion profiles (`USE_MOCK_MPU true`) while keeping NEO-6M GPS, Buzzer, LED, CANCEL/SOS buttons, LittleFS Digital Black Box, and Wi-Fi telemetry operational.
2. **Express + SSE Backend (`backend/`)** — real-time Server-Sent Events telemetry stream, REST API, persistent Digital Black Box JSON storage, CSV/JSON export, and built-in **Virtual ESP32 Twin** simulator.
3. **React + Tailwind + Leaflet Frontend (`frontend/`)** — automotive safety command center UI with live dual-channel SVG telemetry oscilloscopes, 6-stage verification pipeline visualizer, interactive countdown ring, live OpenStreetMap vehicle tracker, and Digital Black Box log table.

## Project Structure

```text
Safe-Ride/
├── backend/
│   ├── server.js               # Express REST + SSE API & Virtual ESP32 Twin
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx             # Command Center HUD & live SSE state
│   │   ├── components/         # PipelineStepper, TelemetryCharts, VehicleMap, HardwareTwinCard, BlackBoxTable
│   │   └── utils/sound.js      # Web Audio warning/alarm synthesizer
│   ├── vercel.json             # Vercel frontend deploy config
│   └── package.json
├── firmware/safe_ride/
│   ├── safe_ride.ino           # ESP32 main sketch
│   ├── config.h                # Pinout, thresholds, Wi-Fi/Dashboard URL, USE_MOCK_MPU flag
│   ├── mpu_provider.h/.cpp     # Hardcoded MPU6050 scenarios + real I2C MPU6050 driver
│   ├── accident_detector.h/.cpp # Multi-stage verification + countdown + SOS logic
│   ├── gps_provider.h/.cpp     # Zero-dependency NEO-6M NMEA parser + indoor fallback
│   └── blackbox.h/.cpp         # LittleFS Digital Black Box + offline retry sync
├── tests/
│   ├── test_firmware_logic.cpp # C++ unit tests
│   ├── test_backend.js         # Node.js Express backend integration tests
│   └── test_dashboard.py       # Legacy Python server tests
├── Dockerfile                  # Multi-stage production container (frontend + backend)
├── docker-compose.yml          # Containerized full-stack deployment
└── render.yaml                 # Render cloud deployment blueprint
```

## Running Locally

### 1. Start the Backend (`port 5050`)
```bash
cd backend && npm install && npm start
```

### 2. Start the Frontend (`port 5173` dev or `4173` production preview)
```bash
cd frontend && npm install && npm run build && npm run preview -- --host 0.0.0.0 --port 4173
```

Open `http://localhost:4173` (or `http://localhost:5050`).

## Cloud Deployment Options

- **Docker:** `docker compose up --build` (exposes full-stack app on port `5050`)
- **Render:** Connect repository using `render.yaml`
- **Split Deploy (Vercel Frontend + Render/Railway Backend):** Deploy `frontend/` to Vercel with `VITE_API_URL=https://<your-backend-url>` and `backend/` as a Node web service.

## Running Automated Tests

```bash
g++ -std=c++17 -Wall -Wextra -I./firmware/safe_ride \
  tests/test_firmware_logic.cpp \
  firmware/safe_ride/mpu_provider.cpp \
  firmware/safe_ride/accident_detector.cpp \
  firmware/safe_ride/gps_provider.cpp \
  firmware/safe_ride/blackbox.cpp \
  -o /tmp/test_safe_ride && /tmp/test_safe_ride

node tests/test_backend.js
```
