/**
 * PS-18d — geo-referensi blueprint persemayaman (matematika murni, tanpa DB).
 *
 * Masalah: sebuah foto drone (piksel) harus dipetakan ke koordinat bumi agar
 * kijing yang digambar di atas foto memiliki posisi geografis. Pemetaan memakai
 * transformasi similaritas (Helmert 2D: translasi + rotasi + skala seragam)
 * yang dipasang dari titik-titik kontrol: titik yang sama ditandai di foto
 * (piksel) dan di peta (lintang/bujur).
 *
 * Batasan yang diakui jujur (ditampilkan juga di UI):
 * - Ini BUKAN survei geodesi. Bumi dimodelkan datar dalam radius pemakaman
 *   (aproksimasi ekuirektangular di sekitar titik pusat) — galat proyeksi
 *   untuk area seluas pemakaman (< 1 km) jauh di bawah galat titik kontrol.
 * - 2 titik = fit persis secara definisi (tidak ada uji kekeliruan!).
 *   3+ titik = least-squares dengan residu per titik — residu inilah satu-
 *   satunya ukuran kejujuran kualitas alignment.
 * - Sumbu y piksel gambar menunjuk ke BAWAH; ditangani di sini, jangan
 *   dikoreksi ulang di luar.
 */

export interface ControlPointInput {
  /** posisi piksel di foto (0..width, 0..height) */
  px: number;
  py: number;
  /** posisi geografis titik yang sama */
  lat: number;
  lng: number;
}

export interface GeorefResult {
  /** meter per piksel — seberapa besar satu piksel di lapangan */
  metersPerPixel: number;
  /** rotasi searah jarum jam dari utara, derajat (0 = atas foto adalah utara) */
  rotationDeg: number;
  /** residual per titik kontrol, dalam meter — kejujuran kualitas */
  residualsM: number[];
  /** akar kuadrat rata-rata residu, meter */
  rmseM: number;
  /** proyeksikan piksel foto → koordinat bumi */
  pixelToGeo: (px: number, py: number) => { lat: number; lng: number };
  /** proyeksikan koordinat bumi → piksel foto */
  geoToPixel: (lat: number, lng: number) => { px: number; py: number };
  /** sudut pusat proyeksi lokal */
  origin: { lat: number; lng: number };
}

const M_PER_DEG_LAT = 111320; // aproksimasi — cukup untuk skala pemakaman

interface Vec {
  x: number;
  y: number;
}

function toLocal(lat: number, lng: number, origin: { lat: number; lng: number }): Vec {
  const cosLat = Math.cos((origin.lat * Math.PI) / 180);
  return {
    x: (lng - origin.lng) * M_PER_DEG_LAT * cosLat, // timur, meter
    y: -(lat - origin.lat) * M_PER_DEG_LAT, // SELATAN positif — menyesuaikan sumbu-y foto yang ke bawah
  };
}

function toGeo(v: Vec, origin: { lat: number; lng: number }): { lat: number; lng: number } {
  const cosLat = Math.cos((origin.lat * Math.PI) / 180);
  return {
    lat: origin.lat - v.y / M_PER_DEG_LAT,
    lng: origin.lng + v.x / (M_PER_DEG_LAT * cosLat),
  };
}

/**
 * Pasang transformasi similaritas dari titik kontrol.
 * 2 titik: fit persis. 3+ titik: least-squares (Kabsch/Helmert 2D).
 * Mengembalikan null bila titik tidak cukup atau degenerate (semua titik
 * foto berimpit — transformasi tidak terdefinisi).
 */
