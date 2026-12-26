/**
 * KP-10 — Mesin SHU murni. Tidak ada I/O, tidak ada tanggal "sekarang" —
 * seluruh masukan lewat parameter sehingga perhitungan dapat direproduksi
 * persis dari snapshot, kapan pun, oleh siapa pun.
 *
 * Ruh koperasi yang dijaga di sini:
 *  - SHU bukan dividen saham: dibagi menurut JASA (modal dan anggota),
 *    dengan parameter yang diputuskan RAT — bukan hardcode.
 *  - Total yang dibagikan ke anggota TIDAK PERNAH melebihi SHU yang
 *    diputuskan — pembulatan selalu ke bawah lalu sisa sen didistribusikan
 *    terbesar-sisa, sehingga jumlah akhir persis sama, tidak lebih.
 *  - Cadangan dan dana-dana (pengurus/pendidikan/sosial) bukan milik
 *    anggota perorangan — dihitung tetapi tidak didistribusikan.
 */

export interface ShuParams {
  /** Persentase untuk cadangan koperasi (tidak dibagikan). */
  cadangan: number;
  /** Persentase jasa modal — dibagi pro-rata simpanan pokok+wajib anggota. */
  jasaModal: number;
  /** Persentase jasa anggota — dibagi pro-rata partisipasi/usaha anggota. */
  jasaAnggota: number;
  /** Dana pengurus, pendidikan, sosial (tidak dibagikan ke anggota). */
  pengurus: number;
  pendidikan: number;
  sosial: number;
}

/** Baku awal menunggu keputusan AD/RAT — lazim koperasi Indonesia. */
export const DEFAULT_SHU_PARAMS: ShuParams = {
  cadangan: 25,
  jasaModal: 30,
  jasaAnggota: 30,
  pengurus: 5,
  pendidikan: 5,
  sosial: 5,
};

export function validateShuParams(p: Partial<ShuParams>): { ok: boolean; error?: string; params?: ShuParams } {
  const merged: ShuParams = { ...DEFAULT_SHU_PARAMS, ...p };
  const keys: (keyof ShuParams)[] = ['cadangan', 'jasaModal', 'jasaAnggota', 'pengurus', 'pendidikan', 'sosial'];
  for (const k of keys) {
    const v = merged[k];
    if (typeof v !== 'number' || !isFinite(v) || v < 0 || v > 100) {
      return { ok: false, error: `Persentase ${k} harus bilangan 0–100.` };
    }
  }
  const sum = keys.reduce((s, k) => s + merged[k], 0);
  if (Math.abs(sum - 100) > 1e-9) {
    return {
      ok: false,
      error: `Jumlah seluruh persentase harus tepat 100% — saat ini ${+sum.toFixed(2)}%. Rumus pembagian SHU adalah keputusan RAT yang utuh, bukan sepotong-sepotong.`,
    };
  }
  return { ok: true, params: merged };
}

/** Masukan per anggota — dihimpun service dari pembukuan, dibekukan dalam snapshot. */
export interface ShuMemberInput {
  memberId: string;
  /** Jasa modal: total simpanan pokok + wajib terkonfirmasi (rupiah). */
  modal: number;
  /** Jasa anggota: ukuran partisipasi anggota (rupiah aktivitas ekonomi tercatat). */
  usaha: number;
}

export interface ShuMemberOutput {
  memberId: string;
  jasaModal: number;
  jasaAnggota: number;
  total: number;
}

export interface ShuResult {
  /** Rincian alokasi menurut rumus (rupiah, pembulatan ke bawah). */
  alokasi: Record<keyof ShuParams, number>;
  /** Bagian yang dibagikan ke anggota perorangan. */
  distribusi: ShuMemberOutput[];
  /** Total persis yang dibagikan — dijamin = jasaModal + jasaAnggota alokasi, tidak lebih. */
  totalDibagikan: number;
  /** Bagian yang ditahan koperasi (cadangan + dana-dana). */
  totalDitahan: number;
}

/**
 * Pembagian terbesar-sisa dalam satuan sen integer: jumlah keluaran
 * persis sama dengan masukan — tidak pernah lebih, tidak pernah hilang.
 */
export function distributeExact(totalCents: number, weights: number[]): number[] {
  if (totalCents < 0 || !Number.isInteger(totalCents)) throw new Error('totalCents harus integer non-negatif');
  const n = weights.length;
  const out = new Array<number>(n).fill(0);
  const sumW = weights.reduce((s, w) => s + (w > 0 ? w : 0), 0);
  if (totalCents === 0 || sumW <= 0 || n === 0) return out;

  const exact = weights.map((w) => (w > 0 ? (w / sumW) * totalCents : 0));
  const floors = exact.map((x) => Math.floor(x));
  let remainder = totalCents - floors.reduce((s, x) => s + x, 0);
  // terbesar-sisa: sen sisa diberikan ke bagian pecahan terbesar lebih dulu
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (remainder <= 0) break;
    if (weights[i] > 0) {
      floors[i] += 1;
      remainder -= 1;
    }
  }
  return floors;
}

