'use client';

/**
 * PS-18d/e — editor titik kontrol geo-referensi blueprint.
 *
 * Alur: peninjau/pengusul mengklik titik yang dapat dikenali di foto blueprint
 * (sudut pagar, pohon besar, mushola), lalu mengklik titik yang SAMA di peta.
 * Pasangan demi pasangan terkumpul; minimal 2, idealnya 3+ agar residu
 * terukur. Setelah disimpan, server menghitung transformasi dan residu
 * ditampilkan apa adanya — bukan survei geodesi.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import RotatedImageOverlay from './RotatedImageOverlay';

export interface ControlPoint {
  px?: number;
  py?: number;
  lat?: number;
  lng?: number;
}

interface GeorefStored {
  points: { px: number; py: number; lat: number; lng: number }[];
  metersPerPixel: number;
  rotationDeg: number;
  residualsM: number[];
  rmseM: number;
}

interface Blueprint {
  width: number;
  height: number;
  photoUrl: string | null;
  corners: { nw: { lat: number; lng: number }; ne: { lat: number; lng: number }; sw: { lat: number; lng: number } };
}

const pinIcon = (color: string, label: string) =>
  L.divIcon({
    className: '',
    html: `<div style="width:20px;height:20px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:700">${label}</div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });

function MapClick({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
}

interface Props {
  areaId: string;
  blueprint: Blueprint;
  georef: GeorefStored | null;
  /** simpan titik kontrol ke server; mengembalikan georef baru + sudut overlay */
  onSave: (points: { px: number; py: number; lat: number; lng: number }[]) => Promise<{ georef: GeorefStored; blueprint: Blueprint } | null>;
  apiBase: string;
}

