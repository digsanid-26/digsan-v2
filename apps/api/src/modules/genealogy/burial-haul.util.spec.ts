import { dueHaulReminders, daysSinceDeath, sanitizeHaulConfig, haulLabel } from './burial-haul.util';

const death = new Date(Date.UTC(2026, 0, 10)); // 10 Jan 2026
const at = (days: number) => new Date(death.getTime() + days * 86_400_000);

describe('burial-haul.util', () => {
  it('daysSinceDeath menghitung hari kalender UTC', () => {
    expect(daysSinceDeath(death, death)).toBe(0);
    expect(daysSinceDeath(death, at(40))).toBe(40);
    expect(daysSinceDeath(death, new Date(Date.UTC(2025, 11, 1)))).toBeLessThan(0);
  });

  it('hitungan hari jatuh tempo tepat pada harinya, tidak sebelum/sesudah', () => {
    const cfg = { days: [3, 7, 40, 100, 1000] };
    for (const d of [3, 7, 40, 100, 1000]) {
      expect(dueHaulReminders({ deathDate: death, config: cfg, sentKeys: [], today: at(d), deathHijri: null, todayHijri: null })).toContain(`d${d}`);
      expect(dueHaulReminders({ deathDate: death, config: cfg, sentKeys: [], today: at(d - 1), deathHijri: null, todayHijri: null })).not.toContain(`d${d}`);
      expect(dueHaulReminders({ deathDate: death, config: cfg, sentKeys: [], today: at(d + 1), deathHijri: null, todayHijri: null })).not.toContain(`d${d}`);
    }
  });

  it('yang sudah terkirim tidak diulang', () => {
    const due = dueHaulReminders({ deathDate: death, config: { days: [40] }, sentKeys: ['d40'], today: at(40), deathHijri: null, todayHijri: null });
    expect(due).toEqual([]);
  });

  it('hari yang tidak dipilih keluarga tidak pernah jatuh tempo', () => {
    const due = dueHaulReminders({ deathDate: death, config: { days: [7] }, sentKeys: [], today: at(40), deathHijri: null, todayHijri: null });
    expect(due).toEqual([]);
  });

  it('haul Masehi: tanggal+bulan sama di tahun berikutnya, bukan tahun wafat', () => {
    const cfg = { annualMasehi: true };
    const anniversary = new Date(Date.UTC(2027, 0, 10));
    expect(dueHaulReminders({ deathDate: death, config: cfg, sentKeys: [], today: anniversary, deathHijri: null, todayHijri: null })).toEqual(['masehi-2027']);
    // hari wafat itu sendiri bukan haul
    expect(dueHaulReminders({ deathDate: death, config: cfg, sentKeys: [], today: death, deathHijri: null, todayHijri: null })).toEqual([]);
    // sehari geser tidak jatuh tempo
    expect(dueHaulReminders({ deathDate: death, config: cfg, sentKeys: [], today: new Date(Date.UTC(2027, 0, 11)), deathHijri: null, todayHijri: null })).toEqual([]);
    // tahun unik — dua haul berbeda tidak saling menutupi
    expect(dueHaulReminders({ deathDate: death, config: cfg, sentKeys: ['masehi-2027'], today: new Date(Date.UTC(2028, 0, 10)), deathHijri: null, todayHijri: null })).toEqual(['masehi-2028']);
  });

  it('haul Hijriah: bulan+hari Hijriah sama di tahun Hijriah berikutnya', () => {
    const cfg = { annualHijri: true };
    const deathH = { year: 1447, month: 7, day: 21 };
    const todayH = { year: 1448, month: 7, day: 21 };
    const anyDay = at(380);
    expect(dueHaulReminders({ deathDate: death, config: cfg, sentKeys: [], today: anyDay, deathHijri: deathH, todayHijri: todayH })).toEqual(['hijri-1448']);
    // bulan sama hari beda → tidak
    expect(dueHaulReminders({ deathDate: death, config: cfg, sentKeys: [], today: anyDay, deathHijri: deathH, todayHijri: { ...todayH, day: 22 } })).toEqual([]);
    // tahun Hijriah sama (belum setahun) → tidak
    expect(dueHaulReminders({ deathDate: death, config: cfg, sentKeys: [], today: anyDay, deathHijri: deathH, todayHijri: { ...todayH, year: 1447 } })).toEqual([]);
  });

  it('tanggal wafat di masa depan tidak pernah jatuh tempo', () => {
    const future = new Date(Date.UTC(2027, 5, 1));
    expect(dueHaulReminders({ deathDate: future, config: { days: [3], annualMasehi: true }, sentKeys: [], today: death, deathHijri: null, todayHijri: null })).toEqual([]);
  });

  it('sanitizeHaulConfig membuang nilai janggal dan konfigurasi kosong menjadi null', () => {
    expect(sanitizeHaulConfig(null)).toBeNull();
    expect(sanitizeHaulConfig('x')).toBeNull();
    expect(sanitizeHaulConfig({ days: [] })).toBeNull();
    expect(sanitizeHaulConfig({ days: [3, 999, 7, 'x', 3], annualMasehi: true })).toEqual({ days: [3, 7], annualMasehi: true, annualHijri: false });
    expect(sanitizeHaulConfig({ annualHijri: true })).toEqual({ days: [], annualMasehi: false, annualHijri: true });
  });

  it('haulLabel manusiawi', () => {
    expect(haulLabel('d40')).toBe('40 hari');
    expect(haulLabel('masehi-2027')).toBe('haul 2027');
    expect(haulLabel('hijri-1448')).toBe('haul 1448 H');
  });
});
