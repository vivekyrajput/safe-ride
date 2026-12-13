import {
  Activity,
  ShieldCheck,
  AlertTriangle,
  Timer,
  MapPin,
  Database,
  CheckCircle2
} from 'lucide-react';

const STAGES = [
  { key: 'MONITOR', label: '1. Motion Monitor', desc: 'MPU6050 IMU', icon: Activity },
  { key: 'THRESHOLD', label: '2. Threshold Check', desc: '> 2.6g or > 150°/s', icon: AlertTriangle },
  { key: 'VERIFY', label: '3. Sensor Verify', desc: '1.2s Multi-Axis', icon: ShieldCheck },
  { key: 'COUNTDOWN', label: '4. Countdown', desc: '10s Cancel Window', icon: Timer },
  { key: 'GPS', label: '5. GPS Location', desc: 'NEO-6M Coords', icon: MapPin },
  { key: 'BLACKBOX', label: '6. Black Box & Alert', desc: 'LittleFS + Server', icon: Database }
];

function getActiveStageIndex(state, accelG, gyroDps) {
  if (state === 'ALERT_SENT') return 5;
  if (state === 'COUNTDOWN') return 3;
  if (state === 'SUSPECTED') return 2;
  if (accelG >= 2.6 || gyroDps >= 150) return 1;
  return 0;
}

export default function PipelineStepper({ telemetry }) {
  const state = telemetry?.state || 'OFFLINE';
  const activeIdx = getActiveStageIndex(
    state,
    Number(telemetry?.accel_g || 0),
    Number(telemetry?.gyro_dps || 0)
  );
  const rejectionReason = telemetry?.last_rejection_reason;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          <span className="h-2 w-2 rounded-full bg-blue-600" />
          Multi-Stage Accident Verification Pipeline
        </div>
        {rejectionReason && (
          <div className="flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {rejectionReason}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        {STAGES.map((stage, idx) => {
          const Icon = stage.icon;
          const isCurrent = idx === activeIdx;
          const isCompleted = idx < activeIdx || (state === 'ALERT_SENT' && idx === 5);

          let cardClass = 'border-slate-200 bg-slate-50/70 text-slate-500';
          let iconClass = 'bg-slate-200/80 text-slate-500';

          if (isCurrent) {
            if (state === 'ALERT_SENT' || state === 'COUNTDOWN') {
              cardClass = 'border-rose-300 bg-rose-50 text-rose-900 shadow-sm ring-1 ring-rose-200';
              iconClass = 'bg-rose-600 text-white';
            } else if (state === 'SUSPECTED') {
              cardClass = 'border-amber-300 bg-amber-50 text-amber-900 shadow-sm ring-1 ring-amber-200';
              iconClass = 'bg-amber-500 text-white';
            } else {
              cardClass = 'border-teal-300 bg-teal-50 text-teal-950 shadow-sm ring-1 ring-teal-200';
              iconClass = 'bg-teal-600 text-white';
            }
          } else if (isCompleted) {
            cardClass = 'border-emerald-200 bg-emerald-50/70 text-emerald-900';
            iconClass = 'bg-emerald-600 text-white';
          }

          return (
            <div
              key={stage.key}
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-all ${cardClass}`}
            >
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconClass}`}>
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">{stage.label}</div>
                <div className="truncate text-[11px] opacity-75">{stage.desc}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
