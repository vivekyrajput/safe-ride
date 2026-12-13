import { useEffect, useRef, useState } from 'react';
import {
  Home,
  LayoutDashboard,
  Activity,
  Database,
  Cpu,
  ShieldAlert,
  ShieldCheck,
  Radio,
  Wifi,
  WifiOff,
  Volume2,
  VolumeX,
  XCircle,
  Siren,
  Car
} from 'lucide-react';
import PipelineStepper from './components/PipelineStepper';
import TelemetryCharts from './components/TelemetryCharts';
import VehicleMap from './components/VehicleMap';
import HardwareTwinCard from './components/HardwareTwinCard';
import BlackBoxTable from './components/BlackBoxTable';
import MpuRemoteControl from './components/MpuRemoteControl';
import HardwareWiringView from './components/HardwareWiringView';
import LandingPage from './components/LandingPage';
import { playBeep, playEmergencyTone } from './utils/sound';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const MAX_WAVEFORM_POINTS = 55;

const NAV_ITEMS = [
  { id: 'home', label: 'Opening Page', icon: Home },
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'telemetry', label: 'Telemetry & Map', icon: Activity },
  { id: 'blackbox', label: 'Digital Black Box', icon: Database },
  { id: 'hardware', label: 'Hardware & Wiring', icon: Cpu }
];

