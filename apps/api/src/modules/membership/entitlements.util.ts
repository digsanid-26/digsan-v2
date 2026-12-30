/**
 * Aturan hak akses keanggotaan — MURNI, tanpa DB (entitlements.util.ts).
 *
 * Janji dasar (build-fitur-keanggotaan.md §1): silsilah tidak pernah
 * dibatasi tier. Fitur lain tidak boleh membaca nama tier secara langsung —
 * semua lewat can()/capabilitiesOf() di sini.
 *
 * Tier: GENERAL (gratis) → AGEN (gratis+verifikasi) → SUPERAGEN (berbayar)
 * → FAMILY (dibayar Digsan). Status GRACE masih mendapat hak tiernya
 * (masa tenggang 7 hari), EXPIRED/REVOKED kembali ke GENERAL.
 */

export type TierKey = 'GENERAL' | 'AGEN' | 'SUPERAGEN' | 'FAMILY';
export type MembershipStatusKey = 'ACTIVE' | 'GRACE' | 'EXPIRED' | 'REVOKED';

export interface MembershipLike {
  tierKey: string;
  status: MembershipStatusKey;
}

/** Kapabilitas yang dikenal sistem. Fitur baru menambah di sini. */
export type Capability =
  // Silsilah — JANJI DASAR: semua tier termasuk GENERAL, tidak pernah dibatasi
  | 'tree.fullAccess'
  | 'tree.inviteMembers'
  | 'tree.earlyAccess' // alat agen: membuat akun early access (butuh AGEN)
  | 'tree.unlimitedCircles' // lingkaran tak terbatas (butuh AGEN)
  // Kemitraan
  | 'referral.link' // tautan/kode referal
  | 'commission.level1' // komisi level-1 dari pendapatan nyata
  | 'commission.level2' // override superagen dari agen binaan
  | 'network.dashboard' // dasbor jaringan superagen
  // Fasilitas
  | 'market.verifiedCircle' // market lingkaran terverifikasi
  | 'ads.lightOrFree' // tampilan bebas/ringan iklan
  | 'ads.localQuota' // kuota spot iklan lokal untuk dijual ke UMKM
  | 'support.priority'
  | 'family.revenueShare' // bagi hasil iklan halaman keluarga
  // Persemayaman (PS-18b): kurasi area persemayaman
  | 'cemetery.proposeArea'
  ;

const TIER_ORDER: TierKey[] = ['GENERAL', 'AGEN', 'SUPERAGEN', 'FAMILY'];

export function tierRank(tierKey: string): number {
  const i = TIER_ORDER.indexOf(tierKey as TierKey);
  return i < 0 ? 0 : i;
}

/** Tier efektif: GRACE masih memakai tiernya; EXPIRED/REVOKED/tanpa membership → GENERAL. */
export function effectiveTier(m: MembershipLike | null | undefined): TierKey {
  if (!m) return 'GENERAL';
  if (m.status === 'EXPIRED' || m.status === 'REVOKED') return 'GENERAL';
  return (TIER_ORDER.includes(m.tierKey as TierKey) ? m.tierKey : 'GENERAL') as TierKey;
}

/** Matriks kapabilitas per tier — satu-satunya sumber kebenaran. */
const MATRIX: Record<TierKey, ReadonlySet<Capability>> = {
  GENERAL: new Set<Capability>([
    'tree.fullAccess',
    'tree.inviteMembers',
  ]),
  AGEN: new Set<Capability>([
    'tree.fullAccess',
    'tree.inviteMembers',
    'tree.earlyAccess',
    'tree.unlimitedCircles',
    'referral.link',
    'commission.level1',
    'market.verifiedCircle',
    'cemetery.proposeArea',
  ]),
  SUPERAGEN: new Set<Capability>([
    'tree.fullAccess',
    'tree.inviteMembers',
    'tree.earlyAccess',
    'tree.unlimitedCircles',
    'referral.link',
    'commission.level1',
    'commission.level2',
    'network.dashboard',
    'market.verifiedCircle',
    'ads.lightOrFree',
    'ads.localQuota',
    'support.priority',
    'cemetery.proposeArea',
  ]),
  FAMILY: new Set<Capability>([
    'tree.fullAccess',
    'tree.inviteMembers',
    'tree.earlyAccess',
    'tree.unlimitedCircles',
    'referral.link',
    'commission.level1',
    'commission.level2',
    'network.dashboard',
    'market.verifiedCircle',
    'ads.lightOrFree',
    'ads.localQuota',
    'support.priority',
    'family.revenueShare',
    'cemetery.proposeArea',
  ]),
};

export function can(m: MembershipLike | null | undefined, capability: Capability): boolean {
  return MATRIX[effectiveTier(m)].has(capability);
}

export function capabilitiesOf(m: MembershipLike | null | undefined): Capability[] {
  return [...MATRIX[effectiveTier(m)]];
}

/** Kapabilitas silsilah yang dijanjikan tak pernah dibatasi — dipakai uji janji dasar. */
export const TREE_BASELINE_CAPS: Capability[] = ['tree.fullAccess', 'tree.inviteMembers'];

export function treeNeverLimited(): boolean {
  return TIER_ORDER.every((t) => TREE_BASELINE_CAPS.every((c) => MATRIX[t].has(c)));
}
