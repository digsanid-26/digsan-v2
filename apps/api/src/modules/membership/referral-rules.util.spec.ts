import { isQualified, fraudFlags, blockedByFraud, referralCodeFromId, QUALIFY_DAYS } from './referral-rules.util';

const day = 24 * 3600_000;
const now = new Date('2026-12-30T00:00:00Z');

function base(overrides: Partial<Parameters<typeof isQualified>[0]> = {}) {
  return {
    referredCreatedAt: new Date(now.getTime() - 40 * day), // 40 hari lalu
    referredLastLoginAt: new Date(now.getTime() - 2 * day), // aktif baru-baru ini
    referredStatus: 'ACTIVE',
    referredClaimed: true,
    emailVerified: true,
    ...overrides,
  };
}

describe('referral-rules.util', () => {
  it('akun aktif berumur 40 hari dengan login baru → qualified', () => {
    expect(isQualified(base(), now)).toBe(true);
  });

  it('belum 30 hari → belum qualified', () => {
    expect(isQualified(base({ referredCreatedAt: new Date(now.getTime() - 29 * day) }), now)).toBe(false);
  });

  it('pas 30 hari + aktif → qualified', () => {
    expect(isQualified(base({ referredCreatedAt: new Date(now.getTime() - QUALIFY_DAYS * day) }), now)).toBe(true);
  });

  it('berumur cukup tapi tidak pernah login → tidak qualified', () => {
    expect(isQualified(base({ referredLastLoginAt: null }), now)).toBe(false);
  });

  it('login terakhir lebih dari 30 hari lalu → tidak qualified (akun bodong)', () => {
    expect(isQualified(base({ referredLastLoginAt: new Date(now.getTime() - 31 * day) }), now)).toBe(false);
  });

  it('early-access belum diklaim tidak pernah dihitung', () => {
    expect(isQualified(base({ referredStatus: 'EARLY_ACCESS', referredClaimed: false }), now)).toBe(false);
  });

  it('early-access yang sudah diklaim dan aktif → dihitung normal', () => {
    expect(isQualified(base({ referredStatus: 'ACTIVE', referredClaimed: true }), now)).toBe(true);
  });

  it('email belum terverifikasi → tidak qualified', () => {
    expect(isQualified(base({ emailVerified: false }), now)).toBe(false);
  });

  it('fraud: self-referral memblokir otomatis; same-ip/device hanya menandai', () => {
    expect(fraudFlags({ selfReferral: true, sameIpAsReferrer: true, sameDeviceAsReferrer: false }))
      .toEqual(['self-referral', 'same-ip']);
    expect(blockedByFraud(['self-referral'])).toBe(true);
    expect(blockedByFraud(['same-ip'])).toBe(false); // satu rumah satu WiFi itu nyata
    expect(blockedByFraud([])).toBe(false);
  });

  it('kode referal: stabil, 8 karakter, alfabet anti-ambigu', () => {
    const a = referralCodeFromId('user-abc-123');
    expect(a).toBe(referralCodeFromId('user-abc-123'));
    expect(a).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    expect(a).not.toBe(referralCodeFromId('user-xyz-999'));
  });
});
