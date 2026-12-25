/* Regenerasi golden IB-07: mengambil jadwal resmi Kemenag (api.myquran.com,
   yang mempublikasikan ulang data Bimas Islam Kemenag) untuk kota-kota uji
   dan konversi hijriah referensi, lalu menulis fixture bersama
   apps/mobile/test/fixtures/prayer_golden.json. Jalankan manual bila ingin
   memperbarui — fixture yang di-commit adalah sumber kebenaran uji. */
import * as fs from 'fs';

// id kota = id resmi Kemenag/Bimas (BUKAN hasil tebakan substring — 'medan'
// pernah keliru cocok ke 'sumedang'). Koordinat pusat kota, wgs84.
const CITIES = [
  { key: 'Jakarta', kotaId: '1301', lat: -6.2088, lng: 106.8456, tz: 7 },
  { key: 'Surabaya', kotaId: '1638', lat: -7.2575, lng: 112.7521, tz: 7 },
  { key: 'Makassar', kotaId: '2622', lat: -5.1477, lng: 119.4327, tz: 8 },
  { key: 'Jayapura', kotaId: '3329', lat: -2.5916, lng: 140.669, tz: 9 },
  { key: 'Medan', kotaId: '0228', lat: 3.5952, lng: 98.6722, tz: 7 },
];
const DATES = ['2026-03-20', '2026-06-21', '2026-09-23', '2026-12-22'];
const HIJRI_DATES = ['2026-03-20', '2026-06-21', '2026-09-23', '2026-12-22', '2026-01-01', '2026-02-18', '2025-06-27', '2026-03-01', '2026-05-27', '2026-08-15'];

async function main() {
  const prayerTimes: any[] = [];
  for (const c of CITIES) {
    // validasi id benar-benar kota yang dimaksud
    const probe: any = await (await fetch(`https://api.myquran.com/v2/sholat/jadwal/${c.kotaId}/${DATES[0].replace(/-/g, '/')}`)).json();
    const lokasi: string = probe?.data?.lokasi ?? '';
    if (!lokasi.toLowerCase().includes(c.key.toLowerCase())) {
      throw new Error(`id ${c.kotaId} mengarah ke "${lokasi}", bukan ${c.key} — periksa ulang`);
    }
    for (const d of DATES) {
      const [y, m, dd] = d.split('-');
      const r: any = await (await fetch(`https://api.myquran.com/v2/sholat/jadwal/${c.kotaId}/${y}/${m}/${dd}`)).json();
      const j = r.data.jadwal;
      prayerTimes.push({
        city: c.key, year: +y, month: +m, day: +dd, lat: c.lat, lng: c.lng, tz: c.tz,
        expected: { imsak: j.imsak, subuh: j.subuh, terbit: j.terbit, dzuhur: j.dzuhur, ashar: j.ashar, maghrib: j.maghrib, isya: j.isya },
      });
    }
  }

  const hijri: any[] = [];
  for (const d of HIJRI_DATES) {
    const [y, m, dd] = d.split('-');
    const r: any = await (await fetch(`https://api.aladhan.com/v1/gToH/${dd}-${m}-${y}`)).json();
    const h = r.data.hijri;
    hijri.push({ gregorian: d, hijriDay: +h.day, hijriMonth: +h.month.number, hijriYear: +h.year, monthName: h.month.en });
  }

  const out = {
    note: 'Golden IB-07. Waktu salat: jadwal resmi Kemenag (Bimas Islam, via api.myquran.com). Hijriah: referensi konversi almanak. Regenerasi: npx ts-node scripts/fetch-prayer-golden.ts. Dipakai TS (web) + Dart (mobile) — pola graph_golden.',
    prayerTimes,
    hijri,
  };
  fs.writeFileSync('../mobile/test/fixtures/prayer_golden.json', JSON.stringify(out, null, 1));
  console.log(`fixture ditulis: ${prayerTimes.length} baris salat, ${hijri.length} baris hijriah`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
