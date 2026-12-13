'use strict';

const assert = require('assert');
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmpFile = path.join(os.tmpdir(), `safe-ride-test-${Date.now()}.json`);
process.env.BLACKBOX_DATA_PATH = tmpFile;
process.env.ENABLE_VIRTUAL_TWIN = 'false';

const { app } = require('../backend/server');

function requestJson(baseUrl, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(
      `${baseUrl}${urlPath}`,
      {
        method,
        headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: raw ? JSON.parse(raw) : null, raw });
          } catch {
            resolve({ status: res.statusCode, body: null, raw });
          }
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function run() {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check
    const health = await requestJson(base, 'GET', '/api/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.body.ok, true);

    // 2. Physical ESP32 telemetry + remote command queue
    const tel1 = await requestJson(base, 'POST', '/api/telemetry', {
      state: 'MONITORING',
      mpu_mode: 'MOCK_HARDCODED',
      accel_g: 1.01,
      gyro_dps: 0.4,
      latitude: 28.6139,
      longitude: 77.209
    });
    assert.strictEqual(tel1.status, 200);

    const cmd = await requestJson(base, 'POST', '/api/command', { command: 'impact' });
    assert.strictEqual(cmd.status, 200);
    assert.strictEqual(cmd.body.target, 'physical_esp32');
    assert.strictEqual(cmd.body.queued_command, 'impact');

    const tel2 = await requestJson(base, 'POST', '/api/telemetry', { state: 'MONITORING' });
    assert.strictEqual(tel2.body.command, 'impact');

    // 2b. Remote custom 6-axis MPU command delivery
    const customCmd = await requestJson(base, 'POST', '/api/command', {
      command: 'set_mpu',
      ax: 3.2,
      ay: -1.8,
      az: 1.4,
      gx: 195,
      gy: 140,
      gz: -85,
      hold_frames: 15
    });
    assert.strictEqual(customCmd.status, 200);
    assert.strictEqual(customCmd.body.queued_command.command, 'set_mpu');

    const tel3 = await requestJson(base, 'POST', '/api/telemetry', { state: 'MONITORING' });
    assert.strictEqual(tel3.body.command, 'set_mpu');
    assert.strictEqual(tel3.body.ax, 3.2);
    assert.strictEqual(tel3.body.gx, 195);
    assert.strictEqual(tel3.body.hold_frames, 15);

    // 3. Alert recording & active_alert lookup
    const alertRes = await requestJson(base, 'POST', '/api/alert', {
      timestamp: '15:25:00',
      latitude: 28.6139,
      longitude: 77.209,
      peak_accel_g: 4.92,
      peak_gyro_dps: 316.5,
      alert_status: 'ALERT_SENT',
      connectivity: 'ONLINE',
      mpu_mode: 'MOCK_HARDCODED'
    });
    assert.strictEqual(alertRes.status, 200);
    assert.strictEqual(alertRes.body.stored_total, 1);

    const state = await requestJson(base, 'GET', '/api/state');
    assert.strictEqual(state.status, 200);
    assert.ok(state.body.active_alert);
    assert.strictEqual(state.body.active_alert.alert_status, 'ALERT_SENT');

    // 4. CSV Export
    const csvRes = await requestJson(base, 'GET', '/api/export?format=csv');
    assert.strictEqual(csvRes.status, 200);
    assert.ok(csvRes.raw.includes('ALERT_SENT'));

    // 5. Acknowledge & Clear
    const ackRes = await requestJson(base, 'POST', '/api/ack', {});
    assert.strictEqual(ackRes.status, 200);

    const clearRes = await requestJson(base, 'POST', '/api/clear', {});
    assert.strictEqual(clearRes.status, 200);

    console.log('ALL SAFE-RIDE EXPRESS BACKEND TESTS PASSED!');
  } finally {
    server.close();
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
