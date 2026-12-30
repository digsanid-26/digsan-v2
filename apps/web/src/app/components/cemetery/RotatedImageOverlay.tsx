'use client';

/**
 * PS-18e — overlay blueprint berotasi di atas Leaflet.
 *
 * Leaflet tidak mendukung rotasi image-overlay secara native. Tekniknya:
 * tiga sudut gambar (NW, NE, SW) sudah diketahui posisi geografisnya
 * (dihitung server dari titik kontrol). Pada setiap zoom/pan, ketiga sudut
 * diproyeksikan ke layar dan gambar dipasang dengan matrix CSS affine yang
 * memetakan ruang piksel gambar ke layar — persis, termasuk rotasi ≠ 0.
 *
 * Opasitas dapat diatur pengguna untuk membandingkan blueprint vs peta dasar.
 */
import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';

interface Corner {
  lat: number;
  lng: number;
}

interface Props {
  url: string;
  width: number;
  height: number;
  corners: { nw: Corner; ne: Corner; sw: Corner };
  opacity: number;
}

export default function RotatedImageOverlay({ url, width, height, corners, opacity }: Props) {
  const map = useMap();
  const imgRef = useRef<HTMLImageElement | null>(null);
  const opacityRef = useRef(opacity);
  opacityRef.current = opacity;

  useEffect(() => {
    const img = document.createElement('img');
    img.src = url;
    img.alt = '';
    img.draggable = false;
    img.style.position = 'absolute';
    img.style.transformOrigin = '0 0';
    img.style.pointerEvents = 'none';
    img.style.opacity = String(opacityRef.current);
    imgRef.current = img;

    const pane = map.getPanes().overlayPane;
    pane.appendChild(img);

    const reposition = () => {
      const nw = map.latLngToLayerPoint([corners.nw.lat, corners.nw.lng]);
      const ne = map.latLngToLayerPoint([corners.ne.lat, corners.ne.lng]);
      const sw = map.latLngToLayerPoint([corners.sw.lat, corners.sw.lng]);
      // Matrix affine dari ruang gambar (piksel) ke layar.
      // Gambar (0,0)→nw, (width,0)→ne, (0,height)→sw.
      const a = (ne.x - nw.x) / width;
      const b = (ne.y - nw.y) / width;
      const c = (sw.x - nw.x) / height;
      const d = (sw.y - nw.y) / height;
      // Tambahkan offset pane (Leaflet menggeser pane saat zoom animasi)
      const panePos = L.DomUtil.getPosition(pane);
      const e = nw.x + panePos.x;
      const f = nw.y + panePos.y;
      img.style.transform = `matrix(${a}, ${b}, ${c}, ${d}, ${e}, ${f})`;
      img.style.width = `${width}px`;
      img.style.height = `${height}px`;
    };

    reposition();
    map.on('zoom move moveend zoomend viewreset resize', reposition);
    // Leaflet menggerakkan pane dengan transform saat animasi zoom — pantau juga frame animasi
    map.on('zoomanim', reposition);

    return () => {
      map.off('zoom move moveend zoomend viewreset resize', reposition);
      map.off('zoomanim', reposition);
      img.remove();
      imgRef.current = null;
    };
  }, [map, url, width, height, corners.nw.lat, corners.nw.lng, corners.ne.lat, corners.ne.lng, corners.sw.lat, corners.sw.lng]);

  useEffect(() => {
    if (imgRef.current) imgRef.current.style.opacity = String(opacity);
  }, [opacity]);

  return null;
}
