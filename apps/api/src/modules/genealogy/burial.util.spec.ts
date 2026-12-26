import { decide, type Actor, type PersonContext } from './permissions.util';
import { burialConflicts, diffBurial, generateCode, isValidCodeShape, pickEditable, validateBurial, CODE_LENGTH } from './burial.util';

const actor = (id: string, roles: string[] = []): Actor => ({ userId: id, roles });

function ctx(over: Partial<PersonContext> = {}): PersonContext {
  return {
    personId: 'p1',
    accountUserId: null,
    accountStatus: null,
    accountCreatedById: null,
    vitalStatus: 'DECEASED',
    mergedIntoId: null,
    stewards: [{ userId: 'u-steward', role: 'PRIMARY' }],
    actorHasConsent: false,
    inActorFamily: false,
    isPlaceholder: false,
    kinshipToActor: null,
    ...over,
  };
}

describe('PS-02 decide() burial.edit / burial.qr', () => {
  it('orang hidup → DENY walau pengelola', () => {
    const r = decide(actor('u-steward'), 'burial.edit', ctx({ vitalStatus: 'LIVING' }));
    expect(r.decision).toBe('DENY');
  });

  it('placeholder → DENY', () => {
    expect(decide(actor('u-steward'), 'burial.edit', ctx({ isPlaceholder: true })).decision).toBe('DENY');
  });

  it('tombstone (merged) → DENY', () => {
    expect(decide(actor('u-steward'), 'burial.edit', ctx({ mergedIntoId: 'x' })).decision).toBe('DENY');
  });

  it('pengelola → DIRECT', () => {
    expect(decide(actor('u-steward'), 'burial.edit', ctx()).decision).toBe('DIRECT');
    expect(decide(actor('u-steward'), 'burial.qr', ctx()).decision).toBe('DIRECT');
  });

  it.each(['PARTNER', 'CHILD', 'PARENT', 'SIBLING_FULL'])('kerabat terdekat %s → DIRECT', (code) => {
    expect(decide(actor('u-anak'), 'burial.edit', ctx({ kinshipToActor: code })).decision).toBe('DIRECT');
    expect(decide(actor('u-anak'), 'burial.qr', ctx({ kinshipToActor: code })).decision).toBe('DIRECT');
  });

  it('saudara seayah (bukan kandung) → PROPOSAL, bukan DIRECT', () => {
    expect(decide(actor('u-tiri'), 'burial.edit', ctx({ kinshipToActor: 'SIBLING_HALF' })).decision).toBe('PROPOSAL');
  });

  it('cucu → PROPOSAL untuk edit, DENY untuk qr', () => {
    expect(decide(actor('u-cucu'), 'burial.edit', ctx({ kinshipToActor: 'DESCENDANT' })).decision).toBe('PROPOSAL');
    expect(decide(actor('u-cucu'), 'burial.qr', ctx({ kinshipToActor: 'DESCENDANT' })).decision).toBe('DENY');
  });

  it('kerabat dalam lingkup keluarga (tanpa kode kinship) → PROPOSAL', () => {
    expect(decide(actor('u-fam'), 'burial.edit', ctx({ inActorFamily: true })).decision).toBe('PROPOSAL');
  });

  it('orang luar → DENY', () => {
    expect(decide(actor('u-luar'), 'burial.edit', ctx()).decision).toBe('DENY');
    expect(decide(actor('u-luar'), 'burial.qr', ctx()).decision).toBe('DENY');
  });

  it('wali early access → DIRECT', () => {
    expect(decide(actor('u-wali'), 'burial.edit', ctx({ accountUserId: 'acc', accountStatus: 'EARLY_ACCESS', accountCreatedById: 'u-wali' })).decision).toBe('DIRECT');
  });
});

