import { APP_DEFS, canDisable, isKnownApp, mergePreferences } from './app-preference.util';

/**
 * AKUN-05 — uji aturan aktif/nonaktif aplikasi.
 * Invariant: tree tidak pernah dapat dimatikan; default aktif;
 * preferensi curang (tree nonaktif tertulis manual) diabaikan.
 */
describe('app-preference.util — aktif/nonaktif aplikasi', () => {
  it('tree terkunci dan tidak dapat dimatikan', () => {
    expect(canDisable('tree')).toBe(false);
    expect(APP_DEFS.find((a) => a.key === 'tree')?.locked).toBe(true);
  });

  it('ibadah BOLEH dimatikan (keputusan pemilik produk)', () => {
    expect(canDisable('ibadah')).toBe(true);
  });

  it('aplikasi lain dapat dimatikan; kunci tak dikenal tidak valid', () => {
    expect(canDisable('market')).toBe(true);
    expect(canDisable('ziarah')).toBe(true);
    expect(isKnownApp('tidak-ada')).toBe(false);
    expect(canDisable('tidak-ada')).toBe(false);
  });

  it('tanpa preferensi tersimpan: semua aktif', () => {
    const merged = mergePreferences([]);
    expect(merged.every((a) => a.enabled)).toBe(true);
  });

  it('preferensi nonaktif diterapkan ke aplikasi biasa', () => {
    const merged = mergePreferences([{ appKey: 'market', enabled: false }]);
    expect(merged.find((a) => a.key === 'market')?.enabled).toBe(false);
    expect(merged.find((a) => a.key === 'chat')?.enabled).toBe(true);
  });

  it('tree nonaktif tertulis manual pun diabaikan — tetap aktif', () => {
    const merged = mergePreferences([{ appKey: 'tree', enabled: false }]);
    expect(merged.find((a) => a.key === 'tree')?.enabled).toBe(true);
  });

  it('seluruh kunci aplikasi unik', () => {
    const keys = APP_DEFS.map((a) => a.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
