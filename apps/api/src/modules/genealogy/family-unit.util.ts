/**
 * F3-01 — FamilyUnit rules (pure, no DB).
 *
 * A public family page belongs to a Union (couple), or to a person without a
 * partner. Nobody's page is ever retired: a married child has their own unit,
 * and when two partners each had a page, the head's slug stays primary and the
 * other one becomes an alias that redirects to it.
 */

export interface UnitRef {
  id: string;
  slug: string;
  unionId: string | null;
  singlePersonId: string | null;
  treeId: string | null;
  createdAt: Date;
}

export interface UnitInput {
  /** Null for units derived straight from the graph (no legacy tree). */
  treeId: string | null;
  /** Tree's own slug (legacy), if any. */
  treeSlug: string | null;
  /** Union between the tree's `self` and `spouse-0`, if both are drawn and related. */
  unionId: string | null;
  /** Unit already bound to that union. */
  unionUnit: UnitRef | null;
  /** Personal unit of the tree's ego (no partner yet). */
  egoSingle: UnitRef | null;
  /** Personal unit of the spouse (their page before the couple's unit existed). */
  spouseSingle: UnitRef | null;
  /** When the tree draws no spouse: a unit of another union the ego is a partner in. */
  egoUnionUnit: UnitRef | null;
  /** Trees heading a household with other members (FamilyNodeMember) — their slug wins. */
  headTreeIds: ReadonlySet<string>;
  /** Slugs already taken by another unit or alias (the tree slug cannot be reused then). */
  takenSlugs: ReadonlySet<string>;
}

export interface UnitPlan {
  /** Existing unit to keep, or null to create one. */
  keepId: string | null;
  /** Fields to set on the kept / created unit. */
  set: { unionId: string | null; singlePersonId: string | null; treeId: string | null };
  /** For a new unit: reuse this slug (null → mint a fresh one). */
  slug: string | null;
  /** Other units folded into the kept one; their slugs become aliases. */
  absorb: string[];
  /** Extra slugs that must redirect to the kept unit. */
  aliases: string[];
}

const oldestFirst = (a: UnitRef, b: UnitRef) => a.createdAt.getTime() - b.createdAt.getTime();

/** Of several personal pages, the household head's wins; otherwise the oldest. */
export function pickPrimary(units: UnitRef[], headTreeIds: ReadonlySet<string>): UnitRef {
  const heads = units.filter((u) => u.treeId && headTreeIds.has(u.treeId));
  return [...(heads.length ? heads : units)].sort(oldestFirst)[0];
}

/** Decide which unit the tree's ego belongs to, or null when nothing should change. */
export function planUnit(input: UnitInput, egoPersonId: string): UnitPlan | null {
  const { treeId, treeSlug, unionId } = input;
  const slugFree = (s: string | null) => !!s && !input.takenSlugs.has(s);
  const aliasTreeSlug = (keep: UnitRef | null) => (treeSlug && treeSlug !== keep?.slug ? [treeSlug] : []);

  if (unionId) {
    const candidates = [input.unionUnit, input.egoSingle, input.spouseSingle].filter((u): u is UnitRef => !!u);
    const unique = [...new Map(candidates.map((u) => [u.id, u])).values()];
    if (!unique.length) {
      return {
        keepId: null,
        set: { unionId, singlePersonId: null, treeId },
        slug: slugFree(treeSlug) ? treeSlug : null,
        absorb: [],
        aliases: [],
      };
    }
    const keep = input.unionUnit ?? pickPrimary(unique, input.headTreeIds);
    const absorb = unique.filter((u) => u.id !== keep.id).map((u) => u.id);
    const aliases = aliasTreeSlug(keep).filter((s) => !unique.some((u) => u.slug === s));
    const unchanged = keep.unionId === unionId && !keep.singlePersonId && keep.treeId && !absorb.length && !aliases.length;
    if (unchanged) return null;
    return { keepId: keep.id, set: { unionId, singlePersonId: null, treeId: keep.treeId ?? treeId }, slug: null, absorb, aliases };
  }

  // No partner drawn: the ego's page is their partner unit if they already have one…
  const keep = input.egoSingle ?? input.egoUnionUnit;
  if (keep) {
    const aliases = aliasTreeSlug(keep);
    if (!aliases.length && keep.treeId) return null;
    return {
      keepId: keep.id,
      set: { unionId: keep.unionId, singlePersonId: keep.unionId ? null : egoPersonId, treeId: keep.treeId ?? treeId },
      slug: null,
      absorb: [],
      aliases,
    };
  }
  // …otherwise a personal page.
  return {
    keepId: null,
    set: { unionId: null, singlePersonId: egoPersonId, treeId },
    slug: slugFree(treeSlug) ? treeSlug : null,
    absorb: [],
    aliases: [],
  };
}

