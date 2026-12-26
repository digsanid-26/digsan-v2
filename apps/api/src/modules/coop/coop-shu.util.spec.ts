import {
  computeShu, computeProfitDistribution, distributeExact, validateProfitReport, validateShuParams,
  DEFAULT_SHU_PARAMS,
} from './coop-shu.util';

describe('KP-10 — mesin SHU murni', () => {
  it('parameter harus berjumlah tepat 100% — rumus RAT yang utuh', () => {
    expect(validateShuParams(DEFAULT_SHU_PARAMS).ok).toBe(true);
    expect(validateShuParams({ cadangan: 25, jasaModal: 30, jasaAnggota: 30, pengurus: 5, pendidikan: 5, sosial: 4 }).ok).toBe(false);
    expect(validateShuParams({ cadangan: -1 }).ok).toBe(false);
    expect(validateShuParams({ jasaModal: 101 }).ok).toBe(false);
  });

  it('terbesar-sisa: jumlah keluaran persis sama dengan masukan', () => {
    for (const [total, weights] of [
      [100, [1, 1, 1]],
      [101, [1, 1, 1]],
      [1000000, [7, 3, 0, 11]],
      [1, [1, 1, 1]],
      [0, [5, 5]],
    ] as const) {
      const out = distributeExact(total, [...weights]);
      expect(out.reduce((s, x) => s + x, 0)).toBe(total);
      // bobot nol tidak pernah menerima
      weights.forEach((w, i) => { if (w <= 0) expect(out[i]).toBe(0); });
    }
  });

  it('reproduksi dari snapshot: masukan sama menghasilkan pembagian sama persis', () => {
    const members = [
      { memberId: 'a', modal: 1000000, usaha: 500000 },
      { memberId: 'b', modal: 3000000, usaha: 1500000 },
      { memberId: 'c', modal: 500000, usaha: 2000000 },
    ];
    const r1 = computeShu(100000000, DEFAULT_SHU_PARAMS, members);
    const r2 = computeShu(100000000, DEFAULT_SHU_PARAMS, members);
    expect(r1).toEqual(r2);
  });

  it('total dibagikan tidak pernah melebihi SHU; cadangan+dana ditahan', () => {
    const members = [
      { memberId: 'a', modal: 1000000, usaha: 500000 },
      { memberId: 'b', modal: 2000000, usaha: 500000 },
    ];
    const r = computeShu(99999999.99, DEFAULT_SHU_PARAMS, members);
    expect(r.totalDibagikan).toBeLessThanOrEqual(99999999.99);
    expect(r.totalDibagikan + r.totalDitahan).toBeCloseTo(99999999.99, 2);
    // alokasi persis menjumlah ke total
    const allocSum = Object.values(r.alokasi).reduce((s, x) => s + x, 0);
    expect(allocSum).toBeCloseTo(99999999.99, 2);
  });

  it('jasa modal pro-rata simpanan; jasa anggota pro-rata partisipasi', () => {
    const members = [
      { memberId: 'besar', modal: 3000000, usaha: 0 },
      { memberId: 'kecil', modal: 1000000, usaha: 0 },
    ];
    const r = computeShu(40000000, { cadangan: 0, jasaModal: 100, jasaAnggota: 0, pengurus: 0, pendidikan: 0, sosial: 0 }, members);
    const besar = r.distribusi.find((d) => d.memberId === 'besar')!;
    const kecil = r.distribusi.find((d) => d.memberId === 'kecil')!;
    expect(besar.jasaModal / kecil.jasaModal).toBeCloseTo(3, 1);
  });

  it('anggota tanpa jasa apa pun tidak menerima SHU', () => {
    const r = computeShu(10000000, DEFAULT_SHU_PARAMS, [
      { memberId: 'aktif', modal: 1000000, usaha: 1000000 },
      { memberId: 'pasif', modal: 0, usaha: 0 },
    ]);
    expect(r.distribusi.find((d) => d.memberId === 'pasif')).toBeUndefined();
  });

  it('SHU nol menghasilkan distribusi kosong tanpa galat', () => {
    const r = computeShu(0, DEFAULT_SHU_PARAMS, [{ memberId: 'a', modal: 100, usaha: 100 }]);
    expect(r.distribusi).toEqual([]);
    expect(r.totalDibagikan).toBe(0);
  });
});

describe('KP-11 — distribusi bagi hasil syirkah (aturan murni)', () => {
  it('tiap penyerta menerima persis nisbahnya — tidak pernah lebih', () => {
    const out = computeProfitDistribution(10000000, [
      { memberId: 'x', nisbahPercent: 40 },
      { memberId: 'y', nisbahPercent: 35 },
    ]);
    const x = out.find((d) => d.memberId === 'x')!;
    const y = out.find((d) => d.memberId === 'y')!;
    expect(x.amount).toBeLessThanOrEqual(4000000);
    expect(y.amount).toBeLessThanOrEqual(3500000);
    expect(x.amount).toBeCloseTo(4000000, 0);
  });

  it('jumlah yang dibagikan tidak pernah melebihi bagian penyerta', () => {
    const out = computeProfitDistribution(9999999.99, [
      { memberId: 'x', nisbahPercent: 33.33 },
      { memberId: 'y', nisbahPercent: 33.33 },
      { memberId: 'z', nisbahPercent: 33.34 },
    ]);
    const total = out.reduce((s, d) => s + d.amount, 0);
    expect(total).toBeLessThanOrEqual(9999999.99);
  });

  it('hasil nol/negatif ditolak', () => {
    expect(() => computeProfitDistribution(0, [{ memberId: 'x', nisbahPercent: 50 }])).toThrow();
  });

  it('laporan tanpa periode/catatan memadai ditolak — angka tanpa cerita tidak dapat diaudit', () => {
    expect(validateProfitReport({ period: '2026-Q1', amount: 1000000, note: 'Laba bersih kebun periode pertama setelah biaya operasional.' }).ok).toBe(true);
    expect(validateProfitReport({ period: '', amount: 1000000, note: 'cukup panjang sebenarnya ini catatan' }).ok).toBe(false);
    expect(validateProfitReport({ period: 'ngaco', amount: 1000000, note: 'cukup panjang sebenarnya ini catatan' }).ok).toBe(false);
    expect(validateProfitReport({ period: '2026-Q1', amount: 0, note: 'cukup panjang sebenarnya ini catatan' }).ok).toBe(false);
    expect(validateProfitReport({ period: '2026-Q1', amount: 1000000, note: 'singkat' }).ok).toBe(false);
  });
});
