import {
  fraudBlock, dealAwardKinds, pairKeyOf, PAIR_MAX_PER_WINDOW, DAILY_CAP,
} from './market-gamification.util';

describe('MK-15 anti-kecurangan gamifikasi market', () => {
  const base = { sameUser: false, sameHousehold: false, pairAwardsInWindow: 0, userAwardsToday: 0 };

  it('kesepakatan wajar antar kerabat beda rumah tidak diblokir', () => {
    expect(fraudBlock(base).blocked).toBe(false);
  });

  it('transaksi dengan diri sendiri mustahil menghasilkan poin', () => {
    expect(fraudBlock({ ...base, sameUser: true }).blocked).toBe(true);
    expect(fraudBlock({ ...base, sameUser: true }).reason).toBe('same_user');
  });

  it('serumah (pasangan/orang tua↔anak) tidak menghasilkan poin — itu memang seharusnya', () => {
    expect(fraudBlock({ ...base, sameHousehold: true }).blocked).toBe(true);
    expect(fraudBlock({ ...base, sameHousehold: true }).reason).toBe('same_household');
  });

  it('ping-pong pasangan yang sama dalam 7 hari diblokir', () => {
    const r = fraudBlock({ ...base, pairAwardsInWindow: PAIR_MAX_PER_WINDOW });
    expect(r.blocked).toBe(true);
    expect(r.reason).toBe('pair_cooldown');
  });

  it('batas harian per pengguna dijaga', () => {
    const r = fraudBlock({ ...base, userAwardsToday: DAILY_CAP });
    expect(r.blocked).toBe(true);
    expect(r.reason).toBe('daily_cap');
  });

  it('deal_done melekat pada semua mode; give hanya untuk BERI', () => {
    expect(dealAwardKinds('JUAL')).toEqual({ dealDone: true, giveForOwner: false });
    expect(dealAwardKinds('PINJAM')).toEqual({ dealDone: true, giveForOwner: false });
    expect(dealAwardKinds('BERI')).toEqual({ dealDone: true, giveForOwner: true });
    expect(dealAwardKinds('TUKAR').giveForOwner).toBe(false);
  });

  it('pairKey stabil tanpa peduli urutan pihak', () => {
    expect(pairKeyOf('aaa', 'bbb')).toBe(pairKeyOf('bbb', 'aaa'));
    expect(pairKeyOf('aaa', 'bbb')).not.toBe(pairKeyOf('aaa', 'ccc'));
  });
});
