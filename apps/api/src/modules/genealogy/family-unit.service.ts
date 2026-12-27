import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { UnionStatus } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import { slugify } from '../../common/utils/slug.util';
import { GraphRepository, type Db } from './graph.repository';
import { relationOf, type ParentageKindT } from './graph-rules.util';
import { fillProfile, planUnit, preferredUnitSlug, UNIT_PROFILE_FIELDS, type UnitRef, filterViewByMode, khiExcludedParentages, withoutPlaceholders, adoptionHiddenParentages, assumedDeceased, underageLiving } from './family-unit.util';

const VIEW_MODES: Record<string, ParentageKindT[]> = {
  nasab: ['BIOLOGICAL'],
  hukum: ['BIOLOGICAL', 'ADOPTIVE'],
  sosial: ['BIOLOGICAL', 'ADOPTIVE', 'STEP', 'FOSTER', 'GUARDIAN'],
};
const ENDED: UnionStatus[] = ['DIVORCED', 'ANNULLED'];
const ANONYMOUS = 'Anggota keluarga';

const UNIT_REF = { id: true, slug: true, unionId: true, singlePersonId: true, treeId: true, createdAt: true } as const;

/**
 * F3-01 — public family pages (FamilyUnit). One unit per couple (Union) or per
 * person without a partner, derived from the graph after every tree sync.
 * Replaces FamilyNodeMember + sharedFamilySlug for "which page is whose".
 */
@Injectable()
export class FamilyUnitService {
  private readonly logger = new Logger(FamilyUnitService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: GraphRepository,
  ) {}

  /** Re-derive the unit of a tree's `self`. Idempotent; safe to call after every sync. */
  async syncForTree(treeId: string, db: Db = this.prisma): Promise<void> {
    const tree = await db.familyTree.findUnique({
      where: { id: treeId },
      include: { user: { select: { name: true } } },
    });
    if (!tree) return;
    const maps = await db.legacyNodeMap.findMany({ where: { treeId, nodeKey: { in: ['self', 'spouse-0'] } }, select: { nodeKey: true, personId: true } });
    const egoId = maps.find((m) => m.nodeKey === 'self')?.personId;
    if (!egoId) return;
    const spouseId = maps.find((m) => m.nodeKey === 'spouse-0')?.personId ?? null;
    const union = spouseId
      ? await db.union.findFirst({
          where: { OR: [{ partnerAId: egoId, partnerBId: spouseId }, { partnerAId: spouseId, partnerBId: egoId }] },
          orderBy: { createdAt: 'asc' }, select: { id: true },
        })
      : null;

    const [unionUnit, ownSingle, orphan, spouseSingle, egoUnionUnit] = await Promise.all([
      union ? db.familyUnit.findUnique({ where: { unionId: union.id }, select: UNIT_REF }) : null,
      db.familyUnit.findUnique({ where: { singlePersonId: egoId }, select: UNIT_REF }),
      // A page of this tree whose union/person went away (placeholder spouse replaced
      // by an account, union removed…) is still the ego's page.
      db.familyUnit.findFirst({ where: { treeId, unionId: null, singlePersonId: null }, orderBy: { createdAt: 'asc' }, select: UNIT_REF }),
      spouseId ? db.familyUnit.findUnique({ where: { singlePersonId: spouseId }, select: UNIT_REF }) : null,
      union ? null : db.familyUnit.findFirst({
        where: { union: { OR: [{ partnerAId: egoId }, { partnerBId: egoId }] } },
        orderBy: { createdAt: 'desc' }, select: UNIT_REF,
      }),
    ]);
    const egoSingle = ownSingle ?? orphan;
    const candidateTrees = [unionUnit, egoSingle, spouseSingle].map((u) => u?.treeId).filter((t): t is string => !!t);
    const headTreeIds = new Set(
      (await db.familyNodeMember.findMany({ where: { treeId: { in: candidateTrees }, isHead: false }, select: { treeId: true }, distinct: ['treeId'] })).map((m) => m.treeId),
    );
    const takenSlugs = new Set<string>();
    if (tree.slug && (await this.slugTaken(db, tree.slug))) takenSlugs.add(tree.slug);

    const plan = planUnit({
      treeId, treeSlug: tree.slug, unionId: union?.id ?? null,
      unionUnit, egoSingle, spouseSingle, egoUnionUnit, headTreeIds, takenSlugs,
    }, egoId);
    if (!plan) return;

    await this.applyPlan(db, plan, this.familyName(tree), {
      description: tree.description, coverImage: tree.coverImage, familyImage: tree.familyImage, familyBio: tree.familyBio,
      marriageDate: tree.marriageDate, marriageStatus: tree.marriageStatus, headName: tree.headName,
    });
  }