export function fitGeoref(points: ControlPointInput[]): GeorefResult | null {
  if (!Array.isArray(points) || points.length < 2) return null;
  for (const p of points) {
    if (!Number.isFinite(p.px) || !Number.isFinite(p.py) || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return null;
  }

  // Pusat proyeksi: rata-rata geografis — meminimalkan galat ekuirektangular.
  const origin = {
    lat: points.reduce((s, p) => s + p.lat, 0) / points.length,
    lng: points.reduce((s, p) => s + p.lng, 0) / points.length,
  };

  // Koordinat lokal: foto (u) dan bumi (v), keduanya dalam kerangka y-ke-bawah.
  const us: Vec[] = points.map((p) => ({ x: p.px, y: p.py }));
  const vs: Vec[] = points.map((p) => toLocal(p.lat, p.lng, origin));

  const centroid = (arr: Vec[]): Vec => ({
    x: arr.reduce((s, v) => s + v.x, 0) / arr.length,
    y: arr.reduce((s, v) => s + v.y, 0) / arr.length,
  });
  const cu = centroid(us);
  const cv = centroid(vs);

  // Least squares: v = s·R·u + t. Dengan bilangan kompleks:
  // a = Σ(vc·conj(uc)) / Σ(uc·conj(uc)) memberi s·R sekaligus.
  let numRe = 0;
  let numIm = 0;
  let den = 0;
  for (let i = 0; i < us.length; i++) {
    const ux = us[i].x - cu.x;
    const uy = us[i].y - cu.y;
    const vx = vs[i].x - cv.x;
    const vy = vs[i].y - cv.y;
    // vc * conj(uc) = (vx + i·vy)(ux - i·uy) = (vx·ux + vy·uy) + i(vy·ux - vx·uy)
    numRe += vx * ux + vy * uy;
    numIm += vy * ux - vx * uy;
    den += ux * ux + uy * uy;
  }
  if (den < 1e-9) return null; // semua titik foto berimpit

  const aRe = numRe / den;
  const aIm = numIm / den;
  const scale = Math.hypot(aRe, aIm); // meter per piksel
  if (scale < 1e-9) return null;

  // Rotasi: sudut a. Konversi ke "derajat searah jarum jam dari utara" untuk UI.
  const rotRad = Math.atan2(aIm, aRe);
  const rotationDeg = ((-rotRad * 180) / Math.PI + 360) % 360;

  // Translasi: t = cv - a·cu
  const tRe = cv.x - (aRe * cu.x - aIm * cu.y);
  const tIm = cv.y - (aIm * cu.x + aRe * cu.y);

  const pixelToLocal = (px: number, py: number): Vec => ({
    x: aRe * px - aIm * py + tRe,
    y: aIm * px + aRe * py + tIm,
  });

  // Invers untuk geoToPixel: u = (v - t) / a (pembagian kompleks)
  const aMag2 = aRe * aRe + aIm * aIm;
  const localToPixel = (v: Vec): Vec => {
    const dx = v.x - tRe;
    const dy = v.y - tIm;
    return {
      x: (dx * aRe + dy * aIm) / aMag2,
      y: (-dx * aIm + dy * aRe) / aMag2,
    };
  };

  const pixelToGeo = (px: number, py: number) => toGeo(pixelToLocal(px, py), origin);
  const geoToPixel = (lat: number, lng: number) => {
    const v = localToPixel(toLocal(lat, lng, origin));
    return { px: v.x, py: v.y };
  };

  // Residu per titik: selisih posisi bumi titik kontrol vs hasil proyeksi pikselnya.
  const residualsM = points.map((p, i) => {
    const proj = pixelToLocal(p.px, p.py);
    return Math.hypot(proj.x - vs[i].x, proj.y - vs[i].y);
  });
  const rmseM = Math.sqrt(residualsM.reduce((s, r) => s + r * r, 0) / residualsM.length);

  return { metersPerPixel: scale, rotationDeg, residualsM, rmseM, pixelToGeo, geoToPixel, origin };
}

/** Serialisasi untuk disimpan di JSONB — fungsi tidak dapat disimpan. */
export interface StoredGeoref {
  points: ControlPointInput[];
  metersPerPixel: number;
  rotationDeg: number;
  residualsM: number[];
  rmseM: number;
  origin: { lat: number; lng: number };
  computedAt: string;
}

export function serializeGeoref(points: ControlPointInput[], fit: GeorefResult): StoredGeoref {
  return {
    points,
    metersPerPixel: fit.metersPerPixel,
    rotationDeg: fit.rotationDeg,
    residualsM: fit.residualsM,
    rmseM: fit.rmseM,
    origin: fit.origin,
    computedAt: new Date().toISOString(),
  };
}