describe('PS-01 validateBurial', () => {
  it('input sah minimal lolos', () => {
    expect(validateBurial({ cemeteryName: 'TPU Karet Bivak' })).toEqual([]);
  });

  it('koordinat sah lolos, bersama-sama', () => {
    expect(validateBurial({ latitude: -6.123456, longitude: 106.654321 })).toEqual([]);
  });

  it('lintang tanpa bujur ditolak', () => {
    expect(validateBurial({ latitude: -6.1 }).join()).toMatch(/bersama/);
  });

  it('lintang di luar rentang ditolak', () => {
    expect(validateBurial({ latitude: 91, longitude: 0 }).join()).toMatch(/Lintang tidak sah/);
    expect(validateBurial({ latitude: 0, longitude: 181 }).join()).toMatch(/Bujur tidak sah/);
  });

  it('lebih dari 6 desimal ditolak', () => {
    expect(validateBurial({ latitude: -6.1234567, longitude: 106.1 }).join()).toMatch(/6 angka desimal/);
  });

  it('teks terlalu panjang ditolak', () => {
    expect(validateBurial({ epitaph: 'x'.repeat(501) }).join()).toMatch(/epitaph maksimal 500/);
    expect(validateBurial({ cemeteryName: 'x'.repeat(121) }).join()).toMatch(/cemeteryName/);
  });

  it('enum tidak dikenal ditolak', () => {
    expect(validateBurial({ placeKind: 'LANGIT' }).join()).toMatch(/Jenis tempat/);
    expect(validateBurial({ prayerPreset: 'ATEIS' }).join()).toMatch(/Preset doa/);
    expect(validateBurial({ locationVisibility: 'RAHASIA' }).join()).toMatch(/Visibilitas/);
  });

  it('tanggal pemakaman masa depan ditolak', () => {
    expect(validateBurial({ burialDate: new Date(Date.now() + 30 * 86_400_000).toISOString() }).join()).toMatch(/masa depan/);
  });

  it('akurasi tidak sah ditolak', () => {
    expect(validateBurial({ accuracyM: -5 }).join()).toMatch(/Akurasi/);
  });
});

describe('PS-03 pickEditable/diffBurial', () => {
  it('memetik hanya field yang dapat disunting dan menormalkan string kosong', () => {
    const out = pickEditable({ cemeteryName: 'TPU', epitaph: '  ', latitude: -6.1, hacker: 'x' } as never);
    expect(out).toEqual({ cemeteryName: 'TPU', epitaph: null, latitude: -6.1 });
    expect('hacker' in out).toBe(false);
  });

  it('diff hanya memuat field berubah', () => {
    const d = diffBurial({ cemeteryName: 'TPU Lama', block: 'A' }, { cemeteryName: 'TPU Baru', block: 'A' });
    expect(Object.keys(d)).toEqual(['cemeteryName']);
    expect(d.cemeteryName).toEqual({ from: 'TPU Lama', to: 'TPU Baru' });
  });
});

describe('PS-02 burialConflicts (penyaringan sengketa)', () => {
  const rev = (actorId: string, fields: Record<string, unknown>, daysAgo = 1): never => ({
    actorId,
    createdAt: new Date(Date.now() - daysAgo * 86_400_000),
    fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { from: null, to: v }])),
  }) as never;

  it('nilai beda dari pengelola lain dalam 30 hari → konflik', () => {
    const changes = { cemeteryName: { from: 'A', to: 'C' } };
    const out = burialConflicts(changes, [rev('u-lain', { cemeteryName: 'B' })], 'u-saya', new Set(['u-lain']));
    expect(out.has('cemeteryName')).toBe(true);
    expect(out.get('cemeteryName')!.value).toBe('B');
  });

  it('nilai sama → bukan konflik', () => {
    const changes = { cemeteryName: { from: 'A', to: 'B' } };
    expect(burialConflicts(changes, [rev('u-lain', { cemeteryName: 'B' })], 'u-saya', new Set(['u-lain'])).size).toBe(0);
  });

  it('tulisan sendiri tidak pernah konflik', () => {
    const changes = { cemeteryName: { from: 'A', to: 'C' } };
    expect(burialConflicts(changes, [rev('u-saya', { cemeteryName: 'B' })], 'u-saya', new Set(['u-saya'])).size).toBe(0);
  });

  it('revisi lebih tua dari 30 hari tidak dianggap', () => {
    const changes = { cemeteryName: { from: 'A', to: 'C' } };
    expect(burialConflicts(changes, [rev('u-lain', { cemeteryName: 'B' }, 31)], 'u-saya', new Set(['u-lain'])).size).toBe(0);
  });

  it('penulis bukan pengelola tidak membekukan', () => {
    const changes = { cemeteryName: { from: 'A', to: 'C' } };
    expect(burialConflicts(changes, [rev('u-bukan', { cemeteryName: 'B' })], 'u-saya', new Set(['u-lain'])).size).toBe(0);
  });
});

describe('PS-07 generator kode publik', () => {
  it('bentuk kode sah: 8 karakter alfabet tanpa ambigu', () => {
    const code = generateCode((n) => Math.floor(Math.random() * n));
    expect(code.length).toBe(CODE_LENGTH);
    expect(isValidCodeShape(code)).toBe(true);
    expect(isValidCodeShape('K7MQ2XR0')).toBe(false); // 0 tidak ada di alfabet
    expect(isValidCodeShape('K7MQ2XRA9')).toBe(false); // panjang salah
    expect(isValidCodeShape('k7mq2xra')).toBe(false); // huruf kecil
  });

  it('seribu kode tidak menabrak bentuk dan nyaris semuanya unik', () => {
    const set = new Set(Array.from({ length: 1000 }, () => generateCode((n) => Math.floor(Math.random() * n))));
    expect(set.size).toBeGreaterThan(990);
  });
});
