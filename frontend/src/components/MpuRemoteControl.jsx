import {
  Flame,
  Zap,
  AlertOctagon,
  Siren,
  XCircle,
  RotateCcw,
  Sliders
} from 'lucide-react';

export default function MpuRemoteControl({ espConnected, actionToast, onSendCommand }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Sliders className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              1-Click Demo &amp; Remote Hardware Controls
            </h2>
            <p className="text-xs text-slate-500">
              Trigger events from here with 1 click, or press the ESP32 onboard <strong className="text-slate-800">BOOT</strong> button (<code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-blue-700">GPIO 0</code>) right on the board during your live demo.
            </p>
          </div>
        </div>
        {actionToast && (
          <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            {actionToast}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        <button
          disabled={!espConnected}
          onClick={() => onSendCommand({ command: 'impact' }, 'Crash Impact')}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Flame className="h-4 w-4 shrink-0 text-rose-600" />
          Trigger Crash
        </button>

        <button
          disabled={!espConnected}
          onClick={() => onSendCommand({ command: 'pothole' }, 'Pothole Test')}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Zap className="h-4 w-4 shrink-0 text-amber-600" />
          Test Pothole
        </button>

        <button
          disabled={!espConnected}
          onClick={() => onSendCommand({ command: 'brake' }, 'Hard Brake Test')}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <AlertOctagon className="h-4 w-4 shrink-0 text-amber-600" />
          Test Hard Brake
        </button>

        <button
          disabled={!espConnected}
          onClick={() => onSendCommand({ command: 'sos' }, 'Remote SOS')}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-600 bg-red-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Siren className="h-4 w-4 shrink-0" />
          SOS Alert
        </button>

        <button
          disabled={!espConnected}
          onClick={() => onSendCommand({ command: 'cancel' }, 'Cancel Countdown')}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <XCircle className="h-4 w-4 shrink-0 text-emerald-600" />
          Cancel Alert
        </button>

        <button
          disabled={!espConnected}
          onClick={() => onSendCommand({ command: 'reset' }, 'Reset ESP32')}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCcw className="h-4 w-4 shrink-0" />
          Reset System
        </button>
      </div>
    </div>
  );
}
