#!/usr/bin/env python3
"""Integration tests for the SAFE-RIDE IoT Dashboard server."""

import json
import os
import sys
import threading
import tempfile
import urllib.request
from http.server import ThreadingHTTPServer

DASHBOARD_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dashboard"))
sys.path.insert(0, DASHBOARD_DIR)

import server as dash_server  # noqa: E402


def http_json(url, method="GET", payload=None):
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=5) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def run_tests():
    # Isolate history file to a temp path for clean testing
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".json")
    tmp.close()
    dash_server.HISTORY_PATH = tmp.name
    dash_server._history.clear()

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), dash_server.SafeRideHandler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()

    base = f"http://127.0.0.1:{port}"
    try:
        # 1. Serve HTML dashboard
        with urllib.request.urlopen(f"{base}/", timeout=5) as resp:
            assert resp.status == 200
            html = resp.read().decode("utf-8")
            assert "SAFE-RIDE IoT Monitoring Dashboard" in html

        # 2. Queue remote command and receive it on ESP32 telemetry poll
        status, res = http_json(f"{base}/api/command", "POST", {"command": "impact"})
        assert status == 200 and res["queued_command"] == "impact"

        status, res = http_json(
            f"{base}/api/telemetry",
            "POST",
            {
                "state": "MONITORING",
                "mpu_mode": "MOCK_HARDCODED",
                "accel_g": 1.01,
                "gyro_dps": 0.5,
                "latitude": 28.6139,
                "longitude": 77.2090,
            },
        )
        assert status == 200 and res.get("command") == "impact"

        # Next telemetry poll should NOT re-deliver the consumed command
        status, res = http_json(f"{base}/api/telemetry", "POST", {"state": "COUNTDOWN"})
        assert status == 200 and "command" not in res

        # 3. Post an emergency alert and verify /api/state reflects active_alert + history
        status, res = http_json(
            f"{base}/api/alert",
            "POST",
            {
                "event_id": 1,
                "timestamp": "14:35:20",
                "latitude": 28.6139,
                "longitude": 77.2090,
                "peak_accel_g": 4.92,
                "peak_gyro_dps": 316.5,
                "alert_status": "ALERT_SENT",
                "connectivity": "ONLINE",
                "mpu_mode": "MOCK_HARDCODED",
            },
        )
        assert status == 200 and res["stored_total"] == 1

        status, state = http_json(f"{base}/api/state")
        assert status == 200
        assert state["active_alert"] is not None
        assert state["active_alert"]["alert_status"] == "ALERT_SENT"
        assert len(state["history"]) == 1

        # 4. Acknowledge alert and clear history
        status, _ = http_json(f"{base}/api/ack", "POST", {})
        assert status == 200
        _, state = http_json(f"{base}/api/state")
        assert state["active_alert"] is None

        status, _ = http_json(f"{base}/api/clear", "POST", {})
        assert status == 200
        _, state = http_json(f"{base}/api/state")
        assert len(state["history"]) == 0

        print("ALL SAFE-RIDE DASHBOARD SERVER TESTS PASSED!")
    finally:
        httpd.shutdown()
        httpd.server_close()
        if os.path.exists(tmp.name):
            os.remove(tmp.name)


if __name__ == "__main__":
    run_tests()
