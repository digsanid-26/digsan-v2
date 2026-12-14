import { anonymizedUserData, deletionBlockers, DELETE_CONFIRM_PHRASE } from './account-deletion.util';

const ok = { status: 'ACTIVE', hasPassword: true, passwordValid: true, confirmText: DELETE_CONFIRM_PHRASE, activeOrderCount: 0 };

describe('deletionBlockers', () => {
  it('allows a confirmed deletion with the right password', () => {
    expect(deletionBlockers(ok)).toEqual([]);
  });

  it('accepts the phrase case-insensitively with surrounding spaces', () => {
    expect(deletionBlockers({ ...ok, confirmText: '  hapus akun saya ' })).toEqual([]);
  });

  it('requires the confirmation phrase', () => {
    expect(deletionBlockers({ ...ok, confirmText: 'hapus' })).toContain('CONFIRM_PHRASE');
    expect(deletionBlockers({ ...ok, confirmText: undefined })).toContain('CONFIRM_PHRASE');
  });

  it('requires a valid password when the account has one', () => {
    expect(deletionBlockers({ ...ok, passwordValid: false })).toContain('PASSWORD_REQUIRED');
    expect(deletionBlockers({ ...ok, passwordValid: null })).toContain('PASSWORD_REQUIRED');
  });

  it('does not ask a Google-only account for a password', () => {
    expect(deletionBlockers({ ...ok, hasPassword: false, passwordValid: null })).toEqual([]);
  });

  it('blocks while job orders are still open', () => {
    expect(deletionBlockers({ ...ok, activeOrderCount: 2 })).toEqual(['ACTIVE_ORDERS']);
  });

  it('reports every blocker at once', () => {
    expect(deletionBlockers({ ...ok, passwordValid: false, confirmText: '', activeOrderCount: 1 }))
      .toEqual(['CONFIRM_PHRASE', 'PASSWORD_REQUIRED', 'ACTIVE_ORDERS']);
  });

  it('short-circuits an already deleted account', () => {
    expect(deletionBlockers({ ...ok, status: 'DELETED' })).toEqual(['ALREADY_DELETED']);
  });
});

describe('anonymizedUserData', () => {
  it('removes every identifying and login field', () => {
    const d = anonymizedUserData('u1');
    expect(d.email).toBe('deleted+u1@deleted.digsan.id');
    expect(d.status).toBe('DELETED');
    for (const k of ['phone', 'passwordHash', 'username', 'avatar', 'bio', 'birthDate', 'birthPlace', 'googleId', 'emailVerified', 'phoneVerified'] as const) {
      expect(d[k]).toBeNull();
    }
  });

  it('produces unique emails per user', () => {
    expect(anonymizedUserData('a').email).not.toBe(anonymizedUserData('b').email);
  });
});
