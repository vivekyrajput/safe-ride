import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MapPin, ExternalLink, Satellite } from 'lucide-react';

export default function VehicleMap({ latitude, longitude, gpsFix, state, tall = false }) {
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const ringRef = useRef(null);

  const hasCoords = Boolean(gpsFix) && (Math.abs(Number(latitude)) > 0.0001 || Math.abs(Number(longitude)) > 0.0001);
  const lat = hasCoords ? Number(latitude) : 28.6139;
  const lon = hasCoords ? Number(longitude) : 77.209;
  const isDanger = state === 'ALERT_SENT' || state === 'COUNTDOWN';

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = L.map(mapElRef.current, {
      zoomControl: true,
      attributionControl: false
    }).setView([lat, lon], hasCoords ? 16 : 5);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    }).addTo(map);

    const ring = L.circle([lat, lon], {
      radius: 90,
      color: '#2563eb',
      fillColor: '#2563eb',
      fillOpacity: 0.14,
      weight: 1.5
    }).addTo(map);

    const icon = L.divIcon({
      className: '',
      html: `<div style="position:relative;width:20px;height:20px;">
               <span class="vehicle-pulse-ring" style="position:absolute;inset:-4px;border-radius:9999px;background:rgba(37,99,235,0.4);"></span>
               <span style="position:absolute;inset:3px;border-radius:9999px;background:#2563eb;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(37,99,235,0.5);"></span>
             </div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10]
    });

    const marker = L.marker([lat, lon], { icon }).addTo(map);

    mapRef.current = map;
    markerRef.current = marker;
    ringRef.current = ring;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current || !ringRef.current) return;
    markerRef.current.setOpacity(hasCoords ? 1 : 0);
    ringRef.current.setStyle({
      opacity: hasCoords ? 1 : 0,
      fillOpacity: hasCoords ? 0.14 : 0,
      color: isDanger ? '#dc2626' : '#2563eb',
      fillColor: isDanger ? '#dc2626' : '#2563eb'
    });
    if (hasCoords) {
      markerRef.current.setLatLng([lat, lon]);
      ringRef.current.setLatLng([lat, lon]);
      mapRef.current.setView([lat, lon], 16, { animate: true });
    }
  }, [lat, lon, hasCoords, isDanger]);

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <MapPin className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">NEO-6M GPS Live Location</div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Satellite className="h-3 w-3" />
              {hasCoords ? 'Live NEO-6M Satellite Fix' : 'Searching for GPS Satellites...'}
            </div>
          </div>
        </div>

        {hasCoords && (
          <a
            href={`https://maps.google.com/?q=${lat.toFixed(6)},${lon.toFixed(6)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-blue-600 transition hover:border-blue-300 hover:bg-blue-50"
          >
            Open Google Maps
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      <div className="relative flex-1 overflow-hidden rounded-xl border border-slate-200">
        <div ref={mapElRef} className={`${tall ? 'h-96' : 'h-72 lg:h-full lg:min-h-[280px]'} w-full`} />
        {!hasCoords && (
          <div className="absolute inset-0 z-[450] flex flex-col items-center justify-center bg-white/85 px-6 text-center backdrop-blur-[2px]">
            <Satellite className="mb-2 h-8 w-8 animate-pulse text-amber-500" />
            <div className="text-sm font-bold text-slate-800">Waiting for Real NEO-6M GPS Satellite Lock</div>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Place the NEO-6M GPS ceramic antenna near a window or outdoors. Live coordinates will appear here automatically once a satellite fix is locked.
            </p>
          </div>
        )}
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 font-mono text-xs font-semibold text-slate-700 shadow-sm backdrop-blur">
          {hasCoords ? `${lat.toFixed(6)}° N, ${lon.toFixed(6)}° E` : 'NO GPS FIX YET'}
        </div>
      </div>
    </div>
  );
}
