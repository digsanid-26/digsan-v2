'use client';

/**
 * PS-06 — pin lokasi makam di peta (Leaflet + OpenStreetMap, gratis tanpa API key).
 * Dimuat dinamis (ssr:false) oleh BurialPanel sehingga halaman lain tidak ikut
 * memuat Leaflet. Klik peta atau geser pin untuk menaruh koordinat.
 */

import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Ikon default Leaflet memakai berkas gambar yang tidak ikut ter-bundle di Next —
// pakai circle biru bergaya pin supaya tidak ada aset yang hilang.
const pinIcon = L.divIcon({
  className: '',
  html: '<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#2563eb;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5)"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 20],
});

function ClickHandler({ onPick }: { onPick?: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      if (onPick) onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
}

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], map.getZoom());
  }, [lat, lng, map]);
  return null;
}

interface Props {
  lat: number | null;
  lng: number | null;
  /** Bila diisi, peta interaktif untuk memilih titik. Bila tidak, hanya menampilkan. */
  onPick?: (lat: number, lng: number) => void;
  height?: number;
}

export default function BurialMap({ lat, lng, onPick, height = 220 }: Props) {
  // Indonesia sebagai pusat awal bila belum ada titik.
  const center: [number, number] = lat != null && lng != null ? [lat, lng] : [-2.5, 118];
  const zoom = lat != null && lng != null ? 17 : 4;

  return (
    <div className="overflow-hidden rounded-lg border border-white/15" style={{ height }}>
      <MapContainer center={center} zoom={zoom} style={{ height: '100%', width: '100%' }} scrollWheelZoom={false} attributionControl={false}>
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap" />
        <ClickHandler onPick={onPick} />
        {lat != null && lng != null && (
          <>
            <Recenter lat={lat} lng={lng} />
            <Marker
              position={[lat, lng]}
              icon={pinIcon}
              draggable={!!onPick}
              eventHandlers={
                onPick
                  ? {
                      dragend(e) {
                        const p = (e.target as L.Marker).getLatLng();
                        onPick(Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6)));
                      },
                    }
                  : undefined
              }
            />
          </>
        )}
      </MapContainer>
    </div>
  );
}