/** Profile fields a unit absorbs from a folded one when its own are empty. */
export const UNIT_PROFILE_FIELDS = ['description', 'coverImage', 'familyImage', 'familyBio', 'marriageDate', 'marriageStatus', 'headName'] as const;

export function fillProfile<T extends Partial<Record<(typeof UNIT_PROFILE_FIELDS)[number], unknown>>>(keep: T, from: T): Partial<T> {
  const out: Partial<T> = {};
  for (const f of UNIT_PROFILE_FIELDS) {
    if ((keep[f] === null || keep[f] === undefined || keep[f] === '') && from[f] !== null && from[f] !== undefined && from[f] !== '') {
      (out as Record<string, unknown>)[f] = from[f];
    }
  }
  return out;
}

/** Two units of the same person: an ongoing couple page beats an ended one, then a personal page; newest first. */
export function preferredUnitSlug(
  units: { slug: string; kind: 'COUPLE' | 'SINGLE'; ended: boolean; createdAt: Date }[],
): string | null {
  const rank = (u: (typeof units)[number]) => (u.kind === 'COUPLE' ? (u.ended ? 1 : 2) : 0);
  return [...units].sort((a, b) => rank(b) - rank(a) || b.createdAt.getTime() - a.createdAt.getTime())[0]?.slug ?? null;
}

// ─── F5-04 — unknown parents ──────────────────────────────────

/**
 * Placeholder people ("orang tua belum diketahui") never appear on a public
 * family page: the person, their parentages and their unions are dropped.
 * Connectivity is NOT repaired here — whoever was linked only through the
 * placeholder falls away with the connectivity pass of `filterViewByMode`,
 * which is exactly the intent: a public page shows what is known, nothing
 * invented. The editor keeps placeholders (a writing tool must let you click
 * one to replace it).
 */
export function withoutPlaceholders<P extends { id: string; isPlaceholder?: boolean }, PA extends ModeParentage, U extends ModeUnion>(
  persons: P[],
  parentages: PA[],
  unions: U[],
): { persons: P[]; parentages: PA[]; unions: U[] } {
  const gone = new Set(persons.filter((p) => p.isPlaceholder).map((p) => p.id));
  if (!gone.size) return { persons, parentages, unions };
  return {
    persons: persons.filter((p) => !gone.has(p.id)),
    parentages: parentages.filter((p) => !gone.has(p.parentId) && !gone.has(p.childId)),
    unions: unions.filter((u) => !gone.has(u.aId) && !(u.bId && gone.has(u.bId))),
  };
}

// ─── F5-08 — uncertainty ──────────────────────────────────────

/**
 * Someone born more than 110 years ago who has no death date is treated as
 * deceased for privacy purposes: privacy exists for the living, and no one
 * that old needs it. Correctable by recording the death or — for the truly
 * long-lived — is simply how the rule reads; genealogy platforms use the same
 * century-plus-decade convention.
 */
export function assumedDeceased(
  p: { vitalStatus?: string; birthDate?: Date | string | null; deathDate?: Date | string | null },
  now: Date = new Date(),
): boolean {
  if (p.vitalStatus === 'DECEASED' || p.deathDate) return true;
  if (!p.birthDate) return false;
  const born = new Date(p.birthDate);
  if (Number.isNaN(born.getTime())) return false;
  const ageYears = (now.getTime() - born.getTime()) / (365.25 * 24 * 3600 * 1000);
  return ageYears > 110;
}

/**
 * F5-13 — living minors are private by default, whatever the family's privacy
 * choice for them: below 18 (no death recorded, not assumed deceased) a non-family
 * viewer never sees their name or photo on a public page. Families can correct a
 * wrong birth date, but cannot expose a living child to the public by settings alone.
 */
export function underageLiving(
  p: { vitalStatus?: string; birthDate?: Date | string | null; deathDate?: Date | string | null },
  now: Date = new Date(),
): boolean {
  if (p.vitalStatus === 'DECEASED' || p.deathDate) return false;
  if (!p.birthDate) return false;
  const born = new Date(p.birthDate);
  if (Number.isNaN(born.getTime())) return false;
  // Calendar-precise: the 18th birthday itself already counts as adult.
  const adult = new Date(born);
  adult.setUTCFullYear(born.getUTCFullYear() + 18);
  return now.getTime() >= born.getTime() && now.getTime() < adult.getTime();
}

