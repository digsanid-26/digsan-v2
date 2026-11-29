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
  treeId: string;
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
  set: { unionId: string | null; singlePersonId: string | null; treeId: string };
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

/**
 * F3-02 — which circles of a family page open another family's page: every
 * drawn person whose own unit is not this page (parents' couple, a sibling's
 * household, a married child). Anonymous circles never get a link.
 */
export function familyLinks(
  nodePersons: ReadonlyMap<string, string>,
  unitSlugOf: ReadonlyMap<string, string>,
  currentSlug: string | null,
  hiddenNodes: ReadonlySet<string> = new Set(),
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [nodeId, personId] of nodePersons) {
    const slug = unitSlugOf.get(personId);
    if (slug && slug !== currentSlug && !hiddenNodes.has(nodeId)) out[nodeId] = slug;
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
