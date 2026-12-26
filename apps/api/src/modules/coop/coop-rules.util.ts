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

// ─── KP-06 — RAT digital: resolusi & pemungutan suara ───

export const VOTE_CHOICES = ['SETUJU', 'TOLAK', 'ABSTAIN'] as const;
export type VoteChoice = (typeof VOTE_CHOICES)[number];

export function validateVoteChoice(choice: string): choice is VoteChoice {
  return (VOTE_CHOICES as readonly string[]).includes(choice);
}

export type ResolutionStatus = 'DRAF' | 'DIBUKA' | 'DITUTUP';
export type MeetingStatus = 'DIJADWALKAN' | 'BERLANGSUNG' | 'SELESAI';

/** Bolehkah suara diterima saat ini? — murni, waktu disuntikkan pemanggil. */
export function canCastVote(input: {
  resolutionStatus: ResolutionStatus;
  memberStatus: MemberStatus;
  votingClosesAt: Date | null;
  now: Date;
}): { ok: boolean; error?: string } {
  if (!canVote(input.memberStatus)) {
    return { ok: false, error: 'Hanya anggota berstatus ANGGOTA yang memiliki suara — satu anggota satu suara.' };
  }
  if (input.resolutionStatus !== 'DIBUKA') {
    return { ok: false, error: input.resolutionStatus === 'DRAF' ? 'Pemungutan suara belum dibuka pengurus.' : 'Pemungutan suara sudah ditutup — suara tidak dapat diubah.' };
  }
  if (input.votingClosesAt && input.now > input.votingClosesAt) {
    return { ok: false, error: 'Masa pemungutan suara daring sudah berakhir.' };
  }
  return { ok: true };
}

/**
 * Hasil resolusi: DITERIMA bila SETUJU > TOLAK (suara terbanyak sederhana —
 * ambang khusus seperti 2/3 untuk perubahan AD diputuskan AD, bukan di-hardcode).
 * ABSTAIN tidak ikut menentukan, tapi tetap tercatat sebagai partisipasi.
 */
export function resolutionOutcome(tally: { setuju: number; tolak: number; abstain: number }): {
  outcome: 'DITERIMA' | 'DITOLAK';
  summary: string;
} {
  const outcome = tally.setuju > tally.tolak ? 'DITERIMA' : 'DITOLAK';
  return {
    outcome,
    summary: `SETUJU ${tally.setuju} · TOLAK ${tally.tolak} · ABSTAIN ${tally.abstain}`,
  };
}

export function tallyVotes(choices: VoteChoice[]): { setuju: number; tolak: number; abstain: number } {
  const t = { setuju: 0, tolak: 0, abstain: 0 };
  for (const c of choices) {
    if (c === 'SETUJU') t.setuju++;
    else if (c === 'TOLAK') t.tolak++;
    else t.abstain++;
  }
  return t;
}

/** Transisi status rapat yang sah. */
export function nextMeetingStatus(from: MeetingStatus, action: 'open' | 'conclude'): { ok: boolean; next?: MeetingStatus; error?: string } {
  if (action === 'open') {
    if (from === 'DIJADWALKAN') return { ok: true, next: 'BERLANGSUNG' };
    return { ok: false, error: 'Hanya rapat terjadwal yang dapat dibuka.' };
  }
  if (from === 'BERLANGSUNG') return { ok: true, next: 'SELESAI' };
  return { ok: false, error: 'Hanya rapat yang sedang berlangsung yang dapat ditutup.' };
}

// ─── KP-07 — Register peran & Majelis Pelindung ───

export const COOP_ROLES = ['KETUA', 'SEKRETARIS', 'BENDAHARA', 'PENGAWAS', 'PELINDUNG'] as const;
export type CoopRoleKind = (typeof COOP_ROLES)[number];

export const PENGURUS_ROLES: CoopRoleKind[] = ['KETUA', 'SEKRETARIS', 'BENDAHARA'];

/**
 * Rangkap jabatan yang dilarang (independensi):
 *  - PENGAWAS tidak boleh merangkap pengurus — ia memeriksa mereka (UU Perkoperasian).
 *  - PELINDUNG tidak boleh memegang peran lain apa pun — veto harus bebas
 *    dari kepentingan pengelolaan, dan pelindung tanpa hak ekonomi.
 */
