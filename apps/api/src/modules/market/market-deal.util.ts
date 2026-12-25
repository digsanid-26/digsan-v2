/**
 * MK-02 — mesin status kesepakatan Market. MURNI (tanpa Prisma/DB).
 * Rancangan: docs/build-fitur-market.md §4.
 *
 * Aturan emas:
 *  - Controller/service TIDAK PERNAH mengubah status langsung — selalu lewat sini.
 *  - Serah-terima selalu dikonfirmasi DUA pihak (P4) — satu pihak tidak bisa menyelesaikan.
 *  - BERLANGSUNG hanya untuk mode yang punya pengembalian (SEWA/PINJAM).
 */

export const DEAL_MODES = ['JUAL', 'CARI', 'TUKAR', 'SEWA', 'PINJAM', 'BERI'] as const;
export type DealMode = (typeof DEAL_MODES)[number];

export type DealStatus =
  | 'DIAJUKAN'
  | 'DISEPAKATI'
  | 'BERLANGSUNG'
  | 'SELESAI'
  | 'BATAL'
  | 'MUSYAWARAH'
  | 'DIADMIN';

export type Actor = 'owner' | 'requester';

export type DealAction =
  | 'accept'        // pemilik menyetujui pengajuan
  | 'reject'        // pemilik menolak pengajuan
  | 'cancel'        // salah satu pihak membatalkan (sebelum serah-terima)
  | 'revise'        // mengusulkan revisi syarat (harus disetujui ulang)
  | 'accept_revision'
  | 'confirm_serah'   // konfirmasi serah-terima barang (per pihak)
  | 'confirm_kembali' // konfirmasi pengembalian (per pihak, SEWA/PINJAM)
  | 'escalate'      // masuk musyawarah
  | 'resolve_musyawarah' // musyawarah sepakat → selesai
  | 'escalate_admin';    // musyawarah gagal → admin

export interface DealShape {
  status: DealStatus;
  mode: DealMode;
  /** apakah ada revisi yang sedang menunggu persetujuan */
  pendingRevision?: boolean;
}

export interface HandoverShape {
  kind: 'SERAH' | 'KEMBALI';
  confirmedByOwnerAt: Date | null;
  confirmedByRequesterAt: Date | null;
}

export function handoverComplete(h: HandoverShape): boolean {
  return !!h.confirmedByOwnerAt && !!h.confirmedByRequesterAt;
}

/** Mode yang punya fase pengembalian (BERLANGSUNG). */
export function hasReturn(mode: DealMode): boolean {
  return mode === 'SEWA' || mode === 'PINJAM';
}

export interface TransitionResult {
  ok: boolean;
  status?: DealStatus;
  error?: string;
}

/**
 * Transisi status legal. Mengembalikan status baru atau error berbahasa Indonesia.
 */
export function nextDealStatus(deal: DealShape, action: DealAction, actor: Actor): TransitionResult {
  const fail = (error: string): TransitionResult => ({ ok: false, error });
  const done = (status: DealStatus): TransitionResult => ({ ok: true, status });

  // Status terminal — tidak bisa berubah lagi
  if (deal.status === 'SELESAI' || deal.status === 'BATAL' || deal.status === 'DIADMIN') {
    return fail('Kesepakatan sudah berakhir dan tidak dapat diubah.');
  }

  switch (deal.status) {
    case 'DIAJUKAN':
      if (action === 'accept') {
        if (actor !== 'owner') return fail('Hanya pemilik tawaran yang dapat menyetujui pengajuan.');
        if (deal.pendingRevision) return fail('Selesaikan dulu revisi yang menunggu persetujuan.');
        return done('DISEPAKATI');
      }
      if (action === 'reject') {
        if (actor !== 'owner') return fail('Hanya pemilik tawaran yang dapat menolak pengajuan.');
        return done('BATAL');
      }
      if (action === 'cancel') return done('BATAL');
      if (action === 'revise') return { ok: true, status: 'DIAJUKAN' }; // status tetap, revisi menunggu
      if (action === 'accept_revision') {
        // revisi harus disetujui pihak yang BUKAN pengusul — diperiksa service
        return done('DIAJUKAN');
      }
      return fail('Aksi tidak tersedia pada tahap pengajuan.');

    case 'DISEPAKATI':
      if (action === 'cancel') return done('BATAL');
      if (action === 'revise') return { ok: true, status: 'DISEPAKATI' };
      if (action === 'accept_revision') return done('DISEPAKATI');
      if (action === 'escalate') return done('MUSYAWARAH');
      // confirm_serah tidak mengubah status di sini — status berubah saat handover
      // lengkap dua pihak (lihat statusAfterHandover)
      if (action === 'confirm_serah') return { ok: true, status: 'DISEPAKATI' };
      return fail('Aksi tidak tersedia setelah kesepakatan tercapai.');

    case 'BERLANGSUNG':
      if (action === 'confirm_kembali') return { ok: true, status: 'BERLANGSUNG' };
      if (action === 'escalate') return done('MUSYAWARAH');
      return fail('Selama berlangsung, hanya konfirmasi pengembalian atau musyawarah yang tersedia.');

    case 'MUSYAWARAH':
      if (action === 'resolve_musyawarah') return done('SELESAI');
      if (action === 'escalate_admin') return done('DIADMIN');
      if (action === 'cancel') return done('BATAL');
      return fail('Selama musyawarah, kesepakatan hanya bisa diselesaikan, dieskalasi, atau dibatalkan bersama.');

    default:
      return fail('Status tidak dikenal.');
  }
}

/**
 * Status baru setelah sebuah serah-terima (SERAH/KEMBALI) dikonfirmasi.
 * Mengembalikan null bila status tidak berubah (konfirmasi belum dua pihak).
 */
export function statusAfterHandover(
  deal: DealShape,
  handover: HandoverShape,
): DealStatus | null {
  if (!handoverComplete(handover)) return null;

  if (handover.kind === 'SERAH') {
    if (deal.status !== 'DISEPAKATI') return null;
    // JUAL/BERI/CARI/TUKAR: serah-terima langsung menyelesaikan.
    // SEWA/PINJAM: masuk masa BERLANGSUNG, menunggu pengembalian.
    return hasReturn(deal.mode) ? 'BERLANGSUNG' : 'SELESAI';
  }
  // KEMBALI hanya berlaku untuk mode dengan pengembalian
  if (handover.kind === 'KEMBALI') {
    if (deal.status !== 'BERLANGSUNG' || !hasReturn(deal.mode)) return null;
    return 'SELESAI';
  }
  return null;
}

/** Pihak manakah actor dalam sebuah kesepakatan? */
export function actorOf(userId: string, ownerId: string, requesterId: string): Actor | null {
  if (userId === ownerId) return 'owner';
  if (userId === requesterId) return 'requester';
  return null;
}

/**
 * Apakah kesepakatan masih terbuka (belum terminal)?
 * Dipakai untuk memblokir pengajuan ganda pada tawaran yang sama.
 */
export function isOpenDeal(status: DealStatus): boolean {
  return status !== 'SELESAI' && status !== 'BATAL' && status !== 'DIADMIN';
}