  /** Create or update the unit a plan decided on; absorb + alias the rest. */
  private async applyPlan(db: Db, plan: NonNullable<ReturnType<typeof planUnit>>, name: string, profile: Record<string, unknown> = {}) {
    let keepId = plan.keepId;
    if (!keepId) {
      const slug = plan.slug ?? (await this.uniqueSlug(db, name.endsWith('-fam') ? name : `${name}-fam`));
      const created = await db.familyUnit.create({ data: { slug, name, ...plan.set, ...profile } });
      keepId = created.id;
      this.logger.log(`Family unit "${slug}" created`);
    } else {
      await db.familyUnit.update({ where: { id: keepId }, data: plan.set });
    }
    for (const id of plan.absorb) await this.absorb(db, keepId, id);
    for (const slug of plan.aliases) await this.addAlias(db, keepId, slug);
  }

  /**
   * F3-08b — derive couple units straight from the graph. Every ongoing union
   * touching one of these people gets a public page: the personal page of a
   * partner converts to the couple's (the other partner's folds in as an
   * alias), or a fresh one is minted. Idempotent; called after direct graph
   * writes. Units made here have no legacy tree (`treeId` null).
   */
  async syncUnionsFor(personIds: string[], db: Db = this.prisma): Promise<void> {
    const ids = [...new Set(personIds)].filter(Boolean);
    if (!ids.length) return;
    const unions = await db.union.findMany({
      where: { status: { notIn: ENDED }, OR: [{ partnerAId: { in: ids } }, { partnerBId: { in: ids } }] },
      orderBy: { createdAt: 'asc' },
      select: { id: true, partnerAId: true, partnerBId: true },
    });
    for (const union of unions) {
      const [a, b] = [union.partnerAId, union.partnerBId].filter((x): x is string => !!x);
      if (a == null || b == null) continue;
      const [unionUnit, aSingle, bSingle] = await Promise.all([
        db.familyUnit.findUnique({ where: { unionId: union.id }, select: UNIT_REF }),
        db.familyUnit.findUnique({ where: { singlePersonId: a }, select: UNIT_REF }),
        db.familyUnit.findUnique({ where: { singlePersonId: b }, select: UNIT_REF }),
      ]);
      // A tree-synced unit belongs to the legacy derivation — never rewrite it here.
      if (unionUnit?.treeId) continue;
      const candidateTrees = [unionUnit, aSingle, bSingle].map((u) => u?.treeId).filter((t): t is string => !!t);
      const headTreeIds = new Set(
        (await db.familyNodeMember.findMany({ where: { treeId: { in: candidateTrees }, isHead: false }, select: { treeId: true }, distinct: ['treeId'] })).map((m) => m.treeId),
      );
      const plan = planUnit({
        treeId: null, treeSlug: null, unionId: union.id,
        unionUnit, egoSingle: aSingle, spouseSingle: bSingle, egoUnionUnit: null, headTreeIds, takenSlugs: new Set(),
      }, a);
      if (!plan) continue;
      const names = await db.person.findMany({ where: { id: { in: [a, b] } }, select: { id: true, displayName: true } });
      const first = (id: string) => (names.find((p) => p.id === id)?.displayName ?? 'Keluarga').split(' ')[0];
      await this.applyPlan(db, plan, `Keluarga ${first(a)} & ${first(b)}`);
    }
  }