export function roleConflict(existing: CoopRoleKind[], incoming: CoopRoleKind): string | null {
  if (existing.includes(incoming)) return `Anggota ini sudah memegang peran ${incoming} aktif.`;
  const activePengurus = existing.some((r) => PENGURUS_ROLES.includes(r));
  if (incoming === 'PENGAWAS' && activePengurus) {
    return 'Pengawas tidak boleh merangkap pengurus — ia memeriksa mereka.';
  }
  if (PENGURUS_ROLES.includes(incoming) && existing.includes('PENGAWAS')) {
    return 'Pengurus tidak boleh merangkap pengawas — independensi pemeriksaan hilang.';
  }
  if (incoming === 'PELINDUNG' && existing.length > 0) {
    return 'Majelis Pelindung tidak boleh memegang peran lain — veto harus bebas dari kepentingan kepengurusan.';
  }
  if (existing.includes('PELINDUNG')) {
    return 'Anggota Majelis Pelindung tidak dapat diangkat ke peran lain selama masih menjabat.';
  }
  return null;
}

/** Jabatan tunggal: hanya satu pemegang aktif per saat. */
export const SINGLE_HOLDER_ROLES: CoopRoleKind[] = ['KETUA', 'SEKRETARIS', 'BENDAHARA'];

export function validateVeto(reason: string, subjectLabel: string): { ok: boolean; error?: string } {
  if (!subjectLabel?.trim() || subjectLabel.trim().length < 5) {
    return { ok: false, error: 'Sebutkan apa yang diveto dengan jelas — veto tertulis, bukan bisikan.' };
  }
  if (!reason?.trim() || reason.trim().length < 20) {
    return { ok: false, error: 'Alasan veto wajib tertulis dan memadai (minimal 20 huruf) — anggota berhak memahami pertimbangannya.' };
  }
  return { ok: true };
}


// ─────────────────────────────────────────────────────────────────────────────
// KP-08/09 — Unit usaha & akad penyertaan (syirkah)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Nisbah bagi hasil dinyatakan dalam persen dan JUMLAH seluruh penyerta aktif
 * satu unit tidak boleh melebihi 100 — nisbah adalah pembagian hasil,
 * bukan kepemilikan saham; melampaui 100 berarti koperasi membagikan
 * lebih dari yang dihasilkan.
 */
export function canAddNisbah(activeNisbahSumPercent: number, additionalPercent: number): { ok: boolean; error?: string } {
  if (!(additionalPercent > 0)) {
    return { ok: false, error: 'Nisbah bagi hasil harus lebih dari 0 persen.' };
  }
  if (additionalPercent > 100) {
    return { ok: false, error: 'Nisbah satu penyerta tidak dapat melebihi 100%.' };
  }
  if (activeNisbahSumPercent + additionalPercent > 100 + 1e-9) {
    return {
      ok: false,
      error: `Jumlah nisbah penyerta aktif akan menjadi ${+(activeNisbahSumPercent + additionalPercent).toFixed(2)}% — melebihi 100%. Koperasi tidak dapat membagikan lebih dari yang dihasilkan.`,
    };
  }
  return { ok: true };
}

/** Validasi pencatatan akad baru. */
export function validateAkad(input: { amount: number; nisbahPercent: number; akadDate?: string | null }): { ok: boolean; error?: string } {
  if (!(input.amount > 0)) {
    return { ok: false, error: 'Nilai penyertaan harus lebih dari nol — akad tanpa nilai bukan akad.' };
  }
  const n = canAddNisbah(0, input.nisbahPercent);
  if (!n.ok) return n;
  if (!input.akadDate) {
    return { ok: false, error: 'Tanggal akad wajib dicatat — akad adalah peristiwa hukum.' };
  }
  return { ok: true };
}

/**
 * Status akad bergerak satu arah: AKTIF → BERAKHIR/DIALIHKAN/DIWARISKAN.
 * Status terminal tidak dapat dibuka kembali — bila terjadi kekeliruan,
 * catat akad baru dan rujuk yang lama; riwayat tidak pernah disunting.
 */
