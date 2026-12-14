/**
 * MA-04 — in-app account deletion (Apple 5.1.1(v), Google Play account
 * deletion policy). Pure rules, no DB.
 *
 * Deletion = anonymisation, never a hard delete:
 *  - job orders/payments must survive as transaction records;
 *  - the canonical Person stays as a non-account profile, because it is also
 *    part of other people's family trees (AGENTS.md: Person bersama tetap ada).
 * What disappears: every way to identify or log into the account.
 */

export const DELETE_CONFIRM_PHRASE = 'HAPUS AKUN SAYA';

/** Order states in which the user still owes or is owed a service. */
export const BLOCKING_ORDER_STATUSES = ['PENDING', 'WAITING_WORKER', 'CONFIRMED', 'IN_PROGRESS'] as const;

export type DeletionBlocker = 'CONFIRM_PHRASE' | 'PASSWORD_REQUIRED' | 'ACTIVE_ORDERS' | 'ALREADY_DELETED';

export function deletionBlockers(input: {
  status: string;
  hasPassword: boolean;
  passwordValid: boolean | null; // null = no password supplied
  confirmText: string | undefined;
  activeOrderCount: number;
}): DeletionBlocker[] {
  const out: DeletionBlocker[] = [];
  if (input.status === 'DELETED') return ['ALREADY_DELETED'];
  if ((input.confirmText ?? '').trim().toUpperCase() !== DELETE_CONFIRM_PHRASE) out.push('CONFIRM_PHRASE');
  // Accounts with a password must re-enter it; Google-only accounts rely on
  // the confirmation phrase + a fresh authenticated session.
  if (input.hasPassword && input.passwordValid !== true) out.push('PASSWORD_REQUIRED');
  if (input.activeOrderCount > 0) out.push('ACTIVE_ORDERS');
  return out;
}

export const BLOCKER_MESSAGES: Record<DeletionBlocker, string> = {
  CONFIRM_PHRASE: `Ketik "${DELETE_CONFIRM_PHRASE}" untuk mengonfirmasi.`,
  PASSWORD_REQUIRED: 'Password salah atau belum diisi.',
  ACTIVE_ORDERS: 'Masih ada order Digsan Kerja yang belum selesai. Selesaikan atau batalkan dulu.',
  ALREADY_DELETED: 'Akun ini sudah dihapus.',
};

/** Field values written over the User row. Unique columns get values that can
    never collide with a real sign-up and never reveal the old identity. */
export function anonymizedUserData(userId: string) {
  return {
    email: `deleted+${userId}@deleted.digsan.id`,
    phone: null,
    isWhatsapp: false,
    passwordHash: null,
    name: 'Akun dihapus',
    username: null,
    avatar: null,
    bio: null,
    birthDate: null,
    birthPlace: null,
    education: null,
    occupation: null,
    hobbies: null,
    googleId: null,
    emailVerified: null,
    phoneVerified: null,
    status: 'DELETED' as const,
  };
}
