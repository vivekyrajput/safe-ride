'use strict';

const express = require('express');
const cors = require('cors');
const compression = require('compression');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || process.env.SAFE_RIDE_PORT || 5050);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.join(__dirname, 'data');
const HISTORY_PATH = process.env.BLACKBOX_DATA_PATH || path.join(DATA_DIR, 'blackbox.json');
const FRONTEND_DIST = path.join(__dirname, '..', 'frontend', 'dist');
const MAX_HISTORY = 150;
const DEVICE_OFFLINE_TIMEOUT_MS = 8000;

// Match firmware/safe_ride/config.h thresholds
const ACCEL_IMPACT_THRESHOLD_G = 2.6;
const GYRO_ROTATION_THRESHOLD_DPS = 150.0;
const VERIFICATION_WINDOW_MS = 1200;
const VERIFICATION_MIN_ACCEL_HITS = 3;
const VERIFICATION_MIN_GYRO_HITS = 3;
const COUNTDOWN_DURATION_MS = 10000;

// Hardcoded MPU6050 scenarios (mirrors firmware/safe_ride/mpu_provider.cpp)
const MOCK_FRAMES = {
  NORMAL: [
    { ax: 0.02, ay: -0.01, az: 1.00, gx: 0.4, gy: -0.3, gz: 0.2 },
    { ax: -0.03, ay: 0.02, az: 1.02, gx: -0.5, gy: 0.4, gz: -0.1 },
    { ax: 0.01, ay: 0.03, az: 0.99, gx: 0.2, gy: 0.1, gz: 0.3 },
    { ax: 0.04, ay: -0.02, az: 1.01, gx: -0.3, gy: -0.2, gz: 0.4 },
    { ax: -0.01, ay: 0.01, az: 1.00, gx: 0.1, gy: 0.3, gz: -0.2 },
    { ax: 0.03, ay: 0.00, az: 0.98, gx: 0.6, gy: -0.1, gz: 0.1 }
  ],
  POTHOLE: [
    { ax: 0.05, ay: 0.02, az: 1.15, gx: 2.0, gy: 1.5, gz: 0.5 },
    { ax: 0.18, ay: -0.12, az: 3.05, gx: 14.0, gy: -9.0, gz: 5.0 },
    { ax: -0.10, ay: 0.08, az: 2.70, gx: 18.0, gy: 11.0, gz: -4.0 },
    { ax: 0.06, ay: -0.03, az: 1.25, gx: 6.0, gy: -3.0, gz: 1.5 },
    { ax: 0.02, ay: 0.01, az: 1.01, gx: 1.2, gy: 0.8, gz: 0.3 },
    { ax: 0.01, ay: -0.01, az: 1.00, gx: 0.4, gy: -0.3, gz: 0.2 }
  ],
  HARD_BRAKE: [
    { ax: -0.85, ay: 0.04, az: 0.98, gx: 3.5, gy: -6.0, gz: 1.0 },
    { ax: -1.75, ay: 0.08, az: 1.02, gx: 5.0, gy: -12.0, gz: 2.0 },
    { ax: -2.10, ay: -0.05, az: 1.04, gx: 4.0, gy: -10.0, gz: 1.5 },
    { ax: -1.45, ay: 0.03, az: 1.00, gx: 2.5, gy: -5.0, gz: 1.0 },
    { ax: -0.55, ay: 0.01, az: 0.99, gx: 1.0, gy: -2.0, gz: 0.5 },
    { ax: 0.02, ay: 0.00, az: 1.00, gx: 0.3, gy: 0.2, gz: 0.1 }
  ],
  ACCIDENT_IMPACT: [
    { ax: 0.45, ay: -0.20, az: 1.15, gx: 45.0, gy: -25.0, gz: 15.0 },
    { ax: 2.95, ay: -1.80, az: 1.65, gx: 165.0, gy: 110.0, gz: -75.0 },
    { ax: 3.85, ay: -2.40, az: 1.90, gx: 240.0, gy: 175.0, gz: -110.0 },
    { ax: 3.10, ay: -1.95, az: 1.45, gx: 210.0, gy: 140.0, gz: -95.0 },
    { ax: 2.35, ay: -1.40, az: 0.95, gx: 155.0, gy: 105.0, gz: -65.0 },
    { ax: 1.65, ay: -0.85, az: 0.70, gx: 95.0, gy: 65.0, gz: -35.0 },
    { ax: 0.85, ay: -0.45, az: 0.45, gx: 35.0, gy: 20.0, gz: -12.0 },
    { ax: 0.72, ay: -0.35, az: 0.59, gx: 4.0, gy: -2.5, gz: 1.0 },
    { ax: 0.71, ay: -0.36, az: 0.60, gx: 0.8, gy: -0.5, gz: 0.3 },
    { ax: 0.71, ay: -0.35, az: 0.60, gx: 0.4, gy: -0.2, gz: 0.1 }
  ]
};

