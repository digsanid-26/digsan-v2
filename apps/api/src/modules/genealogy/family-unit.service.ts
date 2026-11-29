import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { slugify } from '../../common/utils/slug.util';
import type { Db } from './graph.repository';
import { fillProfile, planUnit, UNIT_PROFILE_FIELDS, type UnitRef } from './family-unit.util';

const UNIT_REF = { id: true, slug: true, unionId: true, singlePersonId: true, treeId: true, createdAt: true } as const;

/**
 * F3-01 — public family pages (FamilyUnit). One unit per couple (Union) or per
 * person without a partner, derived from the graph after every tree sync.
 * Replaces FamilyNodeMember + sharedFamilySlug for "which page is whose".
 */
@Injectable()
export class FamilyUnitService {
  private readonly logger = new Logger(FamilyUnitService.name);

  constructor(private readonly prisma: PrismaService) {}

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

    let keepId = plan.keepId;
    if (!keepId) {
      const name = this.familyName(tree);
      const slug = plan.slug ?? (await this.uniqueSlug(db, name.endsWith('-fam') ? name : `${name}-fam`));
      const created = await db.familyUnit.create({
        data: {
          slug, name, ...plan.set,
          description: tree.description, coverImage: tree.coverImage, familyImage: tree.familyImage, familyBio: tree.familyBio,
          marriageDate: tree.marriageDate, marriageStatus: tree.marriageStatus, headName: tree.headName,
        },
      });
      keepId = created.id;
      this.logger.log(`Family unit "${slug}" created for tree ${treeId}`);
    } else {
      await db.familyUnit.update({ where: { id: keepId }, data: plan.set });
    }

    for (const id of plan.absorb) await this.absorb(db, keepId, id);
    for (const slug of plan.aliases) await this.addAlias(db, keepId, slug);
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

  /** The page a user belongs to: their most recent couple unit, else their personal one. */
  async primaryForUser(userId: string): Promise<UnitRef | null> {
    const person = await this.prisma.person.findUnique({ where: { userId }, select: { id: true, mergedIntoId: true } });
    if (!person || person.mergedIntoId) return null;
    const couple = await this.prisma.familyUnit.findFirst({
      where: { union: { OR: [{ partnerAId: person.id }, { partnerBId: person.id }], status: { notIn: ['DIVORCED', 'ANNULLED'] } } },
      orderBy: { createdAt: 'desc' }, select: UNIT_REF,
    });
    return couple ?? (await this.prisma.familyUnit.findUnique({ where: { singlePersonId: person.id }, select: UNIT_REF }));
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
