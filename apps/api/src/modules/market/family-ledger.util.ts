/**
 * MK-10 — aturan murni catatan utang-piutang keluarga. MURNI.
 *
 * Pagar ruh (dari rancangan §3 & DoD):
 *  - MENCATAT, bukan memfasilitasi — tidak ada aliran dana lewat aplikasi.
 *  - TANPA BUNGA secara struktural — tidak ada field bunga, dan util ini
 *    menolak input yang mencoba menyelipkan bunga/imbal hasil.
 *  - Privat dua pihak — tidak ada jalur baca untuk pihak ketiga.
 *  - Konfirmasi pihak berutang sebelum catatan berlaku.
 */

export type LedgerStatus = 'DIAJUKAN' | 'DIKONFIRMASI' | 'LUNAS' | 'BATAL';

export interface LedgerInput {
  amount: number;
  note?: string | null;
  /** input curang yang mencoba menyelipkan bunga — harus ditolak */
  interestRate?: number | null;
  interest?: number | null;
}

export function validateLedgerInput(input: LedgerInput): { ok: boolean; error?: string } {
  if (input.interestRate != null || input.interest != null) {
    return { ok: false, error: 'Catatan utang keluarga tidak mengenal bunga — sesuai asas kekeluargaan.' };
  }
  if (!input.amount || input.amount <= 0) {
    return { ok: false, error: 'Jumlah harus lebih dari nol.' };
  }
  if (input.amount > 999_999_999_999) {
    return { ok: false, error: 'Jumlah tidak masuk akal — periksa kembali.' };
  }
  return { ok: true };
}

export type LedgerAction = 'confirm' | 'settle' | 'cancel';
export type LedgerActor = 'creditor' | 'debtor';

/**
 * Transisi status catatan.
 *  - confirm: pihak yang BUKAN pembuat mengakui catatan.
 *    (bila pembuat berutang membuat sendiri = pengakuan, kreditur yang mengonfirmasi —
 *    aturan ini ditangani service lewat pengetahuan siapa pembuatnya.)
 *  - settle: pelunasan diusulkan satu pihak, dikonfirmasi pihak lawan.
 *    Di sini `settle` langsung mengubah status bila aktor adalah kreditur
 *    (kreditur menyatakan sudah menerima — posisi paling tahu). Bila debitur
 *    yang mengklaim lunas, service membuatnya sebagai usulan yang menunggu
 *    kreditur (bukan perubahan status langsung).
 *  - cancel: hanya selama DIAJUKAN.
 */
export function nextLedgerStatus(
  status: LedgerStatus,
  action: LedgerAction,
  actor: LedgerActor,
): { ok: boolean; status?: LedgerStatus; error?: string; needsCounterpart?: boolean } {
  const fail = (error: string) => ({ ok: false as const, error });

  if (status === 'LUNAS' || status === 'BATAL') return fail('Catatan sudah berakhir.');

  switch (action) {
    case 'confirm':
      if (status !== 'DIAJUKAN') return fail('Catatan sudah dikonfirmasi sebelumnya.');
      return { ok: true, status: 'DIKONFIRMASI' };
    case 'cancel':
      if (status !== 'DIAJUKAN') return fail('Catatan yang sudah dikonfirmasi tidak dapat dibatalkan sepihak — lunasi atau musyawarahkan.');
      return { ok: true, status: 'BATAL' };
    case 'settle':
      if (status !== 'DIKONFIRMASI') return fail('Hanya catatan yang sudah dikonfirmasi dapat dilunasi.');
      if (actor === 'creditor') return { ok: true, status: 'LUNAS' };
      // debitur mengklaim sudah membayar — menunggu konfirmasi kreditur
      return { ok: true, needsCounterpart: true };
    default:
      return fail('Aksi tidak dikenal.');
  }
}

/** Jatuh tempo yang lewat — untuk pengingat santun. */
export function isOverdue(dueAt: Date | null, now = new Date()): boolean {
  return !!dueAt && dueAt.getTime() < now.getTime();
}

/**
 * Nada pengingat yang santun — tidak menagih, tidak mendenda.
 * Dipakai service saat membuat notifikasi.
 */
export function gentleReminderText(opts: { amount: number; debtorName?: string; daysLate?: number }): string {
  const amt = 'Rp ' + opts.amount.toLocaleString('id-ID');
  if (opts.daysLate && opts.daysLate > 0) {
    return `Pengingat santun: catatan pinjaman ${amt} telah melewati waktu yang disepakati ${opts.daysLate} hari lalu. Bila berhalangan, kabari keluarga Anda — musyawarah selalu terbuka.`;
  }
  return `Pengingat santun: catatan pinjaman ${amt} akan jatuh tempo esok hari. Semoga dimudahkan.`;
}
