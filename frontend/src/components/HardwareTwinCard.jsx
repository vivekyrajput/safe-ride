import { Cpu, Volume2, Lightbulb } from 'lucide-react';

export default function HardwareTwinCard({ telemetry }) {
  const connected = Boolean(telemetry?.physical_esp32_connected);
  const state = telemetry?.state || 'OFFLINE';
  const greenOn = Boolean(telemetry?.green_led);
  const redOn = Boolean(telemetry?.red_led);
  const buzzerOn = Boolean(telemetry?.buzzer_on);

  const pins = [
    {
      label: 'Green LED + Resistor',
      gpio: 'GPIO 26',
      status: !connected ? 'OFF' : greenOn ? 'ON (MONITOR)' : 'OFF',
      tone: greenOn ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-slate-500 bg-slate-100 border-slate-200'
    },
    {
      label: 'Red LED + Resistor',
      gpio: 'GPIO 33',
      status: !connected ? 'OFF' : redOn ? 'ON (ALERT)' : 'OFF',
      tone: redOn ? 'text-rose-700 bg-rose-50 border-rose-200' : 'text-slate-500 bg-slate-100 border-slate-200'
    },
    {
      label: 'Active Buzzer',
      gpio: 'GPIO 25',
      status: !connected ? 'SILENT' : buzzerOn ? 'ACTIVE' : 'SILENT',
      tone: buzzerOn ? 'text-rose-700 bg-rose-50 border-rose-200' : 'text-slate-500 bg-slate-100 border-slate-200'
    },
    {
      label: 'NEO-6M GPS (RX2/TX2)',
      gpio: 'GPIO 16 / 17',
      status: !connected ? 'OFFLINE' : telemetry?.gps_fix ? 'NMEA FIX' : 'SEARCHING',
      tone: telemetry?.gps_fix ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-amber-700 bg-amber-50 border-amber-200'
    },
    {
      label: 'CANCEL Button',
      gpio: 'GPIO 27',
      status: 'INPUT_PULLUP',
      tone: 'text-slate-700 bg-slate-100 border-slate-200'
    },
    {
      label: 'SOS Button',
      gpio: 'GPIO 14',
      status: 'INPUT_PULLUP',
      tone: 'text-rose-700 bg-rose-50 border-rose-200'
    }
  ];

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Cpu className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">ESP32 Hardware &amp; GPIO Status</div>
            <div className="text-xs text-slate-500">
              {connected ? `Connected · State: ${state}` : 'Waiting for ESP32 Wi-Fi Telemetry'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
            <Lightbulb className="h-3.5 w-3.5 text-slate-500" />
            <span
              title="Green LED (GPIO 26)"
              className={`h-2.5 w-2.5 rounded-full ${
                greenOn ? 'bg-emerald-500 ring-2 ring-emerald-200' : 'bg-slate-300'
              }`}
            />
            <span
              title="Red LED (GPIO 33)"
              className={`h-2.5 w-2.5 rounded-full ${
                redOn ? 'bg-rose-500 ring-2 ring-rose-200' : 'bg-slate-300'
              }`}
            />
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
            <Volume2 className={`h-3.5 w-3.5 ${buzzerOn ? 'animate-pulse text-rose-600' : 'text-slate-400'}`} />
            <span className="font-mono text-[11px] font-semibold text-slate-700">
              {buzzerOn ? 'BUZZING' : 'MUTE'}
            </span>
          </div>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
        {pins.map((p) => (
          <div
            key={p.label}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs"
          >
            <div>
              <div className="font-semibold text-slate-800">{p.label}</div>
              <div className="font-mono text-[11px] text-slate-500">{p.gpio}</div>
            </div>
            <span className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${p.tone}`}>
              {p.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
