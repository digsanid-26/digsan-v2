import {
  sumPeriod, dayRange, weekRange, monthRange, yearRange,
  currentStreak, unlockedBadges, ScoreLog,
} from './ibadah-score.util';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);
const plus = (date: Date, weight = 1, quantity = 1): ScoreLog => ({ at: date, kind: 'PLUS', weight, quantity });
const minus = (date: Date, weight = 1): ScoreLog => ({ at: date, kind: 'MINUS', weight, quantity: 1 });
const repent = (date: Date, weight = 1): ScoreLog => ({ at: date, kind: 'REPENT', weight, quantity: 1 });

describe('sumPeriod', () => {
  const { start, end } = dayRange(at(2026, 6, 10));
  const logs = [
    plus(at(2026, 6, 10, 5), 2, 1),   // subuh bobot 2
    plus(at(2026, 6, 10, 13), 1, 3),  // 3 halaman
    repent(at(2026, 6, 10, 22), 1),
    minus(at(2026, 6, 10, 15), 2),
    plus(at(2026, 6, 11, 5), 5),      // di luar rentang
  ];

  it('minusEnabled: total = penambah − pengurang, REPENT penambah', () => {
    const r = sumPeriod(logs, start, end, true);
    expect(r.plus).toBe(2 + 3 + 1);  // 6
    expect(r.minus).toBe(2);
    expect(r.total).toBe(4);
    expect(r.count).toBe(4);
  });

  it('minus dimatikan: catatan MINUS seolah tidak ada', () => {
    const r = sumPeriod(logs, start, end, false);
    expect(r.plus).toBe(6);
    expect(r.minus).toBe(0);
    expect(r.total).toBe(6);
    expect(r.count).toBe(3);
  });

  it('weight disnapshot per catatan (quantity × weight)', () => {
    const r = sumPeriod([plus(at(2026, 6, 10), 2.5, 4)], start, end, true);
    expect(r.plus).toBe(10);
  });
});

describe('rentang periode', () => {
  it('dayRange mencakup tepat satu hari', () => {
    const { start, end } = dayRange(at(2026, 3, 15));
    expect(end.getTime() - start.getTime()).toBe(24 * 3600 * 1000);
    expect(start.getHours()).toBe(0);
  });
  it('weekRange mulai Senin', () => {
    // Rabu 10 Jun 2026 → Senin 8 Jun
    const { start, end } = weekRange(at(2026, 6, 10));
    expect(start.getDay()).toBe(1);
    expect(start.getDate()).toBe(8);
    expect(end.getTime() - start.getTime()).toBe(7 * 24 * 3600 * 1000);
  });
  it('monthRange & yearRange', () => {
    const m = monthRange(at(2026, 6, 28));
    expect(m.start.getDate()).toBe(1);
    expect(m.end.getMonth()).toBe(6); // Juli (0-based 6)
    const y = yearRange(at(2026, 6, 15));
    expect(y.end.getFullYear()).toBe(2027);
  });
});

describe('currentStreak', () => {
  const today = at(2026, 6, 10, 20);
  it('hari berurutan mundur dari hari ini', () => {
    const logs = [plus(at(2026, 6, 10, 5)), plus(at(2026, 6, 9)), plus(at(2026, 6, 8))];
    expect(currentStreak(logs, today)).toBe(3);
  });
  it('hari ini belum mencatat tidak memutus streak', () => {
    const logs = [plus(at(2026, 6, 9)), plus(at(2026, 6, 8))];
    expect(currentStreak(logs, today)).toBe(2);
  });
  it('bolong kemarin = streak 0 walau hari ini mencatat nanti tidak dihitung', () => {
    const logs = [plus(at(2026, 6, 7)), plus(at(2026, 6, 5))];
    expect(currentStreak(logs, today)).toBe(0);
  });
  it('MINUS tidak membuat maupun memutus streak', () => {
    const logs = [minus(at(2026, 6, 10)), minus(at(2026, 6, 9)), plus(at(2026, 6, 9)), plus(at(2026, 6, 8))];
    expect(currentStreak(logs, today)).toBe(2);
  });
  it('REPENT membuat hari terhitung', () => {
    const logs = [repent(at(2026, 6, 9)), repent(at(2026, 6, 8))];
    expect(currentStreak(logs, today)).toBe(2);
  });
});

describe('unlockedBadges', () => {
  it('tidak ada lencana di bawah 7 hari', () => {
    expect(unlockedBadges(6)).toHaveLength(0);
  });
  it('bertingkat', () => {
    expect(unlockedBadges(7).map((b) => b.key)).toEqual(['istiqamah-7']);
    expect(unlockedBadges(100).map((b) => b.key)).toEqual(['istiqamah-7', 'istiqamah-30', 'istiqamah-100']);
    expect(unlockedBadges(400)).toHaveLength(4);
  });
});
