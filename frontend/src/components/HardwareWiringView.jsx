import HardwareTwinCard from './HardwareTwinCard';
import { Cable, Server } from 'lucide-react';

const WIRING_ROWS = [
  { component: 'Green Status LED + Resistor', espPin: 'GPIO 26 -> 220Ω/330Ω -> LED(+) | LED(-) -> GND', role: 'Steady ON = Monitoring, Slow Blink = Offline' },
  { component: 'Red Alert LED + Resistor', espPin: 'GPIO 33 -> 220Ω/330Ω -> LED(+) | LED(-) -> GND', role: 'Fast Blink = Countdown, Steady ON = Alert Sent' },
  { component: 'Active Buzzer', espPin: '(+) -> GPIO 25 | (-) -> GND', role: 'Beeping in Countdown, Long Tone in Alert Sent' },
  { component: 'Button 1 (CANCEL)', espPin: 'Pin 1 -> GPIO 27 | Pin 2 -> GND', role: 'Aborts Countdown (Hold 2s to reset Alert)' },
  { component: 'Button 2 (SOS)', espPin: 'Pin 1 -> GPIO 14 | Pin 2 -> GND', role: 'Manual Emergency Alert in any state' },
  { component: 'Onboard BOOT Button', espPin: 'Built-in GPIO 0', role: 'Triggers Crash Impact sequence on cue' },
  { component: 'NEO-6M GPS Module', espPin: 'TX -> GPIO 16 (RX2) | RX -> GPIO 17 (TX2)', role: '9600 baud NMEA live latitude/longitude' },
  { component: 'MPU6050 IMU', espPin: 'Software IMU (or SDA GPIO 21 / SCL GPIO 22)', role: 'Dynamic 3-axis acceleration & gyroscope' }
];

const STATE_MATRIX = [
  { state: 'MONITORING', green: 'Steady ON', red: 'OFF', buzzer: 'OFF', dashboard: 'Online' },
  { state: 'SUSPECTED', green: 'OFF', red: 'Fast Blink (120ms)', buzzer: 'Short Chirp', dashboard: 'Verifying (1.2s)' },
  { state: 'COUNTDOWN', green: 'OFF', red: 'Blink (250ms)', buzzer: 'Beeping (250ms)', dashboard: '10s Cancel Window' },
  { state: 'ALERT_SENT', green: 'OFF', red: 'Steady ON', buzzer: 'Long Tone (4s)', dashboard: 'Alert + GPS Location' },
  { state: 'OFFLINE', green: 'Slow Blink (1s)', red: 'OFF', buzzer: 'OFF', dashboard: 'Stored in LittleFS' }
];

export default function HardwareWiringView({ telemetry }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <HardwareTwinCard telemetry={telemetry} />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Server className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">ESP32 Firmware Endpoint</div>
              <div className="text-xs text-slate-500">Configuration in firmware/safe_ride/config.h</div>
            </div>
          </div>
          <div className="space-y-2.5 text-xs text-slate-600">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="font-semibold text-slate-800">Backend Telemetry URL</div>
              <code className="mt-1 block font-mono text-[11px] text-blue-700">
                DASHBOARD_BASE_URL &quot;http://192.168.0.137:5050&quot;
              </code>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="font-semibold text-slate-800">Digital Black Box Storage</div>
              <div className="mt-0.5 text-slate-500">
                LittleFS <code className="font-mono text-slate-700">/blackbox.jsonl</code> · Total stored:{' '}
                <strong className="text-slate-800">{telemetry?.blackbox_total ?? 0}</strong> · Pending sync:{' '}
                <strong className="text-slate-800">{telemetry?.blackbox_pending ?? 0}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Wiring Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <Cable className="h-4 w-4 text-blue-600" />
          <h3 className="text-sm font-bold text-slate-900">ESP32 Breadboard Wiring Reference</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-4">Component</th>
                <th className="py-2 pr-4">ESP32 Connection</th>
                <th className="py-2">Function</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {WIRING_ROWS.map((r) => (
                <tr key={r.component} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-4 font-semibold text-slate-800">{r.component}</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px] text-blue-700">{r.espPin}</td>
                  <td className="py-2.5 text-slate-600">{r.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Device State Matrix */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Operational State Matrix</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-4">State</th>
                <th className="py-2 pr-4">Green LED (GPIO 26)</th>
                <th className="py-2 pr-4">Red LED (GPIO 33)</th>
                <th className="py-2 pr-4">Buzzer (GPIO 25)</th>
                <th className="py-2">Dashboard</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {STATE_MATRIX.map((s) => (
                <tr key={s.state} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-4 font-mono font-bold text-slate-800">{s.state}</td>
                  <td className="py-2.5 pr-4 text-emerald-700">{s.green}</td>
                  <td className="py-2.5 pr-4 text-rose-700">{s.red}</td>
                  <td className="py-2.5 pr-4 text-slate-700">{s.buzzer}</td>
                  <td className="py-2.5 text-slate-600">{s.dashboard}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
