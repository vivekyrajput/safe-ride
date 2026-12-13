import { useState } from 'react';
import { Database, Download, Trash2, Search } from 'lucide-react';

const STATUS_BADGES = {
  ALERT_SENT: 'border-rose-200 bg-rose-50 text-rose-700',
  SOS_MANUAL: 'border-red-300 bg-red-100 text-red-800',
  CANCELLED: 'border-blue-200 bg-blue-50 text-blue-700',
  FALSE_ALARM_REJECTED: 'border-emerald-200 bg-emerald-50 text-emerald-700'
};

export default function BlackBoxTable({ history, totalCount, pendingCount, apiBase, onClear }) {
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');

  const filtered = (history || []).filter((item) => {
    if (filter !== 'ALL' && item.alert_status !== filter) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        String(item.alert_status || '').toLowerCase().includes(q) ||
        String(item.timestamp || '').toLowerCase().includes(q) ||
        String(item.connectivity || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Database className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Digital Black Box Event History</h2>
            <p className="text-xs text-slate-500">
              Recorded Events: <span className="font-mono font-semibold text-slate-800">{totalCount ?? history.length}</span> ·
              Pending Offline Sync:{' '}
              <span className={`font-mono font-semibold ${pendingCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {pendingCount ?? 0}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search logs..."
              className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Events</option>
            <option value="ALERT_SENT">Accident Alerts</option>
            <option value="SOS_MANUAL">Manual SOS</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="FALSE_ALARM_REJECTED">Rejected False Alarms</option>
          </select>

          <a
            href={`${apiBase}/api/export?format=csv`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </a>
          <a
            href={`${apiBase}/api/export?format=json`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </a>
          <button
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="py-2.5 pr-3">ID</th>
              <th className="py-2.5 pr-3">Timestamp</th>
              <th className="py-2.5 pr-3">Event Status</th>
              <th className="py-2.5 pr-3">Peak Accel</th>
              <th className="py-2.5 pr-3">Peak Gyro</th>
              <th className="py-2.5 pr-3">GPS Coordinates</th>
              <th className="py-2.5 pr-3">Sensor</th>
              <th className="py-2.5">Connectivity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-400">
                  No Digital Black Box records yet. Trigger an event from the ESP32 BOOT button or Overview controls.
                </td>
              </tr>
            ) : (
              filtered.map((item, idx) => (
                <tr key={`${item.event_id}-${idx}`} className="transition hover:bg-slate-50">
                  <td className="py-2.5 pr-3 font-mono text-slate-500">#{item.event_id || idx + 1}</td>
                  <td className="py-2.5 pr-3 font-mono text-slate-700">{item.timestamp || item.received_at}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        STATUS_BADGES[item.alert_status] || 'border-slate-200 bg-slate-100 text-slate-700'
                      }`}
                    >
                      {item.alert_status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-semibold text-blue-600">
                    {Number(item.peak_accel_g || 0).toFixed(2)} g
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-semibold text-indigo-600">
                    {Number(item.peak_gyro_dps || 0).toFixed(1)} °/s
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-700">
                    {item.gps_fix
                      ? `${Number(item.latitude || 0).toFixed(5)}, ${Number(item.longitude || 0).toFixed(5)}`
                      : 'No GPS Fix'}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600">
                    {item.mpu_mode || 'MPU6050'}
                  </td>
                  <td className="py-2.5">
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        String(item.connectivity || '').includes('OFFLINE')
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                      }`}
                    >
                      {item.connectivity || 'ONLINE'}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
