#!/usr/bin/env python3
"""
SAFE-RIDE IoT Dashboard Server (Zero external dependencies, Python 3 stdlib only).

Endpoints:
  GET  /              -> Serves dashboard/index.html
  GET  /api/state     -> Returns latest telemetry, active alert, and Black Box history
  POST /api/telemetry -> Receives live ESP32 telemetry; returns any queued remote command
  POST /api/alert     -> Receives accident / SOS / cancel / offline-synced Black Box events
  POST /api/command   -> Queues a remote command for the ESP32 (impact, pothole, brake, sos, cancel, reset)
  POST /api/clear     -> Clears stored dashboard event history
"""

import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "0.0.0.0"
PORT = int(os.environ.get("SAFE_RIDE_PORT", "5050"))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INDEX_PATH = os.path.join(BASE_DIR, "index.html")
HISTORY_PATH = os.path.join(BASE_DIR, "blackbox_history.json")
MAX_HISTORY = 100
DEVICE_OFFLINE_TIMEOUT_SEC = 8.0

_lock = threading.Lock()
_pending_command = None
_latest_telemetry = {
    "device_id": "SAFE-RIDE-ESP32",
    "state": "OFFLINE",
    "mpu_mode": "MOCK_HARDCODED",
    "mock_scenario": "NORMAL",
    "accel_g": 1.00,
    "gyro_dps": 0.0,
    "ax": 0.0,
    "ay": 0.0,
    "az": 1.0,
    "gx": 0.0,
    "gy": 0.0,
    "gz": 0.0,
    "peak_accel_g": 0.0,
    "peak_gyro_dps": 0.0,
    "countdown_ms": 0,
    "latitude": 28.613900,
    "longitude": 77.209000,
    "gps_fix": False,
    "gps_fallback": True,
    "wifi_online": False,
    "blackbox_total": 0,
    "blackbox_pending": 0,
    "timestamp": "--",
    "last_seen_epoch": 0,
}


def load_history():
    if not os.path.exists(HISTORY_PATH):
        return []
    try:
        with open(HISTORY_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def save_history(history):
    with open(HISTORY_PATH, "w", encoding="utf-8") as f:
        json.dump(history[-MAX_HISTORY:], f, indent=2)


_history = load_history()


class SafeRideHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        # Keep console logs concise and readable
        print(f"[DASHBOARD] {self.address_string()} - {format % args}")

    def _send_json(self, status_code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def _send_html(self, html_bytes):
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(html_bytes)))
        self.end_headers()
        self.wfile.write(html_bytes)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 65536:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if self.path == "/" or self.path.startswith("/index.html"):
            try:
                with open(INDEX_PATH, "rb") as f:
                    self._send_html(f.read())
            except OSError:
                self.send_error(404, "index.html not found")
            return

        if self.path == "/api/state":
            with _lock:
                telem = dict(_latest_telemetry)
                now = time.time()
                last_seen = telem.get("last_seen_epoch", 0)
                device_connected = (now - last_seen) <= DEVICE_OFFLINE_TIMEOUT_SEC
                telem["device_connected"] = device_connected
                if not device_connected:
                    telem["wifi_online"] = False
                    if telem.get("state") == "MONITORING":
                        telem["state"] = "OFFLINE"

                active_alert = None
                for item in reversed(_history):
                    if item.get("alert_status") in ("ALERT_SENT", "SOS_MANUAL") and not item.get("acknowledged"):
                        active_alert = item
                        break

                payload = {
                    "telemetry": telem,
                    "active_alert": active_alert,
                    "history": list(reversed(_history)),
                    "pending_command": _pending_command,
                }
            self._send_json(200, payload)
            return

        self.send_error(404, "Not Found")

    def do_POST(self):
        global _pending_command

        data = self._read_json_body()
        if data is None:
            self._send_json(400, {"error": "Invalid JSON"})
            return

        if self.path == "/api/telemetry":
            with _lock:
                _latest_telemetry.update(data)
                _latest_telemetry["last_seen_epoch"] = time.time()
                _latest_telemetry["wifi_online"] = True
                cmd = _pending_command
                _pending_command = None
            resp = {"ok": True}
            if cmd:
                resp["command"] = cmd
            self._send_json(200, resp)
            return

        if self.path == "/api/alert":
            with _lock:
                record = dict(data)
                record.setdefault("received_at", time.strftime("%Y-%m-%d %H:%M:%S"))
                record.setdefault("acknowledged", False)
                _history.append(record)
                if len(_history) > MAX_HISTORY:
                    del _history[:-MAX_HISTORY]
                save_history(_history)

                # Reflect alert state in telemetry even for standalone tests
                if record.get("alert_status") in ("ALERT_SENT", "SOS_MANUAL"):
                    _latest_telemetry["state"] = "ALERT_SENT"
                    _latest_telemetry["peak_accel_g"] = record.get(
                        "peak_accel_g", _latest_telemetry.get("peak_accel_g", 0)
                    )
                    _latest_telemetry["peak_gyro_dps"] = record.get(
                        "peak_gyro_dps", _latest_telemetry.get("peak_gyro_dps", 0)
                    )
                    if "latitude" in record and "longitude" in record:
                        _latest_telemetry["latitude"] = record["latitude"]
                        _latest_telemetry["longitude"] = record["longitude"]
            self._send_json(200, {"ok": True, "stored_total": len(_history)})
            return

        if self.path == "/api/command":
            cmd = str(data.get("command", "")).strip().lower()
            allowed = {"impact", "pothole", "brake", "sos", "cancel", "reset"}
            if cmd not in allowed:
                self._send_json(400, {"error": f"Unsupported command '{cmd}'"})
                return
            with _lock:
                _pending_command = cmd
            self._send_json(200, {"ok": True, "queued_command": cmd})
            return

        if self.path == "/api/ack":
            with _lock:
                for item in _history:
                    if item.get("alert_status") in ("ALERT_SENT", "SOS_MANUAL"):
                        item["acknowledged"] = True
                save_history(_history)
                if _latest_telemetry.get("state") == "ALERT_SENT":
                    _latest_telemetry["state"] = "MONITORING"
            self._send_json(200, {"ok": True})
            return

        if self.path == "/api/clear":
            with _lock:
                _history.clear()
                save_history(_history)
            self._send_json(200, {"ok": True})
            return

        self.send_error(404, "Not Found")


def run_server(host=HOST, port=PORT):
    server = ThreadingHTTPServer((host, port), SafeRideHandler)
    print(f"SAFE-RIDE IoT Dashboard running at http://localhost:{port}")
    print(f"ESP32 DASHBOARD_BASE_URL should point to http://<YOUR_PC_LAN_IP>:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down SAFE-RIDE Dashboard.")
        server.server_close()


if __name__ == "__main__":
    run_server()
