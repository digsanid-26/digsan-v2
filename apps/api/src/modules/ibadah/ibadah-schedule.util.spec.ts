import {
  validateRule, occurrenceOn, applyQuiet, nextOccurrences, addDays, weekdayOf, civilSerial, civilFromSerial,
  ScheduleRule, PrayerKey,
} from './ibadah-schedule.util';

// Waktu salat tiruan tetap (menit) — cukup untuk membuktikan logika anchor.
const fakePrayerTimes: Record<PrayerKey, number> = {
  subuh: 282, terbit: 354, dzuhur: 724, ashar: 913, maghrib: 1087, isya: 1155,
};
const prayer = () => fakePrayerTimes;
const noPrayer = () => null;
// Hijriah tiruan terkendali: tanggal 20 Mar 2026 = 1 Syawal 1447 (fiktif untuk uji)
const hijri = (d: { year: number; month: number; day: number }) =>
  d.year === 2026 && d.month === 3 && d.day === 20
    ? { year: 1447, month: 10, day: 1 }
    : { year: 1447, month: 9, day: 15 };

const date = (y: number, m: number, d: number) => ({ year: y, month: m, day: d });

describe('validateRule', () => {
  it('menerima kelima jenis dan menormalkan weekdays', () => {
    expect(validateRule({ kind: 'daily', time: { anchor: 'fixed', minutes: 300 } }).kind).toBe('daily');
    const w = validateRule({ kind: 'weekly', weekdays: [5, 1, 1, 3], time: { anchor: 'fixed', minutes: 300 } }) as any;
    expect(w.weekdays).toEqual([1, 3, 5]);
    expect(validateRule({ kind: 'lunarMonthly', lunarDay: 13, time: { anchor: 'fixed', minutes: 300 } })).toBeTruthy();
    expect(validateRule({ kind: 'lunarYearly', lunarMonth: 9, lunarDay: 1, time: { anchor: 'fixed', minutes: 300 } })).toBeTruthy();
    expect(validateRule({ kind: 'specific', dates: ['2026-03-20'], time: { anchor: 'fixed', minutes: 300 } })).toBeTruthy();
  });

  it('menolak input cacat', () => {
    expect(() => validateRule(null)).toThrow();
    expect(() => validateRule({ kind: 'harian', time: { anchor: 'fixed', minutes: 1 } })).toThrow();
    expect(() => validateRule({ kind: 'weekly', weekdays: [], time: { anchor: 'fixed', minutes: 1 } })).toThrow();
    expect(() => validateRule({ kind: 'weekly', weekdays: [7], time: { anchor: 'fixed', minutes: 1 } })).toThrow();
    expect(() => validateRule({ kind: 'daily', time: { anchor: 'fixed', minutes: 1440 } })).toThrow();
    expect(() => validateRule({ kind: 'daily', time: { anchor: 'prayer', prayer: 'matahari', offsetMinutes: 0 } })).toThrow();
    expect(() => validateRule({ kind: 'lunarYearly', lunarMonth: 13, lunarDay: 1, time: { anchor: 'fixed', minutes: 1 } })).toThrow();
  });
});

describe('occurrenceOn', () => {
  it('daily jatuh tiap hari pada jam tetap', () => {
    const rule: ScheduleRule = { kind: 'daily', time: { anchor: 'fixed', minutes: 300 } };
    expect(occurrenceOn(rule, date(2026, 3, 20), 5, prayer, hijri)).toBe(300);
    expect(occurrenceOn(rule, date(2026, 6, 21), 0, prayer, hijri)).toBe(300);
  });

  it('weekly hanya pada hari terpilih', () => {
    const rule: ScheduleRule = { kind: 'weekly', weekdays: [5], time: { anchor: 'fixed', minutes: 690 } }; // Jumat
    expect(occurrenceOn(rule, date(2026, 3, 20), 5, prayer, hijri)).toBe(690);
    expect(occurrenceOn(rule, date(2026, 3, 21), 6, prayer, hijri)).toBeNull();
  });

  it('anchor prayer menambahkan offset ke waktu salat hari itu', () => {
    const rule: ScheduleRule = { kind: 'daily', time: { anchor: 'prayer', prayer: 'subuh', offsetMinutes: -15 } };
    expect(occurrenceOn(rule, date(2026, 3, 20), 5, prayer, hijri)).toBe(282 - 15);
  });

  it('anchor prayer tanpa data salat menghasilkan null, bukan error', () => {
    const rule: ScheduleRule = { kind: 'daily', time: { anchor: 'prayer', prayer: 'maghrib', offsetMinutes: 0 } };
    expect(occurrenceOn(rule, date(2026, 3, 20), 5, noPrayer, hijri)).toBeNull();
  });

  it('offset prayer dijepit di dalam hari', () => {
    const rule: ScheduleRule = { kind: 'daily', time: { anchor: 'prayer', prayer: 'subuh', offsetMinutes: -240 } };
    expect(occurrenceOn(rule, date(2026, 3, 20), 5, prayer, hijri)).toBe(282 - 240);
  });

  it('lunarYearly hanya cocok bulan+tanggal hijriah', () => {
    const rule: ScheduleRule = { kind: 'lunarYearly', lunarMonth: 10, lunarDay: 1, time: { anchor: 'fixed', minutes: 360 } };
    expect(occurrenceOn(rule, date(2026, 3, 20), 5, prayer, hijri)).toBe(360); // 1 Syawal tiruan
    expect(occurrenceOn(rule, date(2026, 3, 21), 6, prayer, hijri)).toBeNull();
  });

  it('lunarMonthly hanya cocok tanggal hijriahnya saja', () => {
    const rule: ScheduleRule = { kind: 'lunarMonthly', lunarDay: 15, time: { anchor: 'fixed', minutes: 360 } };
    expect(occurrenceOn(rule, date(2026, 3, 21), 6, prayer, hijri)).toBe(360); // tiruan: bukan 20 Mar -> 15 Ramadan
    expect(occurrenceOn(rule, date(2026, 3, 20), 5, prayer, hijri)).toBeNull();
  });

  it('specific hanya pada tanggal tercantum', () => {
    const rule: ScheduleRule = { kind: 'specific', dates: ['2026-03-20'], time: { anchor: 'fixed', minutes: 100 } };
    expect(occurrenceOn(rule, date(2026, 3, 20), 5, prayer, hijri)).toBe(100);
    expect(occurrenceOn(rule, date(2026, 3, 19), 4, prayer, hijri)).toBeNull();
  });
});