// ─── F5-05 — adoption privacy ─────────────────────────────────

/**
 * The biological parents of an adopted child are private by default: only the
 * child themselves and their adoptive parents may see the biological lines.
 * Returns the indexes of parentages hidden from the given viewer. A parentage
 * explicitly marked `visibility: 'PUBLIC'` is never hidden (the family chose
 * openness). Enforcement is display-only — the editor keeps everything for
 * authorized writers.
 */
export function adoptionHiddenParentages<PA extends ModeParentage & { visibility?: string }>(
  parentages: PA[],
  viewerId: string | null,
): Set<number> {
  const hidden = new Set<number>();
  const byChild = new Map<string, { index: number; pa: PA }[]>();
  parentages.forEach((pa, index) => {
    if (!byChild.has(pa.childId)) byChild.set(pa.childId, []);
    byChild.get(pa.childId)!.push({ index, pa });
  });
  for (const [childId, list] of byChild) {
    const adoptiveParents = list.filter((x) => x.pa.kind === 'ADOPTIVE').map((x) => x.pa.parentId);
    if (!adoptiveParents.length) continue;
    if (viewerId && (viewerId === childId || adoptiveParents.includes(viewerId))) continue;
    for (const x of list) {
      if (x.pa.kind === 'BIOLOGICAL' && x.pa.visibility !== 'PUBLIC') hidden.add(x.index);
    }
  }
  return hidden;
}

// ─── F5-07 — lineage display modes ────────────────────────────

export interface ModeParentage { parentId: string; childId: string; kind: string }
export interface ModeUnion { aId: string; bId: string | null }

/**
 * Filter a graph view to a lineage mode (`nasab` = biological only, `hukum` =
 * +adoptive, `sosial` = everything). Parentages of other kinds vanish, and so
 * do people who are then no longer connected to the unit's members — an
 * adopted child is not part of the nasab line, a foster child only exists in
 * the social view. Partners stay: unions are not lineage.
 */
/**
 * F5-07 KHI preset — a child born outside marriage is nasab-linked to the
 * mother alone (KHI Ps. 100; cf. MK 46/PUU-VIII/2010 for the civil-law side):
 * a biological father→child link is excluded when the father has no recorded
 * union with the child's mother. Interpretation, honestly documented: any
 * recorded union counts as a marriage (we cannot judge validity or dates);
 * when no mother is recorded there is no evidence of birth outside marriage,
 * so the link is kept. Display only — never legal or religious advice.
 * Returns the indexes of `parentages` to drop.
 */
export function khiExcludedParentages<PA extends ModeParentage>(
  parentages: PA[],
  unions: ModeUnion[],
  maleIds: ReadonlySet<string>,
): Set<number> {
  const wedlock = new Set<string>();
  for (const u of unions) {
    if (!u.bId) continue;
    wedlock.add([u.aId, u.bId].sort().join('|'));
  }
  // Biological mothers per child.
  const motherOf = new Map<string, string>();
  parentages.forEach((p) => {
    if (p.kind === 'BIOLOGICAL' && !maleIds.has(p.parentId)) motherOf.set(p.childId, p.parentId);
  });
  const excluded = new Set<number>();
  parentages.forEach((p, i) => {
    if (p.kind !== 'BIOLOGICAL' || !maleIds.has(p.parentId)) return;
    const mother = motherOf.get(p.childId);
    if (!mother) return;
    if (!wedlock.has([p.parentId, mother].sort().join('|'))) excluded.add(i);
  });
  return excluded;
}

export function filterViewByMode<P extends { id: string }, PA extends ModeParentage, U extends ModeUnion>(
  persons: P[],
  parentages: PA[],
  unions: U[],
  roots: string[],
  kinds: readonly string[],
): { persons: P[]; parentages: PA[]; unions: U[] } {
  const kept = parentages.filter((p) => kinds.includes(p.kind));
  const adj = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  };
  for (const p of kept) link(p.parentId, p.childId);
  for (const u of unions) if (u.bId) link(u.aId, u.bId);
  const seen = new Set<string>();
  const queue = roots.filter((r) => persons.some((p) => p.id === r));
  for (const r of queue) seen.add(r);
  while (queue.length) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  return {
    persons: persons.filter((p) => seen.has(p.id)),
    parentages: kept.filter((p) => seen.has(p.parentId) && seen.has(p.childId)),
    unions: unions.filter((u) => seen.has(u.aId) && (!u.bId || seen.has(u.bId))),
  };
}
