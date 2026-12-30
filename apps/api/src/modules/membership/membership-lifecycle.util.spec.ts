import { lifecycleAction, mayTransition, extendExpiry, addDays, GRACE_DAYS } from './membership-lifecycle.util';

const day = (n: number) => new Date(Date.UTC(2026, 0, n));

describe('membership-lifecycle.util', () => {
  it('tier gratis (tanpa expiresAt) tidak pernah kedaluwarsa', () => {
    expect(lifecycleAction({ status: 'ACTIVE', expiresAt: null, graceEndsAt: null }, day(365)).kind).toBe('none');
  });

  it('belum jatuh tempo → tidak ada aksi', () => {
    expect(lifecycleAction({ status: 'ACTIVE', expiresAt: day(10), graceEndsAt: null }, day(9)).kind).toBe('none');
  });

  it('lewat expiresAt → masuk masa tenggang 7 hari', () => {
    const a = lifecycleAction({ status: 'ACTIVE', expiresAt: day(10), graceEndsAt: null }, day(10));
    expect(a.kind).toBe('enter-grace');
    if (a.kind === 'enter-grace') expect(a.graceEndsAt).toEqual(addDays(day(10), GRACE_DAYS));
  });

  it('dalam masa tenggang → belum expire', () => {
    const row = { status: 'GRACE' as const, expiresAt: day(10), graceEndsAt: day(17) };
    expect(lifecycleAction(row, day(16)).kind).toBe('none');
  });

  it('habis tenggang → expire', () => {
    const row = { status: 'GRACE' as const, expiresAt: day(10), graceEndsAt: day(17) };
    expect(lifecycleAction(row, day(17)).kind).toBe('expire');
  });

  it('idempoten: EXPIRED/REVOKED tidak berubah lagi', () => {
    const row = { status: 'EXPIRED' as const, expiresAt: day(1), graceEndsAt: day(8) };
    expect(lifecycleAction(row, day(100)).kind).toBe('none');
    expect(lifecycleAction({ ...row, status: 'REVOKED' as const }, day(100)).kind).toBe('none');
  });

  it('graceEndsAt null di baris GRACE dihitung dari expiresAt', () => {
    const row = { status: 'GRACE' as const, expiresAt: day(10), graceEndsAt: null };
    expect(lifecycleAction(row, day(16)).kind).toBe('none');
    expect(lifecycleAction(row, day(17)).kind).toBe('expire');
  });

  it('transisi: naik tier selalu boleh; turun hanya kedaluwarsa/pencabutan/admin', () => {
    expect(mayTransition(0, 3, 'bayar')).toBe(true);
    expect(mayTransition(2, 1, 'kpi-turun')).toBe(false);
    expect(mayTransition(2, 1, 'kedaluwarsa')).toBe(true);
    expect(mayTransition(2, 1, 'admin')).toBe(true);
    expect(mayTransition(3, 0, 'pencabutan')).toBe(true);
  });

  it('perpanjangan menumpuk dari sisa masa aktif, bukan dari sekarang', () => {
    const now = day(5);
    const current = day(20); // masih aktif 15 hari
    const out = extendExpiry(current, now, 1);
    expect(out.getTime()).toBeGreaterThan(addDays(now, 28).getTime()); // ≈ 20 jan + 1 bulan
    // sudah kedaluwarsa → mulai dari sekarang
    const fresh = extendExpiry(day(1), now, 1);
    expect(fresh.getUTCMonth()).toBe(1); // feb
  });
});
