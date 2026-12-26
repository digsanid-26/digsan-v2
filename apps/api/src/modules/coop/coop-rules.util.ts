/**
 * KP-02 — Aturan murni koperasi. Tidak menyentuh DB, tidak menyentuh waktu
 * (diteruskan sebagai parameter) — dapat diuji butir demi butir.
 *
 * Pagar ruh yang tidak dapat dinegosiasikan kode:
 *  1. SATU ANGGOTA SATU SUARA — modal tidak membeli kuasa (UU 25/1992).
 *  2. Simpanan pokok dibayar SEKALI seumur keanggotaan.
 *  3. Pokok & wajib tidak dapat ditarik selama menjadi anggota — mereka adalah
 *     bukti kesungguhan, bukan tabungan. Sukarela boleh ditarik.
 *  4. Aplikasi mencatat, tidak mengalirkan dana.
 */

export type RoleGroup = 'PENDIRI' | 'PEKERJA' | 'KONSUMEN' | 'INVESTOR' | 'PENDAMPING';
export const ROLE_GROUPS: RoleGroup[] = ['PENDIRI', 'PEKERJA', 'KONSUMEN', 'INVESTOR', 'PENDAMPING'];

export type MemberStatus = 'CALON' | 'ANGGOTA' | 'BERHENTI' | 'WAFAT' | 'DITOLAK';
export type SavingKind = 'POKOK' | 'WAJIB' | 'SUKARELA';
export type Direction = 'SETOR' | 'TARIK';

// ─── Kelayakan anggota (KP-03) ───

export interface EligibilityInput {
  identityVerified: boolean; // MB-05
  declaredWni: boolean;      // pernyataan WNI — anggota primer koperasi wajib WNI
  ageYears: number | null;   // usia dewasa: koperasi adalah perbuatan hukum
}

export const MIN_MEMBER_AGE = 17; // dewasa menurut UU: 17 tahun / sudah menikah

export function checkEligibility(input: EligibilityInput): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!input.identityVerified) {
    reasons.push('Identitas belum terverifikasi — selesaikan verifikasi KTP di halaman Verifikasi.');
  }
  if (!input.declaredWni) {
    reasons.push('Anggota primer koperasi Indonesia wajib warga negara Indonesia (UU 25/1992).');
  }
  if (input.ageYears !== null && input.ageYears < MIN_MEMBER_AGE) {
    reasons.push('Keanggotaan koperasi adalah perbuatan hukum — mensyaratkan usia dewasa (≥ 17 tahun).');
  }
  return { ok: reasons.length === 0, reasons };
}

// ─── Transisi status keanggotaan ───

export type MemberAction = 'approve' | 'reject' | 'resign' | 'expel' | 'decease' | 'reapply';

/**
 * CALON  --approve--> ANGGOTA
 * CALON  --reject-->  DITOLAK
 * CALON  --reapply--> CALON (hanya dari DITOLAK — permohonan baru)
 * ANGGOTA --resign/expel--> BERHENTI
 * ANGGOTA --decease--> WAFAT — memicu alur waris (KP-12)
 */
export function nextMemberStatus(
  current: MemberStatus,
  action: MemberAction,
): { ok: true; next: MemberStatus } | { ok: false; error: string } {
  const key = `${current}:${action}`;
  const table: Record<string, MemberStatus> = {
    'CALON:approve': 'ANGGOTA',
    'CALON:reject': 'DITOLAK',
    'DITOLAK:reapply': 'CALON',
    'ANGGOTA:resign': 'BERHENTI',
    'ANGGOTA:expel': 'BERHENTI',
    'ANGGOTA:decease': 'WAFAT',
  };
  const next = table[key];
  if (!next) {
    return { ok: false, error: `Status "${current}" tidak dapat diubah lewat aksi "${action}".` };
  }
  return { ok: true, next };
}

/** Hak suara: hanya ANGGOTA, dan satu orang satu suara — tidak peduli besar simpanannya. */
export function canVote(status: MemberStatus): boolean {
  return status === 'ANGGOTA';
}

// ─── Aturan simpanan ───

export interface EntryRuleInput {
  kind: SavingKind;
  direction: Direction;
  amount: number;
  memberStatus: MemberStatus;
  /** sudah ada setoran POKOK yang dikonfirmasi/menunggu? (seumur keanggotaan) */
  hasPokok: boolean;
  /** saldo sukarela terkonfirmasi saat ini — untuk penarikan */
  sukarelaBalance: number;
}

export function validateSavingEntry(input: EntryRuleInput): { ok: boolean; error?: string } {
  if (input.memberStatus !== 'ANGGOTA') {
    return { ok: false, error: 'Hanya anggota yang dapat mencatat simpanan.' };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, error: 'Nominal harus lebih dari nol.' };
  }
  if (input.amount > 999_999_999_999) {
    return { ok: false, error: 'Nominal tidak masuk akal — periksa kembali.' };
  }

  if (input.kind === 'POKOK') {
    if (input.direction !== 'SETOR') {
      return { ok: false, error: 'Simpanan pokok tidak dapat ditarik selama menjadi anggota — ia bukti kesungguhan, bukan tabungan.' };
    }
    if (input.hasPokok) {
      return { ok: false, error: 'Simpanan pokok dibayar sekali seumur keanggotaan.' };
    }
  }

  if (input.kind === 'WAJIB' && input.direction !== 'SETOR') {
    return { ok: false, error: 'Simpanan wajib tidak dapat ditarik selama menjadi anggota.' };
  }

  if (input.direction === 'TARIK') {
    if (input.kind !== 'SUKARELA') {
      return { ok: false, error: 'Hanya simpanan sukarela yang dapat ditarik.' };
    }
    if (input.amount > input.sukarelaBalance) {
      return { ok: false, error: `Penarikan melebihi saldo sukarela terkonfirmasi (Rp ${input.sukarelaBalance.toLocaleString('id-ID')}).` };
    }
  }

  return { ok: true };
}

/** Satu simpanan wajib per bulan per anggota. */
export function isDuplicateWajib(existingPeriods: string[], period: string): boolean {
  return existingPeriods.includes(period);
}

/** Format periode wajib bulanan dari tanggal. */
export function wajibPeriod(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// ─── Kuorum RAT ───

export function quorum(totalMembers: number, present: number, requiredPercent: number): {
  ok: boolean; percent: number; required: number;
} {
  const required = Math.max(1, Math.ceil((totalMembers * requiredPercent) / 100));
  const percent = totalMembers > 0 ? (present / totalMembers) * 100 : 0;
  return { ok: present >= required, percent, required };
}

// ─── Nomor anggota ───

/** Format: KSD-<tahun>-<urut 4 digit>. Urut dihitung pemanggil dari data. */
export function formatMemberNo(year: number, seq: number): string {
  return `KSD-${year}-${String(seq).padStart(4, '0')}`;
}

// ─── Nisbah (dipakai penuh di KP-09, aturannya ditegakkan sejak awal) ───

/** Total nisbah bagi hasil per unit tidak pernah melebihi 100%. */
export function nisbahFits(existingPercent: number, addedPercent: number): boolean {
  return existingPercent + addedPercent <= 100 + 1e-9;
}