const toCents = (rupiah: number) => Math.round(rupiah * 100);
const toRupiah = (cents: number) => cents / 100;

/**
 * Hitung pembagian SHU tahunan. Murni: masukan sama → keluaran sama,
 * selamanya — inilah yang membuat pembagian dapat dipertanggungjawabkan
 * publik maupun hukum.
 */
export function computeShu(totalShu: number, params: ShuParams, members: ShuMemberInput[]): ShuResult {
  if (!(totalShu >= 0) || !isFinite(totalShu)) throw new Error('totalShu tidak valid');

  const alokasiCents: Record<keyof ShuParams, number> = {
    cadangan: 0, jasaModal: 0, jasaAnggota: 0, pengurus: 0, pendidikan: 0, sosial: 0,
  };
  const totalCents = toCents(totalShu);
  const keys: (keyof ShuParams)[] = ['cadangan', 'jasaModal', 'jasaAnggota', 'pengurus', 'pendidikan', 'sosial'];
  // alokasi exact per kunci dengan terbesar-sisa agar jumlah persis totalShu
  const allocShares = distributeExact(totalCents, keys.map((k) => params[k]));
  keys.forEach((k, i) => { alokasiCents[k] = allocShares[i]; });

  const modalPool = alokasiCents.jasaModal;
  const usahaPool = alokasiCents.jasaAnggota;

  const modalWeights = members.map((m) => Math.max(0, m.modal));
  const usahaWeights = members.map((m) => Math.max(0, m.usaha));
  const modalCents = distributeExact(modalPool, modalWeights);
  const usahaCents = distributeExact(usahaPool, usahaWeights);

  const distribusi: ShuMemberOutput[] = members.map((m, i) => ({
    memberId: m.memberId,
    jasaModal: toRupiah(modalCents[i]),
    jasaAnggota: toRupiah(usahaCents[i]),
    total: toRupiah(modalCents[i] + usahaCents[i]),
  })).filter((d) => d.total > 0);

  const totalDibagikanCents = distribusi.reduce((s, d) => s + toCents(d.total), 0);
  const alokasi = Object.fromEntries(keys.map((k) => [k, toRupiah(alokasiCents[k])])) as Record<keyof ShuParams, number>;
  return {
    alokasi,
    distribusi,
    totalDibagikan: toRupiah(totalDibagikanCents),
    totalDitahan: toRupiah(totalCents - totalDibagikanCents),
  };
}

/**
 * KP-11 — Distribusi bagi hasil syirkah satu periode. Murni: tiap penyerta
 * aktif menerima nisbah% dari hasil, pembulatan terbesar-sisa sehingga
 * jumlah yang dibagikan tidak pernah melebihi bagian penyerta.
 */
export function computeProfitDistribution(
  amount: number,
  penyerta: { memberId: string; nisbahPercent: number }[],
): { memberId: string; amount: number }[] {
  if (!(amount > 0)) throw new Error('hasil yang dibagikan harus lebih dari nol');
  const totalCents = toCents(amount);
  // bagian tiap penyerta dalam sen, exact per nisbah lalu dibulatkan terbesar-sisa
  // terhadap TOTAL hasil — sisa (bagian koperasi) tidak ikut dibagikan.
  const sharesExact = penyerta.map((p) => (p.nisbahPercent / 100) * totalCents);
  const floors = sharesExact.map((x) => Math.floor(x));
  // penyerta tidak pernah menerima lebih dari bagian nisbahnya — cukup floor;
  // sen sisa memang milik koperasi, tidak dibulatkan ke atas.
  return penyerta
    .map((p, i) => ({ memberId: p.memberId, amount: toRupiah(floors[i]) }))
    .filter((d) => d.amount > 0);
}

/** Validasi laporan hasil unit. */
export function validateProfitReport(input: { period?: string; amount?: number; note?: string }): { ok: boolean; error?: string } {
  if (!input.period?.trim() || !/^\d{4}(-(Q[1-4]|S[12]))?$/.test(input.period.trim())) {
    return { ok: false, error: 'Periode wajib jelas, mis. 2026-Q1 atau 2026 — laporan tanpa periode tidak dapat diaudit.' };
  }
  if (!(input.amount != null && input.amount > 0)) {
    return { ok: false, error: 'Hasil yang dibagikan harus lebih dari nol.' };
  }
  if (!input.note?.trim() || input.note.trim().length < 15) {
    return { ok: false, error: 'Laporan hasil wajib bercatatan memadai (minimal 15 huruf) — penyerta berhak memahami asal angkanya.' };
  }
  return { ok: true };
}