function StateBadge({ state }) {
  const styles = {
    MONITORING: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    SUSPECTED: 'border-amber-300 bg-amber-50 text-amber-800 animate-pulse',
    COUNTDOWN: 'border-rose-300 bg-rose-50 text-rose-700 animate-pulse',
    ALERT_SENT: 'border-red-600 bg-red-600 text-white shadow-sm',
    OFFLINE: 'border-slate-200 bg-slate-100 text-slate-600'
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold tracking-wide ${
        styles[state] || styles.OFFLINE
      }`}
    >
      <span className="h-2 w-2 rounded-full bg-current" />
      {state || 'OFFLINE'}
    </span>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [payload, setPayload] = useState(null);
  const [samples, setSamples] = useState([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [streamConnected, setStreamConnected] = useState(false);
  const [actionToast, setActionToast] = useState('');

  const prevStateRef = useRef('OFFLINE');
  const lastBeepRef = useRef(0);

  const telemetry = payload?.telemetry || {};
  const activeAlert = payload?.active_alert || null;
  const history = payload?.history || [];
  const state = telemetry.state || 'OFFLINE';
  const espConnected = Boolean(telemetry.physical_esp32_connected);

  useEffect(() => {
    let es = null;
    let pollTimer = null;

    const handleIncoming = (data) => {
      setPayload(data);
      const t = data?.telemetry;
      if (t && t.physical_esp32_connected) {
        setSamples((prev) => [
          ...prev.slice(-(MAX_WAVEFORM_POINTS - 1)),
          { accel_g: Number(t.accel_g || 0), gyro_dps: Number(t.gyro_dps || 0) }
        ]);
      }
    };

    const fetchOnce = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/state`);
        if (res.ok) {
          handleIncoming(await res.json());
        }
      } catch {
        // Ignore transient network errors
      }
    };

    fetchOnce();

    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`${API_BASE}/api/stream`);
      es.onopen = () => setStreamConnected(true);
      es.onmessage = (ev) => {
        try {
          handleIncoming(JSON.parse(ev.data));
        } catch {
          // ignore
        }
      };
      es.onerror = () => {
        setStreamConnected(false);
      };
    }

    pollTimer = setInterval(() => {
      if (!es || es.readyState !== EventSource.OPEN) {
        fetchOnce();
      }
    }, 3000);

    return () => {
      if (es) es.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, []);

  useEffect(() => {
    const prev = prevStateRef.current;
    prevStateRef.current = state;

    if (!soundEnabled) return;

    if (state === 'ALERT_SENT' && prev !== 'ALERT_SENT') {
      playEmergencyTone();
    } else if (state === 'COUNTDOWN') {
      const now = Date.now();
      if (now - lastBeepRef.current >= 900) {
        lastBeepRef.current = now;
        playBeep(920, 140, 0.08, 'square');
      }
    }
  }, [state, telemetry.countdown_ms, soundEnabled]);

  const showToast = (msg) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(''), 3500);
  };

  const postAction = async (path, body = {}, msg = '') => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Action failed');
        return null;
      }
      if (msg) showToast(msg);
      return data;
    } catch {
      showToast('Failed to reach backend server');
      return null;
    }
  };

  const sendCommand = (commandOrPayload, label) => {
    const body = typeof commandOrPayload === 'string' ? { command: commandOrPayload } : commandOrPayload;
    postAction('/api/command', body, `Sent '${label}' to ESP32`);
  };

  const countdownSec = Math.max(0, Number(telemetry.countdown_ms || 0) / 1000);
  const countdownPct = Math.min(100, Math.max(0, (countdownSec / 10) * 100));

  const alertCount = history.filter(
    (h) => h.alert_status === 'ALERT_SENT' || h.alert_status === 'SOS_MANUAL'
  ).length;

  if (activeTab === 'home') {
    return (
      <LandingPage
        telemetry={telemetry}
        historyCount={history.length}
        onNavigate={setActiveTab}
      />
    );
  }

  return (
    <div className="min-h-screen text-slate-900 lg:flex">
      {/* Midnight Navy Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between bg-[#0b1324] p-5 text-slate-200 lg:flex">
        <div>
          <button
            onClick={() => setActiveTab('home')}
            className="flex w-full items-center gap-3 pb-7 text-left transition hover:opacity-85"
          >
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-md ${
                state === 'ALERT_SENT' || state === 'COUNTDOWN'
                  ? 'bg-rose-600 shadow-rose-600/30'
                  : 'bg-gradient-to-br from-teal-400 to-cyan-500 text-slate-950 shadow-teal-500/20'
              }`}
            >
              {state === 'ALERT_SENT' ? <ShieldAlert className="h-5 w-5" /> : <Car className="h-5 w-5" />}
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-white">SAFE-RIDE</div>
              <div className="text-[11px] font-semibold text-teal-300">Smart Vehicle Safety</div>
            </div>
          </button>

          <div className="mb-2 px-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Command Menu
          </div>
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-teal-400/15 text-teal-300 ring-1 ring-teal-400/30'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {item.id === 'blackbox' && history.length > 0 && (
                    <span className="rounded-full bg-teal-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-teal-200">
                      {history.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Hardware Summary */}
        <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 text-xs">
          <div className="mb-2 flex items-center justify-between font-bold text-white">
            <span>ESP32 Unit</span>
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                espConnected ? 'bg-emerald-400 ring-2 ring-emerald-400/30' : 'bg-amber-400'
              }`}
            />
          </div>
          <div className="space-y-1.5 text-[11px] text-slate-300">
            <div className="flex justify-between">
              <span>Status</span>
              <span className="font-semibold text-white">{espConnected ? 'Connected' : 'Waiting'}</span>
            </div>
            <div className="flex justify-between">
              <span>Alerts Logged</span>
              <span className="font-mono font-semibold text-teal-300">{alertCount}</span>
            </div>
            <div className="flex justify-between">
              <span>GPS Fix</span>
              <span className="font-semibold text-white">{telemetry.gps_fix ? 'Locked' : 'Searching'}</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Status Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 px-4 py-3.5 backdrop-blur-md sm:px-6">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setActiveTab('home')}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-teal-300 lg:hidden"
              >
                <ShieldCheck className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-base font-extrabold text-slate-900 sm:text-lg">
                  {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
                </h1>
                <p className="hidden text-xs text-slate-500 sm:block">
                  AI-Assisted Smart Accident Detection, Verification &amp; Emergency Response System
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StateBadge state={state} />

              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                  espConnected
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                {espConnected ? 'ESP32 Online' : 'Waiting for ESP32'}
              </span>

              <span
                className={`hidden items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold sm:inline-flex ${
                  telemetry.wifi_online
                    ? 'border-teal-200 bg-teal-50 text-teal-700'
                    : 'border-slate-200 bg-slate-100 text-slate-500'
                }`}
              >
                {telemetry.wifi_online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                {telemetry.wifi_online ? 'Wi-Fi Active' : 'Offline'}
              </span>

              <span
                className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold md:inline-flex ${
                  streamConnected
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-slate-100 text-slate-500'
                }`}
              >
                <Radio className="h-3 w-3" />
                {streamConnected ? 'SSE Live' : 'Polling'}
              </span>

              <button
                onClick={() => setSoundEnabled((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-teal-600" /> : <VolumeX className="h-3.5 w-3.5 text-slate-400" />}
                {soundEnabled ? 'Sound On' : 'Muted'}
              </button>
            </div>
          </div>

          {/* Mobile Navigation Bar */}
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-0.5 lg:hidden">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    isActive
                      ? 'bg-slate-900 text-teal-300'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </header>

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-4 p-4 sm:p-6">
          {/* Waiting Notice when ESP32 isn't connected */}
          {!espConnected && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5">
              <div className="flex items-center gap-3">
                <Cpu className="h-5 w-5 shrink-0 text-amber-600" />
                <div className="text-xs text-amber-900">
                  <strong>Waiting for ESP32 Hardware:</strong> Power on your ESP32 with{' '}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-amber-800 ring-1 ring-amber-200">
                    DASHBOARD_BASE_URL
                  </code>{' '}
                  set to your PC&apos;s LAN IP on port{' '}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-amber-800 ring-1 ring-amber-200">
                    5050
                  </code>
                  . Press the ESP32 <strong>BOOT</strong> button (<code className="font-mono">GPIO 0</code>) or use 1-click buttons below once online.
                </div>
              </div>
            </div>
          )}

          {/* Active Countdown Banner */}
          {state === 'COUNTDOWN' && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-rose-500 bg-rose-50 p-5 shadow-md">
              <div className="flex items-center gap-4">
                <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-rose-200">
                  <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 80 80">
                    <circle
                      cx="40"
                      cy="40"
                      r="35"
                      fill="none"
                      stroke="#e11d48"
                      strokeWidth="5"
                      strokeDasharray={220}
                      strokeDashoffset={220 - (220 * countdownPct) / 100}
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="font-mono text-xl font-extrabold text-rose-700">{countdownSec.toFixed(1)}s</span>
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-rose-600">
                    Accident Verified — Emergency Dispatch Countdown
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900 sm:text-xl">
                    Press Physical CANCEL Button (GPIO 27) or Cancel Below
                  </h2>
                  <p className="text-xs text-slate-600">
                    Peak Impact: <strong>{Number(telemetry.peak_accel_g || 0).toFixed(2)}g</strong> · Peak Rotation:{' '}
                    <strong>{Number(telemetry.peak_gyro_dps || 0).toFixed(1)}°/s</strong>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  onClick={() => sendCommand('cancel', 'Cancel Countdown')}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  <XCircle className="h-5 w-5" />
                  CANCEL ALERT
                </button>
                <button
                  onClick={() => sendCommand('sos', 'Immediate SOS')}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-rose-700"
                >
                  <Siren className="h-4 w-4" />
                  SEND SOS NOW
                </button>
              </div>
            </div>
          )}

          {/* Active Emergency Alert Banner */}
          {(state === 'ALERT_SENT' || activeAlert) && state !== 'COUNTDOWN' && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-red-600 bg-red-50 p-5 shadow-md">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-600 text-white">
                  <Siren className="h-7 w-7 animate-bounce" />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-red-700">
                    Emergency Notification Dispatched
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    {activeAlert?.alert_status || 'ALERT_SENT'} — Event Logged &amp; Alert Active
                  </h2>
                  <p className="font-mono text-xs text-slate-700">
                    Location:{' '}
                    {activeAlert?.gps_fix || telemetry.gps_fix
                      ? `${Number(activeAlert?.latitude ?? telemetry.latitude).toFixed(6)}, ${Number(activeAlert?.longitude ?? telemetry.longitude).toFixed(6)}`
                      : 'No GPS Fix (Indoors)'}{' '}
                    · Peak: {Number(activeAlert?.peak_accel_g ?? telemetry.peak_accel_g ?? 0).toFixed(2)}g /{' '}
                    {Number(activeAlert?.peak_gyro_dps ?? telemetry.peak_gyro_dps ?? 0).toFixed(1)}°/s
                  </p>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => postAction('/api/ack', {}, 'Emergency alert acknowledged')}
                  className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  Acknowledge Alert
                </button>
                {espConnected && (
                  <button
                    onClick={() => sendCommand('reset', 'Reset ESP32')}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    Reset ESP32
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              {/* 4 KPI Summary Cards */}
              <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                <div className="card-elevated rounded-2xl border border-slate-200/80 border-t-4 border-t-slate-900 bg-white p-4">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">System State</div>
                  <div className="mt-1.5 text-xl font-extrabold text-slate-900">{state}</div>
                  <div className="mt-1 text-xs text-slate-500">
                    {countdownSec > 0 ? `Alert in ${countdownSec.toFixed(1)}s` : `Updated: ${telemetry.timestamp || '--'}`}
                  </div>
                </div>

                <div className="card-elevated rounded-2xl border border-slate-200/80 border-t-4 border-t-teal-600 bg-white p-4">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Acceleration</div>
                  <div className="mt-1.5 font-mono text-xl font-extrabold text-teal-700">
                    {Number(telemetry.accel_g || 0).toFixed(2)} g
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Peak: <span className="font-mono font-semibold text-slate-800">{Number(telemetry.peak_accel_g || 0).toFixed(2)} g</span>
                  </div>
                </div>

                <div className="card-elevated rounded-2xl border border-slate-200/80 border-t-4 border-t-cyan-600 bg-white p-4">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Gyroscope</div>
                  <div className="mt-1.5 font-mono text-xl font-extrabold text-cyan-700">
                    {Number(telemetry.gyro_dps || 0).toFixed(1)} °/s
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Peak: <span className="font-mono font-semibold text-slate-800">{Number(telemetry.peak_gyro_dps || 0).toFixed(1)} °/s</span>
                  </div>
                </div>

                <div className="card-elevated rounded-2xl border border-slate-200/80 border-t-4 border-t-emerald-600 bg-white p-4">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">NEO-6M GPS</div>
                  <div className="mt-1.5 truncate font-mono text-sm font-bold text-emerald-700">
                    {telemetry.gps_fix
                      ? `${Number(telemetry.latitude || 0).toFixed(5)}, ${Number(telemetry.longitude || 0).toFixed(5)}`
                      : 'Searching Satellites...'}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {telemetry.gps_fix ? 'Live Satellite Fix' : 'Waiting for outdoor/window fix'}
                  </div>
                </div>
              </div>

              <PipelineStepper telemetry={telemetry} />

              <MpuRemoteControl
                espConnected={espConnected}
                actionToast={actionToast}
                onSendCommand={sendCommand}
              />

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <VehicleMap
                    latitude={telemetry.latitude}
                    longitude={telemetry.longitude}
                    gpsFix={telemetry.gps_fix}
                    state={state}
                  />
                </div>
                <div className="lg:col-span-5">
                  <HardwareTwinCard telemetry={telemetry} />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LIVE TELEMETRY & MAP */}
          {activeTab === 'telemetry' && (
            <div className="space-y-4">
              <TelemetryCharts historySamples={samples} telemetry={telemetry} expanded />
              <VehicleMap
                latitude={telemetry.latitude}
                longitude={telemetry.longitude}
                gpsFix={telemetry.gps_fix}
                state={state}
                tall
              />
            </div>
          )}

          {/* TAB 3: DIGITAL BLACK BOX */}
          {activeTab === 'blackbox' && (
            <BlackBoxTable
              history={history}
              totalCount={telemetry.blackbox_total}
              pendingCount={telemetry.blackbox_pending}
              apiBase={API_BASE}
              onClear={() => postAction('/api/clear', {}, 'Cleared Black Box history')}
            />
          )}

          {/* TAB 4: HARDWARE & WIRING */}
          {activeTab === 'hardware' && <HardwareWiringView telemetry={telemetry} />}
        </main>
      </div>
    </div>
  );
}
