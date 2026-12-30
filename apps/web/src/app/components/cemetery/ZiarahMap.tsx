'use client';

/**
 * PS-18i/j — peta makam keluarga & mode «temukan makam ini».
 *
 * - Makam dalam lingkup kekerabatan, dikelompokkan per area.
 * - Area ber-blueprint: overlay foto drone berotasi + poligon kijing —
 *   makam tampil di kijingnya yang sebenarnya.
 * - Mode temukan: posisi GPS pengguna + radius akurasi ditampilkan jujur
 *   (penting di bawah teduhan pohon), jarak & arah ke kijing tujuan.
 */

import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Circle, Polygon, useMap } from 'react-leaflet';
import RotatedImageOverlay from './RotatedImageOverlay';
import 'leaflet/dist/leaflet.css';

interface LatLng { lat: number; lng: number }

export interface ZGrave {
  burialId: string;
  personId: string;
  displayName: string;
  deathDate: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
  locationHidden: boolean;
  cemeteryName: string | null;
  plot: { id: string; label: string | null; status: string; geoPolygon: LatLng[] | null; center: LatLng | null } | null;
}

export interface ZArea {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  blueprint: {
    width: number;
    height: number;
    photoUrl: string | null;
    rmseMeters: number | null;
    rotationDeg: number | null;
    corners: { nw: LatLng; ne: LatLng; sw: LatLng } | null;
  } | null;
  graves: ZGrave[];
}

