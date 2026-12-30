import { fitGeoref, serializeGeoref } from './georef.util';

/**
 * PS-18d — uji murni transformasi geo-referensi.
 * Kasus uji dibangun dengan memilih transformasi lebih dulu lalu menurunkan
 * titik kontrol darinya, sehingga hasil fit dapat dibandingkan dengan kebenaran.
 */
describe('georef.util — transformasi similaritas blueprint', () => {
  // Transformasi tidak-trivial buatan: rotasi ≠ 0, skala ≠ 1.
  // Foto 4000x3000, pemakaman ±60x45 m di sekitar (-7.12, 110.42).
  const LAT0 = -7.12;
  const LNG0 = 110.42;

  /** Bangun titik kontrol dari transformasi yang diketahui: rotasi searah jarum jam dari utara. */
  function makeControlPoints(
    rotDeg: number,
    metersPerPixel: number,
    pixels: [number, number][],
  ): { px: number; py: number; lat: number; lng: number }[] {
    // foto piksel → meter lokal: y foto ke bawah = selatan
    const rot = (-rotDeg * Math.PI) / 180; // invers arah untuk menduga posisi bumi
    const cosLat = Math.cos((LAT0 * Math.PI) / 180);
    return pixels.map(([px, py]) => {
      // offset dari pusat foto
      const dx = (px - 2000) * metersPerPixel;
      const dy = (py - 1500) * metersPerPixel;
      // rotasikan
      const rx = dx * Math.cos(rot) - dy * Math.sin(rot);
      const ry = dx * Math.sin(rot) + dy * Math.cos(rot);
      // rx = timur, ry = selatan
      return {
        px,
        py,
        lat: LAT0 - ry / 111320,
        lng: LNG0 + rx / (111320 * cosLat),
      };
    });
  }

  it('2 titik = fit persis (residu nol), parameter tidak-trivial ditemukan kembali', () => {
    const pts = makeControlPoints(37, 0.05, [
      [400, 500],
      [3600, 2400],
    ]);
    const fit = fitGeoref(pts);
    expect(fit).not.toBeNull();
    expect(fit!.rmseM).toBeLessThan(1e-6);
    expect(fit!.metersPerPixel).toBeCloseTo(0.05, 5);
    expect(fit!.rotationDeg).toBeCloseTo(37, 1);
  });

  it('3+ titik = least-squares: residu kecil bila data konsisten', () => {
    const pts = makeControlPoints(120, 0.04, [
      [100, 100],
      [3900, 200],
      [2000, 2900],
      [500, 2700],
    ]);
    const fit = fitGeoref(pts);
    expect(fit).not.toBeNull();
    expect(fit!.rmseM).toBeLessThan(1e-4);
    expect(fit!.residualsM).toHaveLength(4);
    expect(fit!.rotationDeg).toBeCloseTo(120, 0);
  });

  it('3+ titik dengan satu titik meleset: residu titik itu besar — kejujuran kualitas', () => {
    const pts = makeControlPoints(10, 0.05, [
      [100, 100],
      [3900, 200],
      [2000, 2900],
    ]);
    // melesetkan titik ke-3 sejauh ±5 meter ke timur
    const cosLat = Math.cos((LAT0 * Math.PI) / 180);
    pts[2].lng += 5 / (111320 * cosLat);
    const fit = fitGeoref(pts);
    expect(fit).not.toBeNull();
    expect(fit!.rmseM).toBeGreaterThan(1); // ada galat yang terdeteksi jujur
    expect(Math.max(...fit!.residualsM)).toBeGreaterThan(1);
  });

  it('roundtrip pixelToGeo ↔ geoToPixel konsisten', () => {
    const pts = makeControlPoints(55, 0.06, [
      [300, 400],
      [3700, 2600],
    ]);
    const fit = fitGeoref(pts)!;
    const geo = fit.pixelToGeo(1234, 2345);
    const back = fit.geoToPixel(geo.lat, geo.lng);
    expect(back.px).toBeCloseTo(1234, 3);
    expect(back.py).toBeCloseTo(2345, 3);
  });

  it('rotasi 0: atas foto adalah utara', () => {
    const pts = makeControlPoints(0, 0.05, [
      [400, 500],
      [3600, 2400],
    ]);
    const fit = fitGeoref(pts)!;
    expect(fit.rotationDeg).toBeCloseTo(0, 1);
    // bergerak ke bawah di foto = bergerak ke selatan di bumi
    const a = fit.pixelToGeo(2000, 1500);
    const b = fit.pixelToGeo(2000, 1600);
    expect(b.lat).toBeLessThan(a.lat);
    expect(b.lng).toBeCloseTo(a.lng, 6);
  });

  it('input tidak sah: <2 titik, titik foto berimpit, angka tidak finit → null', () => {
    expect(fitGeoref([])).toBeNull();
    expect(fitGeoref([{ px: 1, py: 1, lat: -7, lng: 110 }])).toBeNull();
    expect(
      fitGeoref([
        { px: 100, py: 100, lat: -7, lng: 110 },
        { px: 100, py: 100, lat: -7.0001, lng: 110.0001 }, // piksel sama → degenerate
      ]),
    ).toBeNull();
    expect(
      fitGeoref([
        { px: NaN, py: 1, lat: -7, lng: 110 },
        { px: 5, py: 5, lat: -7, lng: 110 },
      ]),
    ).toBeNull();
  });

  it('serialisasi memuat seluruh parameter untuk JSONB', () => {
    const pts = makeControlPoints(20, 0.05, [
      [400, 500],
      [3600, 2400],
    ]);
    const fit = fitGeoref(pts)!;
    const stored = serializeGeoref(pts, fit);
    expect(stored.metersPerPixel).toBeCloseTo(0.05, 5);
    expect(stored.points).toHaveLength(2);
    expect(stored.rmseM).toBeLessThan(1e-6);
    expect(stored.origin.lat).toBeCloseTo(LAT0, 3);
  });
});
