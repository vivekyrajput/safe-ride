import { Gauge, Compass } from 'lucide-react';

function buildPolyline(samples, key, maxVal, width, height) {
  if (!samples || samples.length === 0) return '';
  const padY = 10;
  const usableH = height - padY * 2;
  return samples
    .map((s, idx) => {
      const x = samples.length === 1 ? width : (idx / (samples.length - 1)) * width;
      const clamped = Math.min(Math.max(Number(s[key] || 0), 0), maxVal);
      const y = height - padY - (clamped / maxVal) * usableH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function buildArea(polyline, width, height) {
  if (!polyline) return '';
  return `0,${height} ${polyline} ${width},${height}`;
}

export default function TelemetryCharts({ historySamples, telemetry, expanded = false }) {
  const width = 460;
  const height = expanded ? 185 : 140;
  const maxAccel = 5.5;
  const maxGyro = 360;

  const accelThresholdY = height - 10 - (2.6 / maxAccel) * (height - 20);
  const gyroThresholdY = height - 10 - (150 / maxGyro) * (height - 20);

  const accelPoly = buildPolyline(historySamples, 'accel_g', maxAccel, width, height);
  const gyroPoly = buildPolyline(historySamples, 'gyro_dps', maxGyro, width, height);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Accelerometer Chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Gauge className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">3-Axis Accelerometer</div>
              <div className="font-mono text-xs text-slate-500">
                X: {Number(telemetry?.ax || 0).toFixed(2)}g · Y: {Number(telemetry?.ay || 0).toFixed(2)}g · Z:{' '}
                {Number(telemetry?.az || 0).toFixed(2)}g
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono text-xl font-bold text-teal-700">
              {Number(telemetry?.accel_g || 0).toFixed(2)} <span className="text-xs font-normal text-slate-500">g</span>
            </div>
            <div className="text-[11px] text-slate-500">
              Peak: <span className="font-mono font-semibold text-slate-800">{Number(telemetry?.peak_accel_g || 0).toFixed(2)}g</span>
            </div>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
          <svg viewBox={`0 0 ${width} ${height}`} className={`${expanded ? 'h-48' : 'h-36'} w-full`}>
            <defs>
              <linearGradient id="accelFillLight" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0d9488" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#0d9488" stopOpacity="0.0" />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75].map((r) => (
              <line
                key={r}
                x1="0"
                y1={height * r}
                x2={width}
                y2={height * r}
                stroke="#cbd5e1"
                strokeDasharray="3 3"
              />
            ))}
            <line
              x1="0"
              y1={accelThresholdY}
              x2={width}
              y2={accelThresholdY}
              stroke="#dc2626"
              strokeWidth="1.3"
              strokeDasharray="5 4"
            />
            <text x="6" y={accelThresholdY - 5} fill="#dc2626" fontSize="10" fontWeight="600" fontFamily="monospace">
              Impact Threshold (2.6g)
            </text>
            {accelPoly && <polygon points={buildArea(accelPoly, width, height)} fill="url(#accelFillLight)" />}
            {accelPoly && (
              <polyline
                fill="none"
                stroke="#0d9488"
                strokeWidth="2.4"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={accelPoly}
              />
            )}
          </svg>
        </div>
      </div>

      {/* Gyroscope Chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700">
              <Compass className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">3-Axis Gyroscope</div>
              <div className="font-mono text-xs text-slate-500">
                X: {Number(telemetry?.gx || 0).toFixed(1)}° · Y: {Number(telemetry?.gy || 0).toFixed(1)}° · Z:{' '}
                {Number(telemetry?.gz || 0).toFixed(1)}°/s
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono text-xl font-bold text-cyan-700">
              {Number(telemetry?.gyro_dps || 0).toFixed(1)}{' '}
              <span className="text-xs font-normal text-slate-500">°/s</span>
            </div>
            <div className="text-[11px] text-slate-500">
              Peak: <span className="font-mono font-semibold text-slate-800">{Number(telemetry?.peak_gyro_dps || 0).toFixed(1)}°/s</span>
            </div>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
          <svg viewBox={`0 0 ${width} ${height}`} className={`${expanded ? 'h-48' : 'h-36'} w-full`}>
            <defs>
              <linearGradient id="gyroFillLight" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0891b2" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#0891b2" stopOpacity="0.0" />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75].map((r) => (
              <line
                key={r}
                x1="0"
                y1={height * r}
                x2={width}
                y2={height * r}
                stroke="#cbd5e1"
                strokeDasharray="3 3"
              />
            ))}
            <line
              x1="0"
              y1={gyroThresholdY}
              x2={width}
              y2={gyroThresholdY}
              stroke="#d97706"
              strokeWidth="1.3"
              strokeDasharray="5 4"
            />
            <text x="6" y={gyroThresholdY - 5} fill="#b45309" fontSize="10" fontWeight="600" fontFamily="monospace">
              Rotation Threshold (150 °/s)
            </text>
            {gyroPoly && <polygon points={buildArea(gyroPoly, width, height)} fill="url(#gyroFillLight)" />}
            {gyroPoly && (
              <polyline
                fill="none"
                stroke="#0891b2"
                strokeWidth="2.4"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={gyroPoly}
              />
            )}
          </svg>
        </div>
      </div>
    </div>
  );
}