  /**
   * A union derived from the graph was retracted: its unit only makes sense as
   * that couple's page. Legacy-tree units are left to the tree sync; purely
   * graph-derived ones are removed (their slug stays as an alias nowhere —
   * the page is gone with the couple).
   */
  async unionRetracted(unionId: string, db: Db = this.prisma): Promise<void> {
    const unit = await db.familyUnit.findUnique({ where: { unionId }, select: { id: true, treeId: true, slug: true } });
    if (!unit || unit.treeId) return;
    await db.familySlugAlias.deleteMany({ where: { unitId: unit.id } });
    await db.familyUnit.delete({ where: { id: unit.id } });
    this.logger.log(`Family unit "${unit.slug}" removed with its union`);
  }

  /** Fold another unit into `keepId`: profile fills gaps, its slug + aliases redirect. */
  private async absorb(db: Db, keepId: string, otherId: string) {
    const [keep, other] = await Promise.all([
      db.familyUnit.findUniqueOrThrow({ where: { id: keepId } }),
      db.familyUnit.findUnique({ where: { id: otherId } }),
    ]);
    if (!other) return;
    const fill = fillProfile(keep, other);
    await db.familySlugAlias.updateMany({ where: { unitId: otherId }, data: { unitId: keepId } });
    await db.familyUnit.delete({ where: { id: otherId } });
    if (Object.keys(fill).length) await db.familyUnit.update({ where: { id: keepId }, data: fill });
    await this.addAlias(db, keepId, other.slug);
    this.logger.log(`Family unit "${other.slug}" folded into ${keepId}`);
  }

  private async addAlias(db: Db, unitId: string, slug: string) {
    if (await db.familyUnit.findUnique({ where: { slug }, select: { id: true } })) return;
    await db.familySlugAlias.upsert({ where: { slug }, create: { slug, unitId }, update: { unitId } });
  }

  private async slugTaken(db: Db, slug: string) {
    const [u, a] = await Promise.all([
      db.familyUnit.findUnique({ where: { slug }, select: { id: true } }),
      db.familySlugAlias.findUnique({ where: { slug }, select: { slug: true } }),
    ]);
    return !!u || !!a;
  }

  /** A slug free across units, aliases and (legacy) tree slugs. */
  async uniqueSlug(db: Db, base: string, ownTreeId?: string): Promise<string> {
    const root = slugify(base);
    for (let n = 1; ; n += 1) {
      const candidate = n === 1 ? root : `${root}-${n}`;
      const tree = await db.familyTree.findUnique({ where: { slug: candidate }, select: { id: true } });
      if (!(await this.slugTaken(db, candidate)) && (!tree || tree.id === ownTreeId)) return candidate;
    }
  }

  private familyName(tree: { name: string; layoutConfig: unknown; user?: { name: string } | null }) {
    const main = ((tree.layoutConfig as Record<string, unknown> | null)?.mainFamilyName as string | undefined)?.trim();
    if (main) return main;
    if (tree.name && tree.name !== 'Pohon Keluarga Saya') return tree.name;
    return tree.user?.name ? `Keluarga ${tree.user.name}` : 'Keluarga';
  }

  /** Slug → unit; an alias resolves too and reports the canonical slug to redirect to. */
  async resolve(slug: string) {
    const unit = await this.prisma.familyUnit.findUnique({ where: { slug } });
    if (unit) return { unit, redirectTo: null as string | null };
    const alias = await this.prisma.familySlugAlias.findUnique({ where: { slug }, include: { unit: true } });
    return alias ? { unit: alias.unit, redirectTo: alias.unit.slug } : null;
  }

  /** The page a user belongs to (see `preferredUnitSlug`). */
  async primaryForUser(userId: string): Promise<UnitRef | null> {
    const person = await this.prisma.person.findUnique({ where: { userId }, select: { id: true, mergedIntoId: true } });
    if (!person || person.mergedIntoId) return null;
    const slug = (await this.unitSlugsForPersons([person.id])).get(person.id);
    return slug ? this.prisma.familyUnit.findUnique({ where: { slug }, select: UNIT_REF }) : null;
  }

