/* Verifikasi golden IB-07 (apps/web): bandingkan prayerTimes.ts + hijri.ts
   dengan fixture bersama. Waktu salat: toleransi ± 2 menit dari jadwal resmi
   Kemenag (DoD IB-07). Hijriah: ± 2 hari — deviasi alamiah kalender aritmetika tabular vs hisab hakiki wujudul hilal Kemenag; tanggal perayaan resmi selalu mengikuti pengumuman pemerintah. */
import * as fs from 'fs';
import { prayerTimes, parseMinutes } from '../src/lib/prayerTimes';
import { gregorianToHijri } from '../src/lib/hijri';

const fixture = JSON.parse(fs.readFileSync('../mobile/test/fixtures/prayer_golden.json', 'utf8'));

let pass = 0;
let fail = 0;
const failures: string[] = [];

for (const row of fixture.prayerTimes) {
  const got = prayerTimes({
    year: row.year, month: row.month, day: row.day,
    latitude: row.lat, longitude: row.lng, timezone: row.tz,
  });
  for (const key of ['imsak', 'subuh', 'terbit', 'dzuhur', 'ashar', 'maghrib', 'isya'] as const) {
    const exp = parseMinutes(row.expected[key]);
    const diff = Math.abs((got as any)[key] - exp);
    const label = `${row.city} ${row.year}-${row.month}-${row.day} ${key}: hitung ${(got as any)[key]} vs resmi ${exp} (selisih ${diff})`;
    if (diff <= 2) pass++;
    else { fail++; failures.push(label); }
  }
}

for (const row of fixture.hijri) {
  const [y, m, d] = row.gregorian.split('-').map(Number);
  const h = gregorianToHijri(y, m, d);
  const sameMonthYear = h.month === row.hijriMonth && h.year === row.hijriYear;
  const dayDiff = sameMonthYear ? Math.abs(h.day - row.hijriDay) : 99;
  if (sameMonthYear && dayDiff <= 2) pass++;
  else { fail++; failures.push(`hijri ${row.gregorian}: hitung ${h.day}/${h.month}/${h.year} vs ${row.hijriDay}/${row.hijriMonth}/${row.hijriYear}`); }
}

console.log(`PASS ${pass}, FAIL ${fail}`);
if (failures.length) console.log(failures.slice(0, 15).join('\n'));
process.exit(fail ? 1 : 0);
