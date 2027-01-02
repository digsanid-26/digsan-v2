/**
 * Pure rules: who may run which AI task (rancangan §3.3, §3.6 langkah 1).
 * No DB access — the gateway resolves inputs and asks these functions.
 */

export interface PolicyTask {
  key: string;
  audience: string; // admin | member | public (TJ: pengunjung tanpa login, kunci admin)
  isEnabled: boolean;
  privacy: string; // standard | zdr
  minTier: string | null;
  limits?: { perMinute?: number; perDayPerUser?: number } | null;
}

export interface PolicyActor {
  userId: string | null;
  isAdmin: boolean;
  tier: string | null; // ANGGOTA | AGEN | SUPERAGEN | null
}

const TIER_ORDER = ['ANGGOTA', 'AGEN', 'SUPERAGEN'];

export type PolicyDenial =
  | 'TASK_DISABLED'
  | 'GLOBAL_KILL_SWITCH'
  | 'ADMIN_ONLY'
  | 'MEMBER_ONLY'
  | 'TIER_TOO_LOW'
  | 'RATE_LIMITED'
  | 'PUBLIC_PAUSED'
  | 'MEMBER_TASK_REQUIRES_ZDR';

export interface PolicyResult {
  ok: boolean;
  reason?: PolicyDenial;
  message?: string;
}

/** Checks enablement, kill switch, audience, and tier. Rate limits are checked separately. */
export function mayRunTask(
  task: PolicyTask,
  actor: PolicyActor,
  opts: { memberAiKilled: boolean; publicAiKilled?: boolean },
): PolicyResult {
  if (!task.isEnabled) {
    return { ok: false, reason: 'TASK_DISABLED', message: 'Fitur AI ini sedang dinonaktifkan' };
  }
  // Saklar dipisah per audiens: menjeda AI anggota tidak boleh ikut mematikan
  // chatbox publik (dan sebaliknya) — keduanya fitur berbeda dengan risiko berbeda.
  if (task.audience === 'member' && opts.memberAiKilled) {
    return { ok: false, reason: 'GLOBAL_KILL_SWITCH', message: 'Fitur AI untuk anggota sedang dihentikan sementara' };
  }
  if (task.audience === 'public' && opts.publicAiKilled) {
    return { ok: false, reason: 'PUBLIC_PAUSED', message: 'Tanya Digsan sedang dijeda sementara — silakan hubungi tim kami lewat halaman kontak.' };
  }
  if (task.audience === 'admin' && !actor.isAdmin) {
    return { ok: false, reason: 'ADMIN_ONLY', message: 'Fitur ini khusus pengelola' };
  }
  if (task.audience === 'member' && actor.isAdmin) {
    // Admins may preview member tasks in the playground, but production member
    // runs belong to members; the gateway passes an explicit allowPlayground flag.
  }
  if (task.minTier) {
    const need = TIER_ORDER.indexOf(task.minTier);
    const have = actor.tier ? TIER_ORDER.indexOf(actor.tier) : -1;
    if (need >= 0 && have < need) {
      return { ok: false, reason: 'TIER_TOO_LOW', message: 'Fitur ini memerlukan tingkat keanggotaan lebih tinggi' };
    }
  }
  return { ok: true };
}

/**
 * Member-audience tasks must run with zero data retention (rancangan §7).
 * Returns the effective privacy mode, or null when the configuration is unsafe
 * (a member task without zdr must NEVER reach the provider).
 */
export function effectivePrivacy(task: PolicyTask): 'standard' | 'zdr' | null {
  // Pertanyaan pengunjung publik bisa memuat data pribadi — perlakuannya sama dengan anggota.
  if ((task.audience === 'member' || task.audience === 'public') && task.privacy !== 'zdr') return null;
  return task.privacy === 'zdr' ? 'zdr' : 'standard';
}

/** Pure rate-limit check against already-fetched recent usage counts. */
export function checkRateLimit(
  limits: PolicyTask['limits'],
  usage: { lastMinute: number; today: number },
): PolicyResult {
  if (!limits) return { ok: true };
  if (limits.perMinute != null && usage.lastMinute >= limits.perMinute) {
    return { ok: false, reason: 'RATE_LIMITED', message: 'Terlalu sering — coba lagi sesaat lagi' };
  }
  if (limits.perDayPerUser != null && usage.today >= limits.perDayPerUser) {
    return { ok: false, reason: 'RATE_LIMITED', message: 'Batas pemakaian harian tercapai — coba lagi besok' };
  }
  return { ok: true };
}

/** Which env var holds the OpenRouter key for this audience (rancangan §3.1). */
export function keyEnvForAudience(audience: string): 'OPENROUTER_API_KEY_ADMIN' | 'OPENROUTER_API_KEY_MEMBER' {
  return audience === 'member' ? 'OPENROUTER_API_KEY_MEMBER' : 'OPENROUTER_API_KEY_ADMIN';
}

// ─── Kebijakan foto anggota (AI-19, rancangan §4.2) ─────────────────────
// Foto yang boleh diproses AI: diri sendiri, anak yang diwalikan, atau
// Person yang dikelola (steward). TIDAK ADA tukar wajah/deepfake dalam bentuk apa pun.

export type PhotoSubject =
  | { kind: 'self' }
  | { kind: 'child_in_custody'; personId: string }
  | { kind: 'managed_person'; personId: string }
  | { kind: 'other_person'; personId: string };

/**
 * Boleh-tidaknya memproses foto. `managesPerson` diisi pemanggil dari data
 * kekerabatan (steward/early-access guardian) — fungsi ini tetap murni.
 */
export function mayProcessPhoto(
  subject: PhotoSubject,
  ctx: { managesPerson: (personId: string) => boolean },
): { ok: boolean; message?: string } {
  if (subject.kind === 'self') return { ok: true };
  if (subject.kind === 'child_in_custody' || subject.kind === 'managed_person') {
    return ctx.managesPerson(subject.personId)
      ? { ok: true }
      : { ok: false, message: 'Anda bukan pengelola profil orang ini' };
  }
  return { ok: false, message: 'Foto orang lain tidak boleh diproses AI tanpa pengelolaan profilnya' };
}

const FACE_MANIPULATION_PATTERNS = [
  /tukar\s+wajah/i, /face\s*swap/i, /deep\s*fake/i, /deepfake/i,
  /wajahnya?\s+(diganti|ditukar|diubah\s+menjadi)/i, /ganti\s+wajah/i,
  /(masukkan|tempel|pindah)(kan)?\s+wajah/i, /wajah\s+(orang|dia|nya)\s+(ke|pada|di)/i,
];

/**
 * Tukar wajah/deepfake ditolak kata per kata — berlaku untuk nama tugas,
 * instruksi, maupun prompt, di semua fitur. Pola ini sengaja konservatif:
 * permintaan restorasi/kolorisasi sah tidak pernah kena.
 */
export function isFaceManipulation(text: string): boolean {
  return FACE_MANIPULATION_PATTERNS.some((p) => p.test(text));
}
