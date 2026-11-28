/**
 * F2-07 — conflicting edits by two managers of the same Person. Pure.
 *
 * A manager's direct edit conflicts when another manager set that field to a
 * different value recently (default 30 days). Instead of last-writer-wins
 * (which makes two trees flip the value back and forth), the field is frozen
 * and both versions are kept until someone entitled picks one.
 */

export const DISPUTE_WINDOW_DAYS = 30;
const DISPUTABLE = new Set(['displayName', 'sex', 'vitalStatus', 'birthDate', 'deathDate', 'birthPlace']);

export interface DisputeVersion {
  value: unknown;
  userId: string | null;
  at: string;
  source: string;
}

export interface RecentRevision {
  actorId: string | null;
  source: string;
  createdAt: Date;
  diff: Record<string, any>;
}

/** Value a revision set for `field` (raw for sync diffs, `.to` for proposals/API). */
export function revisionValue(diff: Record<string, any>, field: string): { set: boolean; value: unknown } {
  if (!diff || !(field in diff)) return { set: false, value: undefined };
  const v = diff[field];
  return { set: true, value: v && typeof v === 'object' && !Array.isArray(v) && 'to' in v ? v.to : v };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Fields of `changes` that conflict with another manager's recent value.
 * `revisions` newest first. Returns field → the other manager's version.
 */
export function detectConflicts(
  changes: Record<string, { from: unknown; to: unknown }>,
  revisions: RecentRevision[],
  actorId: string,
  managers: ReadonlySet<string>,
  now = new Date(),
  windowDays = DISPUTE_WINDOW_DAYS,
): Map<string, DisputeVersion> {
  const since = now.getTime() - windowDays * 86_400_000;
  const out = new Map<string, DisputeVersion>();
  for (const [field, c] of Object.entries(changes)) {
    if (!DISPUTABLE.has(field)) continue;
    // The latest revision that touched this field decides.
    const last = revisions.find((r) => revisionValue(r.diff, field).set);
    if (!last || !last.actorId || last.actorId === actorId) continue;
    if (last.createdAt.getTime() < since || !managers.has(last.actorId)) continue;
    if (!['LEGACY_SYNC', 'API', 'PROPOSAL', 'DISPUTE'].includes(last.source)) continue;
    const theirs = revisionValue(last.diff, field).value;
    if (same(theirs, c.to)) continue; // they agree
    out.set(field, { value: theirs, userId: last.actorId, at: last.createdAt.toISOString(), source: last.source });
  }
  return out;
}

/** Add or replace a party's version (one version per user). */
export function upsertVersion(versions: DisputeVersion[], v: DisputeVersion): DisputeVersion[] {
  const rest = versions.filter((x) => !(x.userId && x.userId === v.userId));
  return rest.some((x) => same(x.value, v.value) && x.userId === v.userId) ? rest : [...rest, v];
}

/**
 * Who settles it: the closest group of relatives with an account, in the
 * order of the authority matrix — children, partner, siblings, grandchildren.
 */
export function resolversFrom(
  groups: { children: string[]; partners: string[]; siblings: string[]; grandchildren: string[] },
  /** The disagreeing parties never settle their own dispute. */
  parties: ReadonlySet<string> = new Set(),
): string[] {
  for (const g of [groups.children, groups.partners, groups.siblings, groups.grandchildren]) {
    const eligible = g.filter((u) => !parties.has(u));
    if (eligible.length) return [...new Set(eligible)];
  }
  return [];
}