  /** F3-02 — each person's own family page: their couple unit, else their personal one. */
  async unitSlugsForPersons(personIds: string[]): Promise<Map<string, string>> {
    if (!personIds.length) return new Map();
    const units = await this.prisma.familyUnit.findMany({
      where: { OR: [
        { singlePersonId: { in: personIds } },
        { union: { OR: [{ partnerAId: { in: personIds } }, { partnerBId: { in: personIds } }] } },
      ] },
      select: { slug: true, createdAt: true, singlePersonId: true, union: { select: { partnerAId: true, partnerBId: true, status: true } } },
    });
    const byPerson = new Map<string, Parameters<typeof preferredUnitSlug>[0]>();
    const add = (pid: string | null | undefined, u: Parameters<typeof preferredUnitSlug>[0][number]) => {
      if (!pid || !personIds.includes(pid)) return;
      byPerson.set(pid, [...(byPerson.get(pid) ?? []), u]);
    };
    for (const u of units) {
      if (u.singlePersonId) add(u.singlePersonId, { slug: u.slug, kind: 'SINGLE', ended: false, createdAt: u.createdAt });
      if (u.union) {
        const entry = { slug: u.slug, kind: 'COUPLE' as const, ended: ENDED.includes(u.union.status), createdAt: u.createdAt };
        add(u.union.partnerAId, entry);
        add(u.union.partnerBId, entry);
      }
    }
    const out = new Map<string, string>();
    for (const [pid, list] of byPerson) {
      const slug = preferredUnitSlug(list);
      if (slug) out.set(pid, slug);
    }
    return out;
  }

