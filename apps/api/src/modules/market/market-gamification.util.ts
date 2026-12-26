/**
 * MK-15 — Gamifikasi Market: aturan murni anti-kecurangan.
 *
 * Poin adalah penghargaan, bukan tujuan — tanpa pagar, orang akan "berdagang"
 * pura-pura dengan keluarga serumah demi poin. Maka:
 *  - pasangan/serumah tidak menghasilkan poin (transaksi rumah tangga memang
 *    seharusnya, bukan kebaikan luar biasa);
 *  - sepasang orang paling banyak satu penghargaan per 7 hari — ping-pong
 *    kesepakatan tidak menambah apa pun;
 *  - seorang pengguna paling banyak 2 penghargaan market per hari.
 *
 * Aturan ini murni — penghitungannya diuji tanpa database.
 */

export const PAIR_COOLDOWN_DAYS = 7;
export const PAIR_MAX_PER_WINDOW = 1;
export const DAILY_CAP = 2;

export interface AntiFraudInput {
  sameUser: boolean;
  /** serumah — pasangan atau orang tua↔anak (relationBetween.sameHousehold) */
  sameHousehold: boolean;
  /** penghargaan market yang sudah diterima pasangan ini dalam 7 hari terakhir */
  pairAwardsInWindow: number;
  /** penghargaan market yang sudah diterima pengguna ini hari ini */
  userAwardsToday: number;
}

export function fraudBlock(input: AntiFraudInput): { blocked: boolean; reason?: string } {
  if (input.sameUser) {
    return { blocked: true, reason: 'same_user' };
  }
  if (input.sameHousehold) {
    return { blocked: true, reason: 'same_household' };
  }
  if (input.pairAwardsInWindow >= PAIR_MAX_PER_WINDOW) {
    return { blocked: true, reason: 'pair_cooldown' };
  }
  if (input.userAwardsToday >= DAILY_CAP) {
    return { blocked: true, reason: 'daily_cap' };
  }
  return { blocked: false };
}

/**
 * Penghargaan apa yang melekat pada penyelesaian kesepakatan:
 *  - market_deal_done (produktivitas): setiap kesepakatan yang selesai, kedua pihak.
 *  - market_give (pengabdian): khusus BERI — yang memberi memperolehnya,
 *    karena memberi tanpa imbalan adalah pengabdian, bukan produktivitas.
 */
export function dealAwardKinds(mode: string): {
  dealDone: boolean;
  giveForOwner: boolean;
} {
  return {
    dealDone: true,
    giveForOwner: mode === 'BERI',
  };
}

/** Kunci pasangan yang stabil — urutan dua pihak tidak peduli. */
export function pairKeyOf(a: string, b: string): string {
  return [a, b].sort().join('~');
}