export function canTransitionAkadStatus(from: string, to: string): { ok: boolean; error?: string } {
  const terminal = ['BERAKHIR', 'DIALIHKAN', 'DIWARISKAN'];
  if (from === to) return { ok: false, error: 'Status akad sudah demikian.' };
  if (terminal.includes(from)) {
    return { ok: false, error: `Akad berstatus ${from} bersifat terminal — riwayat tidak dapat dibuka kembali. Catat akad baru bila diperlukan.` };
  }
  if (from === 'AKTIF' && terminal.includes(to)) return { ok: true };
  return { ok: false, error: `Perubahan status ${from} → ${to} tidak dikenal.` };
}

export const ADENDUM_KINDS = ['NISBAH', 'NILAI', 'DOKUMEN', 'STATUS'] as const;
export type AdendumKind = (typeof ADENDUM_KINDS)[number];

/**
 * Adendum adalah satu-satunya jalan mengubah akad — memperbaiki tanpa
 * menghapus sejarah. Setiap adendum wajib bercatatan.
 */
export function validateAdendum(kind: string, note: string): { ok: boolean; error?: string } {
  if (!ADENDUM_KINDS.includes(kind as AdendumKind)) {
    return { ok: false, error: `Jenis adendum tidak dikenal — pilih salah satu: ${ADENDUM_KINDS.join(', ')}.` };
  }
  if (!note?.trim() || note.trim().length < 15) {
    return { ok: false, error: 'Adendum wajib menjelaskan alasannya secara tertulis (minimal 15 huruf) — penyerta dan anggota berhak memahami perubahannya.' };
  }
  return { ok: true };
}


// ─────────────────────────────────────────────────────────────────────────────
// KP-12 — Pewarisan. Tidak ada hak yang hilang diam-diam.
// ─────────────────────────────────────────────────────────────────────────────

export interface SavingEntryLite {
  kind: string; // POKOK | WAJIB | SUKARELA
  direction: string; // SETOR | TARIK
  amount: number;
}

/**
 * Saldo warisan per jenis simpanan — hanya entri DIKONFIRMASI yang berhitung
 * (dua mata berlaku sampai akhir). Anggota yang wafat tidak berhutang apa pun
 * pada koperasi dalam catatan ini; yang dihitung adalah haknya.
 */
export function computeInheritanceSavings(entries: SavingEntryLite[]): Record<string, number> {
  const saldo: Record<string, number> = { POKOK: 0, WAJIB: 0, SUKARELA: 0 };
  for (const e of entries) {
    if (!(e.kind in saldo)) continue;
    saldo[e.kind] += e.direction === 'SETOR' ? e.amount : -e.amount;
  }
  return {
    POKOK: Math.max(0, +saldo.POKOK.toFixed(2)),
    WAJIB: Math.max(0, +saldo.WAJIB.toFixed(2)),
    SUKARELA: Math.max(0, +saldo.SUKARELA.toFixed(2)),
  };
}

/**
 * Syarat melanjutkan hak waris ke anggota ahli waris:
 * ahli waris harus anggota aktif, dan bukan pewaris itu sendiri.
 */
export function canContinueInheritance(input: {
  deceasedStatus: string;
  heirMemberStatus: string | null;
  sameMember: boolean;
  alreadyResolved: boolean;
}): { ok: boolean; error?: string } {
  if (input.alreadyResolved) {
    return { ok: false, error: 'Alur waris ini sudah terselesaikan — riwayat tidak dibuka kembali.' };
  }
  if (input.deceasedStatus !== 'WAFAT') {
    return { ok: false, error: 'Alur waris hanya untuk anggota yang telah wafat.' };
  }
  if (input.sameMember) {
    return { ok: false, error: 'Ahli waris tidak dapat berupa anggota yang sama dengan pewaris.' };
  }
  if (input.heirMemberStatus !== 'ANGGOTA') {
    return { ok: false, error: 'Ahli waris harus menjadi anggota aktif terlebih dahulu (lewat permohonan KP-03) sebelum hak dilanjutkan.' };
  }
  return { ok: true };
}

/** Pencatatan wafat wajib bercatatan — kematian anggota bukan penghapusan. */
export function validateDeceaseNote(note: string): { ok: boolean; error?: string } {
  if (!note?.trim() || note.trim().length < 15) {
    return { ok: false, error: 'Pencatatan wafat wajib bercatatan memadai (minimal 15 huruf) — mis. tanggal wafat dan rujukan kabar keluarga.' };
  }
  return { ok: true };
}