function ensureDataDir() {
  const dir = path.dirname(HISTORY_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadHistory() {
  try {
    if (!fs.existsSync(HISTORY_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(list) {
  ensureDataDir();
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(list.slice(-MAX_HISTORY), null, 2), 'utf8');
}

function nowTimeStr() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

let history = loadHistory();
let nextEventId = history.reduce((max, item) => Math.max(max, Number(item.event_id || 0)), 0) + 1;
let pendingEsp32Command = null;
let lastPhysicalEsp32Ms = 0;

// Telemetry state driven by physical ESP32 hardware
let latestTelemetry = {
  device_id: 'SAFE-RIDE-ESP32',
  state: 'OFFLINE',
  source: 'ESP32_HARDWARE',
  uptime_ms: 0,
  timestamp: '--',
  mpu_mode: 'MPU6050',
  accel_g: 0.0,
  gyro_dps: 0.0,
  ax: 0.0,
  ay: 0.0,
  az: 0.0,
  gx: 0.0,
  gy: 0.0,
  gz: 0.0,
  peak_accel_g: 0.0,
  peak_gyro_dps: 0.0,
  countdown_ms: 0,
  latitude: 0.0,
  longitude: 0.0,
  gps_fix: false,
  gps_fallback: false,
  green_led: false,
  red_led: false,
  buzzer_on: false,
  wifi_online: false,
  blackbox_total: history.length,
  blackbox_pending: 0,
  last_rejection_reason: null
};

// Optional Virtual Twin is disabled by default so dashboard reflects real hardware only
const sim = {
  enabled: process.env.ENABLE_VIRTUAL_TWIN === 'true',
  startedAtMs: Date.now(),
  scenario: 'NORMAL',
  frameIdx: 0,
  state: 'MONITORING',
  windowStartMs: 0,
  countdownStartMs: 0,
  accelHits: 0,
  gyroHits: 0,
  peakAccelG: 0,
  peakGyroDps: 0,
  wifiSimulatedOffline: false,
  offlineQueue: [],
  routeAngle: 0
};

const sseClients = new Set();

function isPhysicalEsp32Active() {
  return Date.now() - lastPhysicalEsp32Ms <= DEVICE_OFFLINE_TIMEOUT_MS;
}

function buildStatePayload() {
  const physicalActive = isPhysicalEsp32Active();
  const telem = { ...latestTelemetry };
  telem.device_connected = physicalActive || sim.enabled;
  telem.physical_esp32_connected = physicalActive;
  telem.virtual_twin_enabled = sim.enabled && !physicalActive;

  if (!physicalActive && !sim.enabled) {
    telem.wifi_online = false;
    if (telem.state === 'MONITORING') telem.state = 'OFFLINE';
  }

  let activeAlert = null;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const item = history[i];
    if ((item.alert_status === 'ALERT_SENT' || item.alert_status === 'SOS_MANUAL') && !item.acknowledged) {
      activeAlert = item;
      break;
    }
  }

  return {
    telemetry: telem,
    active_alert: activeAlert,
    history: [...history].reverse(),
    pending_command: pendingEsp32Command
  };
}

function broadcastState() {
  if (sseClients.size === 0) return;
  const payload = `data: ${JSON.stringify(buildStatePayload())}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function appendBlackBoxRecord(rawRecord) {
  const record = {
    event_id: rawRecord.event_id || nextEventId++,
    timestamp: rawRecord.timestamp || nowTimeStr(),
    received_at: nowTimeStr(),
    latitude: Number(rawRecord.latitude ?? latestTelemetry.latitude ?? 28.6139),
    longitude: Number(rawRecord.longitude ?? latestTelemetry.longitude ?? 77.209),
    gps_fix: Boolean(rawRecord.gps_fix ?? latestTelemetry.gps_fix),
    gps_fallback: Boolean(rawRecord.gps_fallback ?? false),
    peak_accel_g: Number(rawRecord.peak_accel_g ?? 0),
    peak_gyro_dps: Number(rawRecord.peak_gyro_dps ?? 0),
    alert_status: rawRecord.alert_status || 'EVENT',
    connectivity: rawRecord.connectivity || 'ONLINE',
    mpu_mode: rawRecord.mpu_mode || 'MOCK_HARDCODED',
    synced: rawRecord.synced !== undefined ? Boolean(rawRecord.synced) : true,
    acknowledged: Boolean(rawRecord.acknowledged ?? false)
  };
  history.push(record);
  if (history.length > MAX_HISTORY) {
    history = history.slice(-MAX_HISTORY);
  }
  saveHistory(history);
  latestTelemetry.blackbox_total = history.length;
  return record;
}

function recordVirtualEvent(status, peakA, peakG) {
  const payload = {
    timestamp: nowTimeStr(),
    latitude: latestTelemetry.latitude,
    longitude: latestTelemetry.longitude,
    gps_fix: true,
    gps_fallback: false,
    peak_accel_g: Number(peakA.toFixed(2)),
    peak_gyro_dps: Number(peakG.toFixed(1)),
    alert_status: status,
    connectivity: sim.wifiSimulatedOffline ? 'OFFLINE' : 'ONLINE',
    mpu_mode: 'MOCK_HARDCODED',
    synced: !sim.wifiSimulatedOffline
  };

  if (sim.wifiSimulatedOffline) {
    sim.offlineQueue.push(payload);
    latestTelemetry.blackbox_pending = sim.offlineQueue.length;
    latestTelemetry.blackbox_total = history.length + sim.offlineQueue.length;
  } else {
    appendBlackBoxRecord(payload);
  }
}

function handleVirtualCommand(cmd) {
  const now = Date.now();
  if (cmd === 'impact') {
    sim.scenario = 'ACCIDENT_IMPACT';
    sim.frameIdx = 0;
    latestTelemetry.last_rejection_reason = null;
  } else if (cmd === 'pothole') {
    sim.scenario = 'POTHOLE';
    sim.frameIdx = 0;
    latestTelemetry.last_rejection_reason = null;
  } else if (cmd === 'brake') {
    sim.scenario = 'HARD_BRAKE';
    sim.frameIdx = 0;
    latestTelemetry.last_rejection_reason = null;
  } else if (cmd === 'sos') {
    sim.state = 'ALERT_SENT';
    sim.peakAccelG = Math.max(sim.peakAccelG, latestTelemetry.accel_g);
    sim.peakGyroDps = Math.max(sim.peakGyroDps, latestTelemetry.gyro_dps);
    recordVirtualEvent('SOS_MANUAL', sim.peakAccelG, sim.peakGyroDps);
  } else if (cmd === 'cancel') {
    if (sim.state === 'SUSPECTED' || sim.state === 'COUNTDOWN') {
      sim.state = 'MONITORING';
      sim.scenario = 'NORMAL';
      sim.frameIdx = 0;
      recordVirtualEvent('CANCELLED', sim.peakAccelG, sim.peakGyroDps);
    }
  } else if (cmd === 'reset') {
    sim.state = 'MONITORING';
    sim.scenario = 'NORMAL';
    sim.frameIdx = 0;
    sim.accelHits = 0;
    sim.gyroHits = 0;
    sim.peakAccelG = 0;
    sim.peakGyroDps = 0;
    latestTelemetry.last_rejection_reason = null;
    for (const item of history) {
      if (item.alert_status === 'ALERT_SENT' || item.alert_status === 'SOS_MANUAL') {
        item.acknowledged = true;
      }
    }
    saveHistory(history);
  }
  latestTelemetry.timestamp = nowTimeStr();
  latestTelemetry.uptime_ms = now - sim.startedAtMs;
  broadcastState();
}

// Virtual ESP32 Twin 200ms loop (yields whenever physical ESP32 is active)
setInterval(() => {
  if (!sim.enabled || isPhysicalEsp32Active()) return;

  const now = Date.now();
  const frames = MOCK_FRAMES[sim.scenario] || MOCK_FRAMES.NORMAL;
  const f = frames[sim.frameIdx];
  sim.frameIdx += 1;
  if (sim.frameIdx >= frames.length) {
    sim.scenario = 'NORMAL';
    sim.frameIdx = 0;
  }

  // Slight realistic vehicle drift along a gentle path while monitoring
  if (sim.state === 'MONITORING' && sim.scenario === 'NORMAL') {
    sim.routeAngle += 0.03;
    latestTelemetry.latitude = Number((28.6139 + Math.sin(sim.routeAngle) * 0.0012).toFixed(6));
    latestTelemetry.longitude = Number((77.2090 + Math.cos(sim.routeAngle) * 0.0012).toFixed(6));
  }

  const accelMag = Math.sqrt(f.ax * f.ax + f.ay * f.ay + f.az * f.az);
  const gyroMag = Math.sqrt(f.gx * f.gx + f.gy * f.gy + f.gz * f.gz);

  if (sim.state === 'MONITORING') {
    if (accelMag >= ACCEL_IMPACT_THRESHOLD_G || gyroMag >= GYRO_ROTATION_THRESHOLD_DPS) {
      sim.state = 'SUSPECTED';
      sim.windowStartMs = now;
      sim.accelHits = accelMag >= ACCEL_IMPACT_THRESHOLD_G ? 1 : 0;
      sim.gyroHits = gyroMag >= GYRO_ROTATION_THRESHOLD_DPS ? 1 : 0;
      sim.peakAccelG = accelMag;
      sim.peakGyroDps = gyroMag;
    }
  } else if (sim.state === 'SUSPECTED') {
    sim.peakAccelG = Math.max(sim.peakAccelG, accelMag);
    sim.peakGyroDps = Math.max(sim.peakGyroDps, gyroMag);
    if (accelMag >= ACCEL_IMPACT_THRESHOLD_G) sim.accelHits += 1;
    if (gyroMag >= GYRO_ROTATION_THRESHOLD_DPS) sim.gyroHits += 1;

    if (sim.accelHits >= VERIFICATION_MIN_ACCEL_HITS && sim.gyroHits >= VERIFICATION_MIN_GYRO_HITS) {
      sim.state = 'COUNTDOWN';
      sim.countdownStartMs = now;
    } else if (now - sim.windowStartMs >= VERIFICATION_WINDOW_MS) {
      sim.state = 'MONITORING';
      latestTelemetry.last_rejection_reason =
        `Filtered false alarm (Accel=${sim.peakAccelG.toFixed(2)}g, Gyro=${sim.peakGyroDps.toFixed(1)} dps — insufficient multi-sensor rotation)`;
      recordVirtualEvent('FALSE_ALARM_REJECTED', sim.peakAccelG, sim.peakGyroDps);
    }
  } else if (sim.state === 'COUNTDOWN') {
    sim.peakAccelG = Math.max(sim.peakAccelG, accelMag);
    sim.peakGyroDps = Math.max(sim.peakGyroDps, gyroMag);
    if (now - sim.countdownStartMs >= COUNTDOWN_DURATION_MS) {
      sim.state = 'ALERT_SENT';
      recordVirtualEvent('ALERT_SENT', sim.peakAccelG, sim.peakGyroDps);
    }
  }

  const countdownRemaining =
    sim.state === 'COUNTDOWN'
      ? Math.max(0, COUNTDOWN_DURATION_MS - (now - sim.countdownStartMs))
      : 0;

  const displayState =
    sim.state === 'MONITORING' && sim.wifiSimulatedOffline ? 'OFFLINE' : sim.state;

  Object.assign(latestTelemetry, {
    device_id: 'SAFE-RIDE-VIRTUAL-TWIN',
    state: displayState,
    source: 'VIRTUAL_TWIN',
    uptime_ms: now - sim.startedAtMs,
    timestamp: nowTimeStr(),
    mpu_mode: 'MOCK_HARDCODED',
    mock_scenario: sim.scenario,
    ax: Number(f.ax.toFixed(2)),
    ay: Number(f.ay.toFixed(2)),
    az: Number(f.az.toFixed(2)),
    gx: Number(f.gx.toFixed(1)),
    gy: Number(f.gy.toFixed(1)),
    gz: Number(f.gz.toFixed(1)),
    accel_g: Number(accelMag.toFixed(2)),
    gyro_dps: Number(gyroMag.toFixed(1)),
    peak_accel_g: Number(sim.peakAccelG.toFixed(2)),
    peak_gyro_dps: Number(sim.peakGyroDps.toFixed(1)),
    countdown_ms: countdownRemaining,
    gps_fix: true,
    gps_fallback: false,
    wifi_online: !sim.wifiSimulatedOffline,
    blackbox_total: history.length + sim.offlineQueue.length,
    blackbox_pending: sim.offlineQueue.length
  });

  broadcastState();
}, 200);

const app = express();
app.use(cors());
app.use(compression());
app.use(express.json({ limit: '128kb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'safe-ride-backend',
    physical_esp32_connected: isPhysicalEsp32Active(),
    virtual_twin_enabled: sim.enabled,
    history_count: history.length
  });
});

app.get('/api/state', (_req, res) => {
  res.json(buildStatePayload());
});

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  res.write(`data: ${JSON.stringify(buildStatePayload())}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': heartbeat\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

app.post('/api/telemetry', (req, res) => {
  lastPhysicalEsp32Ms = Date.now();
  const data = req.body || {};
  Object.assign(latestTelemetry, data, {
    source: 'PHYSICAL_ESP32',
    wifi_online: true
  });

  const cmd = pendingEsp32Command;
  pendingEsp32Command = null;

  broadcastState();
  const response = { ok: true };
  if (cmd) {
    if (typeof cmd === 'string') {
      response.command = cmd;
    } else {
      Object.assign(response, cmd);
    }
  }
  res.json(response);
});

app.post('/api/alert', (req, res) => {
  const data = req.body || {};
  const record = appendBlackBoxRecord(data);

  if (record.alert_status === 'ALERT_SENT' || record.alert_status === 'SOS_MANUAL') {
    latestTelemetry.state = 'ALERT_SENT';
    latestTelemetry.peak_accel_g = record.peak_accel_g || latestTelemetry.peak_accel_g;
    latestTelemetry.peak_gyro_dps = record.peak_gyro_dps || latestTelemetry.peak_gyro_dps;
    latestTelemetry.latitude = record.latitude;
    latestTelemetry.longitude = record.longitude;
  }

  broadcastState();
  res.json({ ok: true, stored_total: history.length, event: record });
});

app.post('/api/command', (req, res) => {
  const body = req.body || {};
  const cmd = String(body.command || '').trim().toLowerCase();
  const allowed = new Set(['impact', 'pothole', 'brake', 'normal', 'set_mpu', 'sos', 'cancel', 'reset']);
  if (!allowed.has(cmd)) {
    return res.status(400).json({ error: `Unsupported command '${cmd}'` });
  }

  let commandPayload = cmd;
  if (cmd === 'set_mpu') {
    commandPayload = {
      command: 'set_mpu',
      ax: Number.isFinite(Number(body.ax)) ? Number(body.ax) : 0,
      ay: Number.isFinite(Number(body.ay)) ? Number(body.ay) : 0,
      az: Number.isFinite(Number(body.az)) ? Number(body.az) : 1,
      gx: Number.isFinite(Number(body.gx)) ? Number(body.gx) : 0,
      gy: Number.isFinite(Number(body.gy)) ? Number(body.gy) : 0,
      gz: Number.isFinite(Number(body.gz)) ? Number(body.gz) : 0,
      hold_frames: Number.isFinite(Number(body.hold_frames))
        ? Math.max(1, Math.min(65535, Math.round(Number(body.hold_frames))))
        : 15
    };
  }

  if (isPhysicalEsp32Active()) {
    pendingEsp32Command = commandPayload;
    broadcastState();
    return res.json({ ok: true, target: 'physical_esp32', queued_command: commandPayload });
  }

  if (!sim.enabled) {
    return res.status(409).json({
      error: 'ESP32 is offline. Power on your ESP32 and connect it to Wi-Fi first.'
    });
  }
  handleVirtualCommand(cmd);
  return res.json({ ok: true, target: 'virtual_twin', executed_command: cmd });
});

app.post('/api/ack', (_req, res) => {
  for (const item of history) {
    if (item.alert_status === 'ALERT_SENT' || item.alert_status === 'SOS_MANUAL') {
      item.acknowledged = true;
    }
  }
  saveHistory(history);

  if (!isPhysicalEsp32Active() && sim.state === 'ALERT_SENT') {
    sim.state = 'MONITORING';
    sim.scenario = 'NORMAL';
    sim.frameIdx = 0;
  }
  if (latestTelemetry.state === 'ALERT_SENT') {
    latestTelemetry.state = 'MONITORING';
  }

  broadcastState();
  res.json({ ok: true });
});

app.post('/api/clear', (_req, res) => {
  history = [];
  sim.offlineQueue = [];
  saveHistory(history);
  latestTelemetry.blackbox_total = 0;
  latestTelemetry.blackbox_pending = 0;
  broadcastState();
  res.json({ ok: true });
});

app.post('/api/simulator/toggle', (req, res) => {
  const next = req.body && typeof req.body.enabled === 'boolean' ? req.body.enabled : !sim.enabled;
  sim.enabled = next;
  broadcastState();
  res.json({ ok: true, virtual_twin_enabled: sim.enabled });
});

app.post('/api/simulator/offline', (req, res) => {
  const offline = req.body && typeof req.body.offline === 'boolean'
    ? req.body.offline
    : !sim.wifiSimulatedOffline;
  sim.wifiSimulatedOffline = offline;

  let flushed = 0;
  if (!offline && sim.offlineQueue.length > 0) {
    for (const queued of sim.offlineQueue) {
      queued.synced = true;
      queued.connectivity = 'OFFLINE->SYNCED';
      appendBlackBoxRecord(queued);
      flushed += 1;
    }
    sim.offlineQueue = [];
  }

  latestTelemetry.wifi_online = !offline;
  latestTelemetry.blackbox_pending = sim.offlineQueue.length;
  latestTelemetry.blackbox_total = history.length + sim.offlineQueue.length;
  broadcastState();
  res.json({ ok: true, wifi_offline: sim.wifiSimulatedOffline, flushed_records: flushed });
});

app.get('/api/export', (req, res) => {
  const format = String(req.query.format || 'json').toLowerCase();
  if (format === 'csv') {
    const header = 'event_id,timestamp,alert_status,peak_accel_g,peak_gyro_dps,latitude,longitude,gps_fix,mpu_mode,connectivity,synced\n';
    const rows = history.map((h) => [
      h.event_id,
      `"${String(h.timestamp || '').replace(/"/g, '""')}"`,
      h.alert_status,
      h.peak_accel_g,
      h.peak_gyro_dps,
      h.latitude,
      h.longitude,
      h.gps_fix,
      h.mpu_mode,
      h.connectivity,
      h.synced
    ].join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="safe-ride-blackbox.csv"');
    return res.send(header + rows.join('\n'));
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="safe-ride-blackbox.json"');
  return res.send(JSON.stringify(history, null, 2));
});

// Serve production frontend bundle if present (for single-service cloud/Docker deploy)
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
}

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`SAFE-RIDE Backend API listening on http://${HOST}:${PORT}`);
  });
}

module.exports = { app };