export default function ControlPointEditor({ blueprint, georef, onSave, apiBase }: Props) {
  const [points, setPoints] = useState<ControlPoint[]>(georef?.points?.map((p) => ({ ...p })) ?? []);
  const [pendingPixel, setPendingPixel] = useState<{ px: number; py: number } | null>(null);
  const [opacity, setOpacity] = useState(0.65);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<GeorefStored | null>(georef);
  const [overlay, setOverlay] = useState<Blueprint | null>(georef ? blueprint : null);
  const [error, setError] = useState('');
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Klik di foto → catat piksel mentah (bukan persen — resolusi asli dipakai server)
  const onPhotoClick = useCallback(
    (e: React.MouseEvent<HTMLImageElement>) => {
      const img = imgRef.current;
      if (!img) return;
      const rect = img.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * blueprint.width;
      const py = ((e.clientY - rect.top) / rect.height) * blueprint.height;
      setPendingPixel({ px: Math.round(px), py: Math.round(py) });
    },
    [blueprint.width, blueprint.height],
  );

  // Klik di peta → lengkapi pasangan titik
  const onMapPick = useCallback(
    (lat: number, lng: number) => {
      if (!pendingPixel) return;
      setPoints((pts) => [...pts, { ...pendingPixel, lat, lng }]);
      setPendingPixel(null);
    },
    [pendingPixel],
  );

  const removePoint = (i: number) => setPoints((pts) => pts.filter((_, j) => j !== i));

  const complete = points.filter((p): p is { px: number; py: number; lat: number; lng: number } => p.px != null && p.lat != null);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const r = await onSave(complete);
      if (r) {
        setResult(r.georef);
        setOverlay(r.blueprint);
      } else {
        setError('Penyimpanan gagal — periksa titik kontrol Anda');
      }
    } finally {
      setSaving(false);
    }
  };

  const center: [number, number] =
    complete.length > 0
      ? [complete.reduce((s, p) => s + p.lat, 0) / complete.length, complete.reduce((s, p) => s + p.lng, 0) / complete.length]
      : [-2.5, 118];

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200/90 leading-relaxed">
        <b>Kejujuran akurasi:</b> ini bukan survei geodesi. Ketepatan posisi kijing bergantung sepenuhnya
        pada kualitas titik kontrol — pilih penanda yang tajam dan tidak bergerak (sudut pagar, mushola,
        pohon besar), sebar merata ke penjuru pemakaman. Dengan hanya 2 titik, kesalahan <i>tidak dapat
        diukur</i>; gunakan 3 titik atau lebih agar residu tampil.
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        {/* FOTO */}
        <div>
          <p className="text-xs font-medium text-white/70 mb-1.5">
            1. Klik penanda di foto{pendingPixel ? ' — terpilih, kini klik titik yang sama di peta' : ''}
          </p>
          <div className="relative overflow-hidden rounded-lg border border-white/15 select-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={`${apiBase.replace(/\/api$/, '')}${blueprint.photoUrl}`}
              alt="Blueprint aerial"
              onClick={onPhotoClick}
              className="w-full cursor-crosshair"
              draggable={false}
            />
            {points.map((p, i) =>
              p.px != null ? (
                <div
                  key={i}
                  className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full bg-emerald-500 border-2 border-white text-[9px] font-bold text-white flex items-center justify-center pointer-events-none"
                  style={{ left: `${(p.px! / blueprint.width) * 100}%`, top: `${(p.py! / blueprint.height) * 100}%` }}
                >
                  {i + 1}
                </div>
              ) : null,
            )}
            {pendingPixel && (
              <div
                className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full bg-amber-400 border-2 border-white animate-pulse pointer-events-none"
                style={{ left: `${(pendingPixel.px / blueprint.width) * 100}%`, top: `${(pendingPixel.py / blueprint.height) * 100}%` }}
              />
            )}
          </div>
        </div>

        {/* PETA */}
        <div>
          <p className="text-xs font-medium text-white/70 mb-1.5">
            2. Klik titik yang sama di peta{pendingPixel ? ' (menunggu…)' : ' (klik foto dulu)'}
          </p>
          <div className="overflow-hidden rounded-lg border border-white/15" style={{ height: 320 }}>
            <MapContainer center={center} zoom={complete.length ? 17 : 5} style={{ height: '100%', width: '100%' }} attributionControl={false}>
              <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap" />
              <MapClick onPick={onMapPick} />
              {complete.map((p, i) => (
                <Marker key={i} position={[p.lat, p.lng]} icon={pinIcon('#10b981', String(i + 1))} />
              ))}
              {overlay && (
                <RotatedImageOverlay
                  url={`${apiBase.replace(/\/api$/, '')}${overlay.photoUrl}`}
                  width={overlay.width}
                  height={overlay.height}
                  corners={overlay.corners}
                  opacity={opacity}
                />
              )}
            </MapContainer>
          </div>
        </div>
      </div>

      {/* daftar titik + residu */}
      {complete.length > 0 && (
        <div className="rounded-lg border border-white/10 divide-y divide-white/5">
          {complete.map((p, i) => (
            <div key={i} className="flex items-center gap-x-3 px-3 py-1.5 text-xs text-white/70">
              <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center font-bold">{i + 1}</span>
              <span>
                piksel ({p.px}, {p.py}) ↔ ({p.lat.toFixed(5)}, {p.lng.toFixed(5)})
              </span>
              {result?.residualsM?.[i] != null && (
                <span className={`ml-auto font-medium ${result.residualsM[i] > 2 ? 'text-amber-400' : 'text-emerald-400'}`}>
                  residu {result.residualsM[i].toFixed(1)} m
                </span>
              )}
              <button onClick={() => removePoint(i)} className="text-white/40 hover:text-red-400 px-1">✕</button>
            </div>
          ))}
        </div>
      )}

      {result && (
        <div className="rounded-lg border border-white/10 px-4 py-3 text-xs space-y-1">
          <p className="text-white/80">
            Transformasi terpasang: skala <b>{result.metersPerPixel.toFixed(3)} m/piksel</b>, rotasi{' '}
            <b>{result.rotationDeg.toFixed(1)}°</b> dari utara.
          </p>
          <p className={result.rmseM > 2 ? 'text-amber-300' : 'text-emerald-300'}>
            RMSE residu: <b>{result.rmseM.toFixed(2)} m</b>
            {result.points.length === 2 && ' — 2 titik tidak dapat mengukur kesalahan; tambahkan titik ke-3.'}
            {result.points.length > 2 && result.rmseM > 2 && ' — besar; periksa ulang titik yang paling jauh meleset.'}
          </p>
        </div>
      )}

      {overlay && (
        <div className="flex items-center gap-x-3 text-xs text-white/60">
          <span>Opasitas overlay</span>
          <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="w-40" />
          <span>{Math.round(opacity * 100)}%</span>
        </div>
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}
      <div className="flex items-center gap-x-2">
        <button
          onClick={save}
          disabled={saving || complete.length < 2}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl transition-colors"
        >
          {saving ? 'Menghitung…' : `Simpan ${complete.length} titik kontrol`}
        </button>
        {complete.length < 2 && <span className="text-xs text-white/40">minimal 2 pasang titik</span>}
      </div>
    </div>
  );
}
