import {
  ShieldCheck,
  ArrowRight,
  Activity,
  MapPin,
  Database,
  Cpu,
  Clock,
  ShieldAlert,
  Radio,
  CheckCircle2,
  Siren,
  Sparkles
} from 'lucide-react';

const FLOW_STEPS = [
  { num: '01', title: 'Motion Sensing', sub: '3-Axis Accel & Gyro' },
  { num: '02', title: 'Threshold Check', sub: '> 2.6g or > 150°/s' },
  { num: '03', title: 'Multi-Axis Verify', sub: '1.2s Pattern Check' },
  { num: '04', title: '10s Countdown', sub: 'Buzzer & Cancel Window' },
  { num: '05', title: 'NEO-6M GPS Lock', sub: 'Live Coordinates' },
  { num: '06', title: 'Alert & Black Box', sub: 'LittleFS + Dashboard' }
];

export default function LandingPage({ telemetry, historyCount, onNavigate }) {
  const espConnected = Boolean(telemetry?.physical_esp32_connected);
  const state = telemetry?.state || 'OFFLINE';
  const isEmergency = state === 'COUNTDOWN' || state === 'ALERT_SENT';

  return (
    <div className="min-h-screen text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-teal-700 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-slate-900">SAFE-RIDE</div>
              <div className="text-[11px] font-semibold text-teal-700">Smart Vehicle Safety System</div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold sm:inline-flex ${
                espConnected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${espConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {espConnected ? 'ESP32 Connected' : 'Waiting for ESP32'}
            </span>

            <button
              onClick={() => onNavigate('overview')}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-teal-700"
            >
              Open Dashboard
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {/* Emergency Jump Banner */}
        {isEmergency && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-rose-500 bg-rose-50 p-4 shadow-md">
            <div className="flex items-center gap-3">
              <Siren className="h-6 w-6 animate-bounce text-rose-600" />
              <div>
                <div className="text-sm font-extrabold text-rose-900">
                  Active Emergency State Detected ({state})
                </div>
                <div className="text-xs text-rose-700">
                  Open the live dashboard immediately to monitor or cancel the alert.
                </div>
              </div>
            </div>
            <button
              onClick={() => onNavigate('overview')}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
            >
              Go to Live Alert
            </button>
          </div>
        )}

        {/* Signature Midnight-Teal Hero Showcase Card */}
        <section className="relative overflow-hidden rounded-3xl bg-[#0b1324] bg-gradient-to-br from-[#0b1324] via-[#0f293a] to-[#0d4a52] p-7 text-white shadow-xl sm:p-10">
          <div className="hero-grid-bg pointer-events-none absolute inset-0" />
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-teal-400/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-cyan-400/15 blur-3xl" />

          <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-400/40 bg-teal-500/20 px-3.5 py-1 text-xs font-bold text-teal-200">
                <Sparkles className="h-3.5 w-3.5" />
                ESP32 · NEO-6M GPS · Digital Black Box
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl sm:leading-[1.12]">
                Smart Vehicle Crash Detection &amp;{' '}
                <span className="text-teal-300">
                  Emergency Response
                </span>
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-slate-200 sm:text-base">
                <strong className="text-white">SAFE-RIDE</strong> continuously monitors vehicle motion, verifies genuine accidents against potholes and hard braking, activates a 10-second buzzer &amp; LED countdown, locks live <strong className="text-white">NEO-6M GPS</strong> coordinates, and logs events in a persistent <strong className="text-white">Digital Black Box</strong>.
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  onClick={() => onNavigate('overview')}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-400 px-6 py-3.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-teal-500/25 transition hover:bg-teal-300"
                >
                  Launch Command Center
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  onClick={() => onNavigate('telemetry')}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-slate-900/60 px-5 py-3.5 text-sm font-bold text-white backdrop-blur transition hover:bg-slate-900/80"
                >
                  <Activity className="h-4 w-4 text-teal-300" />
                  Live Telemetry &amp; Map
                </button>

                <button
                  onClick={() => onNavigate('hardware')}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-slate-900/60 px-5 py-3.5 text-sm font-bold text-white backdrop-blur transition hover:bg-slate-900/80"
                >
                  <Cpu className="h-4 w-4 text-cyan-300" />
                  Hardware &amp; Wiring
                </button>
              </div>
            </div>

            {/* Frosted Live System Readiness Panel */}
            <div className="rounded-2xl border border-white/15 bg-slate-950/45 p-5 backdrop-blur-md lg:col-span-5">
              <div className="mb-4 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-200">
                  <Radio className="h-3.5 w-3.5" />
                  Live System Status
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                  <CheckCircle2 className="h-3 w-3" />
                  Backend Ready
                </span>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/35 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Cpu className="h-5 w-5 text-teal-300" />
                    <div>
                      <div className="text-xs font-bold text-white">ESP32 Controller</div>
                      <div className="text-[11px] text-slate-300">Wi-Fi Telemetry Stream</div>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      espConnected ? 'bg-emerald-400/20 text-emerald-200' : 'bg-amber-400/20 text-amber-200'
                    }`}
                  >
                    {espConnected ? 'Connected' : 'Waiting'}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/35 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <MapPin className="h-5 w-5 text-cyan-300" />
                    <div>
                      <div className="text-xs font-bold text-white">NEO-6M GPS Module</div>
                      <div className="text-[11px] text-slate-300">UART2 (GPIO 16 / 17)</div>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      telemetry?.gps_fix ? 'bg-emerald-400/20 text-emerald-200' : 'bg-white/10 text-slate-200'
                    }`}
                  >
                    {telemetry?.gps_fix ? 'Satellite Lock' : 'Standby'}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/35 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Database className="h-5 w-5 text-teal-200" />
                    <div>
                      <div className="text-xs font-bold text-white">Digital Black Box</div>
                      <div className="text-[11px] text-slate-300">LittleFS + Server History</div>
                    </div>
                  </div>
                  <span className="rounded-full bg-teal-400/20 px-2.5 py-0.5 font-mono text-[11px] font-bold text-teal-200">
                    {historyCount} Events
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3 Core Problems Solved */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="card-elevated rounded-2xl border border-slate-200/80 bg-white p-6 transition hover:-translate-y-0.5">
            <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-rose-100">
              <Clock className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Faster Emergency Response</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Automatically detects severe vehicle impacts and dispatches emergency alerts with exact GPS coordinates without waiting for bystanders.
            </p>
          </div>

          <div className="card-elevated rounded-2xl border border-slate-200/80 bg-white p-6 transition hover:-translate-y-0.5">
            <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-100">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900">False Alarm Reduction</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Multi-sensor verification filters potholes and sudden braking over a 1.2s window, followed by a 10s audible buzzer countdown with a physical CANCEL button.
            </p>
          </div>

          <div className="card-elevated rounded-2xl border border-slate-200/80 bg-white p-6 transition hover:-translate-y-0.5">
            <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
              <Database className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Offline Digital Black Box</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Stores timestamp, peak acceleration, rotation, GPS location, and alert status in ESP32 LittleFS memory when offline and syncs automatically when Wi-Fi returns.
            </p>
          </div>
        </section>

        {/* 6-Stage End-to-End Flow */}
        <section className="card-elevated rounded-2xl border border-slate-200/80 bg-white p-6">
          <div className="mb-4 text-xs font-bold uppercase tracking-wider text-slate-500">
            End-to-End System Workflow
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {FLOW_STEPS.map((step) => (
              <div
                key={step.num}
                className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 transition hover:border-teal-300 hover:bg-teal-50/40"
              >
                <div className="font-mono text-[11px] font-bold text-teal-700">STAGE {step.num}</div>
                <div className="mt-1 text-xs font-bold text-slate-900">{step.title}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">{step.sub}</div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