function haversineM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function bearingDeg(from: LatLng, to: LatLng): number {
  const φ1 = (from.lat * Math.PI) / 180;
  const φ2 = (to.lat * Math.PI) / 180;
  const Δλ = ((to.lng - from.lng) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const ARAH = ['utara', 'timur laut', 'timur', 'tenggara', 'selatan', 'barat daya', 'barat', 'barat laut'];
function arahLabel(deg: number): string {
  return ARAH[Math.round(deg / 45) % 8];
}

/** Terpusat ke target saat mode temukan dimulai. */
function FlyTo({ target }: { target: LatLng | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], 19, { duration: 0.8 });
  }, [target?.lat, target?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export default function ZiarahMap({
  areas,
  unassigned,
  target,
  apiBase,
  onSelectGrave,
}: {
  areas: ZArea[];
  unassigned: ZGrave[];
  target: ZGrave | null;
  apiBase: string;
  onSelectGrave: (g: ZGrave | null) => void;
}) {
  const [me, setMe] = useState<{ pos: LatLng; accuracy: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // GPS aktif hanya selama mode temukan — hemat baterai, jujur soal akurasi
  useEffect(() => {
    if (!target) { setMe(null); setGpsError(null); return; }
    if (!navigator.geolocation) { setGpsError('Perangkat tidak mendukung GPS'); return; }
    const watch = navigator.geolocation.watchPosition(
      (p) => setMe({ pos: { lat: p.coords.latitude, lng: p.coords.longitude }, accuracy: p.coords.accuracy }),
      (e) => setGpsError(e.code === 1 ? 'Izin lokasi ditolak — aktifkan untuk penunjuk arah' : 'GPS tidak tersedia'),
      { enableHighAccuracy: true, maximumAge: 3000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [target?.burialId]); // eslint-disable-line react-hooks/exhaustive-deps

  const targetPos = target?.latitude != null && target.longitude != null ? { lat: target.latitude, lng: target.longitude } : null;
  const dist = me && targetPos ? haversineM(me.pos, targetPos) : null;
  const bearing = me && targetPos ? bearingDeg(me.pos, targetPos) : null;

  const allGraves = useMemo(() => [...unassigned, ...areas.flatMap((a) => a.graves)], [areas, unassigned]);
  const first = allGraves.find((g) => g.latitude != null);
  const center: [number, number] = first ? [first.latitude!, first.longitude!] : [-7.797, 110.365];

  return (
    <div className="relative">
      <MapContainer center={center} zoom={15} className="h-[62vh] rounded-2xl z-0" zoomControl={true}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={22}
        />
        <FlyTo target={targetPos} />

        {/* overlay blueprint per area */}
        {areas.map((a) =>
          a.blueprint?.corners && a.blueprint.photoUrl ? (
            <RotatedImageOverlay
              key={a.id}
              url={`${apiBase.replace(/\/api$/, '')}${a.blueprint.photoUrl}`}
              width={a.blueprint.width}
              height={a.blueprint.height}
              corners={a.blueprint.corners}
              opacity={target ? 0.85 : 0.55}
            />
          ) : null,
        )}

        {/* poligon kijing */}
        {areas.flatMap((a) =>
          a.graves.filter((g) => g.plot?.geoPolygon).map((g) => {
            const isTarget = target?.burialId === g.burialId;
            return (
              <Polygon
                key={g.burialId}
                positions={g.plot!.geoPolygon!.map((p) => [p.lat, p.lng] as [number, number])}
                pathOptions={{
                  color: isTarget ? '#f43f5e' : '#10b981',
                  weight: isTarget ? 4 : 2,
                  fillOpacity: isTarget ? 0.5 : 0.2,
                }}
                eventHandlers={{ click: () => onSelectGrave(g) }}
              />
            );
          }),
        )}

        {/* pin makam non-plot */}
        {allGraves.filter((g) => g.latitude != null && !g.plot?.geoPolygon).map((g) => {
          const isTarget = target?.burialId === g.burialId;
          return (
            <CircleMarker
              key={g.burialId}
              center={[g.latitude!, g.longitude!]}
              radius={isTarget ? 12 : 8}
              pathOptions={{ color: isTarget ? '#f43f5e' : '#38bdf8', fillColor: isTarget ? '#f43f5e' : '#38bdf8', fillOpacity: 0.5, weight: 2 }}
              eventHandlers={{ click: () => onSelectGrave(g) }}
            />
          );
        })}

        {/* posisi pengguna + radius akurasi JUJUR */}
        {me && (
          <>
            <Circle
              center={[me.pos.lat, me.pos.lng]}
              radius={me.accuracy}
              pathOptions={{ color: '#f59e0b', weight: 1.5, dashArray: '6 6', fillOpacity: 0.08 }}
            />
            <CircleMarker
              center={[me.pos.lat, me.pos.lng]}
              radius={7}
              pathOptions={{ color: '#fff', fillColor: '#3b82f6', fillOpacity: 1, weight: 2.5 }}
            />
          </>
        )}
      </MapContainer>

      {/* spanduk mode temukan */}
      {target && (
        <div className="absolute top-3 inset-x-3 z-[1000] flex justify-center pointer-events-none">
          <div className="pointer-events-auto bg-black/85 backdrop-blur border border-white/15 rounded-2xl px-5 py-3 text-center space-y-1 max-w-md">
            <p className="text-sm font-semibold text-white">
              {target.displayName}
              {target.plot?.label ? <span className="text-emerald-300"> · {target.plot.label}</span> : ''}
            </p>
            {dist != null && bearing != null ? (
              <p className="text-xs text-white/90">
                ±{dist < 100 ? `${Math.round(dist)} m` : `${(dist / 1000).toFixed(2)} km`} ke arah <b>{arahLabel(bearing)}</b>
                {me && me.accuracy > 15 && (
                  <span className="block text-amber-300 mt-0.5">
                    akurasi GPS ±{Math.round(me.accuracy)} m — lingkaran kuning adalah sejauh mana posisi Anda sebenarnya bisa berada
                  </span>
                )}
              </p>
            ) : (
              <p className="text-xs text-white/70">{gpsError ?? 'Menunggu GPS…'}</p>
            )}
            <button onClick={() => onSelectGrave(null)} className="text-[11px] text-white/60 underline">tutup mode temukan</button>
          </div>
        </div>
      )}
    </div>
  );
}