describe('applyQuiet', () => {
  it('menggeser menit di dalam rentang tenang ke akhir rentang (melintasi tengah malam)', () => {
    expect(applyQuiet(23 * 60, 22 * 60, 4 * 60 + 30)).toBe(270); // 23:00 -> 04:30
    expect(applyQuiet(2 * 60, 22 * 60, 4 * 60 + 30)).toBe(270);  // 02:00 -> 04:30
    expect(applyQuiet(12 * 60, 22 * 60, 4 * 60 + 30)).toBe(720); // siang tak tersentuh
  });

  it('rentang tidak melintasi tengah malam', () => {
    expect(applyQuiet(13 * 60, 12 * 60, 14 * 60)).toBe(840);
    expect(applyQuiet(15 * 60, 12 * 60, 14 * 60)).toBe(900);
  });

  it('tanpa jam tenang mengembalikan apa adanya', () => {
    expect(applyQuiet(100, null, null)).toBe(100);
    expect(applyQuiet(100, 60, 60)).toBe(100); // rentang kosong
  });
});

describe('kalender sipil murni', () => {
  it('weekdayOf cocok tanggal yang diketahui', () => {
    expect(weekdayOf(date(1970, 1, 1))).toBe(4); // Kamis
    expect(weekdayOf(date(2026, 3, 20))).toBe(5); // Jumat
    expect(weekdayOf(date(2026, 12, 26))).toBe(6); // Sabtu
  });

  it('addDays melintasi bulan dan tahun', () => {
    expect(addDays(date(2026, 1, 31), 1)).toEqual(date(2026, 2, 1));
    expect(addDays(date(2026, 12, 31), 1)).toEqual(date(2027, 1, 1));
    expect(addDays(date(2024, 2, 28), 1)).toEqual(date(2024, 2, 29)); // kabisat
    expect(addDays(date(2026, 2, 28), 1)).toEqual(date(2026, 3, 1));
  });

  it('serial bolak-balik konsisten', () => {
    for (const d of [date(1970, 1, 1), date(2026, 3, 20), date(1900, 2, 28), date(2100, 12, 31)]) {
      expect(civilFromSerial(civilSerial(d))).toEqual(d);
    }
  });
});

describe('nextOccurrences', () => {
  it('mengumpulkan N kejadian weekly dan menghormati jam tenang', () => {
    const rule: ScheduleRule = { kind: 'weekly', weekdays: [5], time: { anchor: 'fixed', minutes: 23 * 60 } };
    const occ = nextOccurrences(rule, date(2026, 3, 20), weekdayOf, prayer, hijri, 3, 30, 22 * 60, 4 * 60 + 30);
    expect(occ.length).toBe(3);
    expect(occ[0].date).toEqual(date(2026, 3, 20));
    expect(occ[0].minutes).toBe(270); // digeser jam tenang
    expect(occ[1].date).toEqual(date(2026, 3, 27));
  });

  it('lunarYearly ditemukan dalam horizon 370 hari', () => {
    const rule: ScheduleRule = { kind: 'lunarYearly', lunarMonth: 10, lunarDay: 1, time: { anchor: 'fixed', minutes: 360 } };
    const occ = nextOccurrences(rule, date(2026, 3, 1), weekdayOf, prayer, hijri, 1);
    expect(occ.length).toBe(1);
    expect(occ[0].date).toEqual(date(2026, 3, 20));
  });
});