  /**
   * F3-02 — graph view of a family page: the partners (or the single person)
   * and their relatives, each with a relation label and the slug of their own
   * page. Non-family viewers see PRIVATE living people as anonymous.
   */
  async view(slug: string, viewerId: string | null, up = 3, down = 2, mode = 'hukum') {
    const resolved = await this.resolve(slug);
    if (!resolved) throw new NotFoundException('Keluarga tidak ditemukan');
    const { unit } = resolved;
    const union = unit.unionId ? await this.prisma.union.findUnique({ where: { id: unit.unionId }, select: { partnerAId: true, partnerBId: true } }) : null;
    const members = [union?.partnerAId, union?.partnerBId, unit.singlePersonId].filter((x): x is string => !!x);
    if (!members.length) throw new NotFoundException('Keluarga ini belum terhubung ke silsilah');
    const clamp = (n: number) => Math.min(Math.max(n, 0), 10);
    const ids = [...new Set((await Promise.all(members.map((m) => this.graph.neighborhood(m, clamp(up), clamp(down))))).flat())];
    const [g, persons, viewer, slugs, maps] = await Promise.all([
      this.graph.loadGraph(ids),
      this.prisma.person.findMany({
        where: { id: { in: ids }, mergedIntoId: null },
        select: {
          id: true, displayName: true, sex: true, vitalStatus: true, photo: true, isPlaceholder: true, userId: true, privacy: true, birthDate: true, deathDate: true,
          user: { select: { username: true, status: true } }, burial: { select: { id: true } },
        },
      }),
      viewerId ? this.prisma.person.findUnique({ where: { userId: viewerId }, select: { id: true } }) : null,
      this.unitSlugsForPersons(ids),
      unit.treeId ? this.prisma.legacyNodeMap.findMany({ where: { treeId: unit.treeId, personId: { in: ids } }, select: { personId: true, nodeKey: true } }) : [],
    ]);
    const nodeOf = new Map(maps.map((m) => [m.personId, m.nodeKey]));
    const viewerIsFamily = !!viewer && ids.includes(viewer.id);
    const egoId = persons.find((p) => members.includes(p.id) && p.userId)?.id ?? members[0];
    const kinds = mode === 'khi' ? VIEW_MODES.nasab : VIEW_MODES[mode] ?? VIEW_MODES.hukum;
    // F5-04 — placeholder parents ("belum diketahui") never appear on a public
    // page: neither the node nor any label. Their lines vanish with them, and
    // F5-07's connectivity pass drops whoever is then cut off — nothing invented.
    const known = withoutPlaceholders(persons, g.parentages, g.unions);
    // F5-05 — the biological parents of an adopted child are private: hidden
    // from everyone but the child and the adoptive parents. Labels are computed
    // on the same restricted graph so they cannot leak the hidden lineage.
    const hidden = adoptionHiddenParentages(known.parentages, viewer?.id ?? null);
    const open = hidden.size
      ? { ...known, parentages: known.parentages.filter((_, i) => !hidden.has(i)) }
      : known;
    const viewGraph = { persons: g.persons, parentages: open.parentages, unions: open.unions };
    // F5-07 — the chosen lineage mode shapes the whole view: other parentage
    // kinds vanish, and so does anyone then disconnected from the members.
    // F5-07 KHI preset — display-only reading of KHI Ps. 100/171h: within the
    // biological view, a father→child link without a recorded union between the
    // parents is dropped (the child is nasab-linked to the mother alone).
    const preKhi = mode === 'khi'
      ? (() => {
          const maleIds = new Set(open.persons.filter((p) => (p as { sex?: string }).sex === 'MALE').map((p) => p.id));
          const excluded = khiExcludedParentages(open.parentages, open.unions, maleIds);
          return excluded.size ? { ...open, parentages: open.parentages.filter((_, i) => !excluded.has(i)) } : open;
        })()
      : open;
    const filtered = filterViewByMode(preKhi.persons, preKhi.parentages, preKhi.unions, members, kinds);
    return {
      unit: { slug: unit.slug, name: unit.name, redirectTo: resolved.redirectTo, members },
      egoId,
      viewerIsFamily,
      mode: VIEW_MODES[mode] ? mode : 'hukum',
      persons: filtered.persons.map(({ userId, user, burial, birthDate: _bd, deathDate: _dd, ...p }) => {
        // F5-08 — born >110 years ago without a death date counts as deceased: privacy is for the living.
        // F5-13 — living minors are anonymized for non-family viewers whatever the
        // privacy setting; PRIVATE adults only while plausibly alive (F5-08).
        const minor = underageLiving({ vitalStatus: p.vitalStatus, birthDate: _bd, deathDate: _dd });
        const adultPrivate = p.privacy === 'PRIVATE' && !assumedDeceased({ vitalStatus: p.vitalStatus, birthDate: _bd, deathDate: _dd });
        const hidden = !viewerIsFamily && (minor || adultPrivate) && !members.includes(p.id);
        return {
          ...p,
          ...(hidden ? { displayName: ANONYMOUS, photo: null, private: true } : {}),
          hasAccount: !!userId,
          /** PS-14 — almarhum/ah dengan data makam mendapat penanda di halaman keluarga. */
          hasBurial: !!burial,
          /** Family viewers only: whether the account is guardian-created and not yet activated. */
          earlyAccess: viewerIsFamily && user?.status === 'EARLY_ACCESS' ? true : undefined,
          username: hidden ? null : (user?.username ?? null),
          relation: relationOf(viewGraph, egoId, p.id, kinds),
          unitSlug: hidden ? null : (slugs.get(p.id) ?? null),
          /** Circle of this person in the page's tree (member card, "Apakah ini Anda?"). */
          nodeId: nodeOf.get(p.id) ?? null,
        };
      }),
      parentages: filtered.parentages,
      unions: filtered.unions,
    };
  }

  /** Units rendered from a tree (their profile mirrors the tree's family profile edits). */
  async updateProfileForTree(treeId: string, data: Partial<Record<(typeof UNIT_PROFILE_FIELDS)[number], unknown>>) {
    const fields = Object.fromEntries(Object.entries(data).filter(([k, v]) => (UNIT_PROFILE_FIELDS as readonly string[]).includes(k) && v !== undefined));
    if (!Object.keys(fields).length) return;
    await this.prisma.familyUnit.updateMany({ where: { treeId }, data: fields as never });
  }

  /** Rename a unit's slug; the old one keeps redirecting. */
  async renameSlug(unitId: string, slug: string) {
    await this.prisma.$transaction(async (tx) => {
      const unit = await tx.familyUnit.findUniqueOrThrow({ where: { id: unitId } });
      if (unit.slug === slug) return;
      await tx.familySlugAlias.deleteMany({ where: { slug } });
      await tx.familyUnit.update({ where: { id: unitId }, data: { slug } });
      await tx.familySlugAlias.create({ data: { slug: unit.slug, unitId } });
    });
  }
}
