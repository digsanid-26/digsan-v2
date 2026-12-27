import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, type Certainty, type ParentageKind, type UnionKind, type UnionStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/database/prisma.service';
import { slugify } from '../../common/utils/slug.util';
import { GenealogyService } from './genealogy.service';
import { GraphRepository, type Db } from './graph.repository';
import { relationOf, relationsOf } from './graph-rules.util';
import {
  PLACEHOLDER_PARENT, canDeletePerson, canEditRelation, planAddRelative, retractEffect, sanitizePositions,
  type AddRelativeInput, type RelationAuthority,
} from './graph-write.util';
import { PermissionService } from './permission.service';
import { decide, type PersonContext } from './permissions.util';
import { changesFrom, toPersonData } from './profile-change.util';
import { RelationService } from './relation.service';
import { FamilyUnitService } from './family-unit.service';

type Kind = 'PARENTAGE' | 'UNION';
export interface Actor { userId: string; roles: string[] }

export interface AddRelativeRequest extends Omit<AddRelativeInput, 'relativeId'> {
  /** Link an existing person (in my family) instead of creating one. */
  personId?: string;
  /** Link an account by username (its relation stays PROPOSED until they confirm). */
  username?: string;
  /** Profile of the new person (displayName, sex, birthDate, …); empty name = placeholder. */
  person?: Record<string, unknown>;
}

export interface RelationDetails {
  kind?: ParentageKind;
  certainty?: Certainty;
  birthOrder?: number | null;
  status?: UnionStatus;
  unionKind?: UnionKind;
  startDate?: string | null;
  endDate?: string | null;
}

const EDITOR_UP = 4;
const EDITOR_DOWN = 3;
const ADMIN = ['admin', 'super_admin'];
const TX = { timeout: 30_000, maxWait: 15_000 };

/**
 * F3-08a — writing the genealogy graph directly (mobile, then the new /tree
 * editor). Relations are asserted by the USER (GraphAssertion.userId), so the
 * legacy layout sync of their trees never retracts them. Rules are pure in
 * graph-write.util.ts; authority goes through permissions.util `decide()`.
 */
@Injectable()
export class GraphWriteService {
  private readonly logger = new Logger(GraphWriteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: GraphRepository,
    private readonly genealogy: GenealogyService,
    private readonly permissions: PermissionService,
    private readonly relations: RelationService,
    private readonly units: FamilyUnitService,
  ) {}

  /** Public read-side access to ensureEgo (e.g. GEDCOM export). */
  async ensureEgoPerson(userId: string): Promise<string> {
    return this.ensureEgo(this.prisma, userId);
  }

  /** The user's own Person; created from the account when they never drew a tree. */
  private async ensureEgo(db: Db, userId: string): Promise<string> {
    const own = await db.person.findUnique({ where: { userId }, select: { id: true } });
    if (own) return own.id;
    const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, avatar: true } });
    if (!user) throw new NotFoundException('Akun tidak ditemukan');
    const p = await db.person.create({
      data: { userId, displayName: user.name || 'Saya', photo: user.avatar, createdById: userId, isPlaceholder: false },
    });
    await db.personSteward.create({ data: { personId: p.id, userId, role: 'OWNER' } });
    return p.id;
  }

  private async scope(db: Db, egoId: string): Promise<Set<string>> {
    return new Set([egoId, ...(await this.graph.neighborhood(egoId, EDITOR_UP, EDITOR_DOWN, db))]);
  }

  // ─── Read: the editor's view ────────────────────────────────

  /** My family graph with relation ids, what I may do per person, what I assert, and my positions. */
  async editor(actor: Actor) {
    const egoId = await this.ensureEgo(this.prisma, actor.userId);
    const ids = [...(await this.scope(this.prisma, egoId))];
    const [g, persons, parentages, unions, myTrees, view, consents] = await Promise.all([
      this.graph.loadGraph(ids),
      this.prisma.person.findMany({
        where: { id: { in: ids }, mergedIntoId: null },
        select: {
          id: true, displayName: true, sex: true, vitalStatus: true, photo: true, isPlaceholder: true, privacy: true,
          birthDate: true, deathDate: true, birthPlace: true, birthDatePrecision: true, deathDatePrecision: true, userId: true, createdById: true, mergedIntoId: true,
          stewards: { select: { userId: true, role: true } }, user: { select: { status: true, createdById: true } },
          burial: { select: { id: true } },
          names: { select: { id: true, kind: true, value: true } },
        },
      }),
      this.prisma.parentage.findMany({ where: { parentId: { in: ids }, childId: { in: ids } } }),
      this.prisma.union.findMany({ where: { partnerAId: { in: ids }, OR: [{ partnerBId: { in: ids } }, { partnerBId: null }] } }),
      this.prisma.familyTree.findMany({ where: { userId: actor.userId }, select: { id: true } }),
      this.prisma.treeView.findUnique({ where: { userId: actor.userId } }),
      this.prisma.guardianConsent.findMany({ where: { requesterId: actor.userId, status: 'GRANTED' }, select: { targetUserId: true } }),
    ]);
    const relIds = [...parentages.map((p) => p.id), ...unions.map((u) => u.id)];
    const mine = await this.prisma.graphAssertion.findMany({
      where: { targetId: { in: relIds }, OR: [{ userId: actor.userId }, { treeId: { in: myTrees.map((t) => t.id) } }] },
      select: { kind: true, targetId: true, userId: true },
    });
    const consented = new Set(consents.map((c) => c.targetUserId));
    const inScope = new Set(ids);
    const assertedBy = (id: string) => mine.filter((a) => a.targetId === id).map((a) => (a.userId ? 'direct' : 'tree'));

    return {
      egoId,
      persons: persons.map(({ userId, createdById, mergedIntoId, stewards, user, burial, ...p }) => {
        const target: PersonContext = {
          personId: p.id, accountUserId: userId, accountStatus: user?.status ?? null, accountCreatedById: user?.createdById ?? null,
          vitalStatus: p.vitalStatus as 'LIVING' | 'DECEASED' | 'UNKNOWN', mergedIntoId,
          stewards: (stewards.length || userId ? stewards : [{ userId: createdById, role: 'PRIMARY' }]) as PersonContext['stewards'],
          actorHasConsent: !!userId && consented.has(userId), inActorFamily: inScope.has(p.id),
        };
        const edit = decide(actor, 'person.edit', target);
        const manage = decide(actor, 'person.manageStewards', target);
        // The editor is the writing tool: care relations (foster/guardian) get their labels too, so include their kinds.
        return { ...p, hasBurial: !!burial, hasAccount: !!userId, isMe: p.id === egoId, edit: edit.decision, manage: manage.decision, relation: relationOf(g, egoId, p.id, ['BIOLOGICAL', 'ADOPTIVE', 'FOSTER', 'GUARDIAN']),
          // F5-12 — all applicable kinship layers (e.g. a cousin one marries is both).
          relations: relationsOf(g, egoId, p.id, ['BIOLOGICAL', 'ADOPTIVE', 'FOSTER', 'GUARDIAN']).map((k) => ({ code: k.code, label: k.label })),
        };
      }),
      parentages: parentages.map((p) => ({
        id: p.id, parentId: p.parentId, childId: p.childId, kind: p.kind, certainty: p.certainty, status: p.status,
        unionId: p.unionId, birthOrder: p.birthOrder, startDate: p.startDate, endDate: p.endDate, mine: assertedBy(p.id),
      })),
      unions: unions.map((u) => ({
        id: u.id, aId: u.partnerAId, bId: u.partnerBId, kind: u.kind, status: u.status, confirmStatus: u.confirmStatus,
        startDate: u.startDate, endDate: u.endDate, mine: assertedBy(u.id),
      })),
      positions: (view?.positions as Record<string, { x: number; y: number }>) ?? {},
      positionsUpdatedAt: view?.updatedAt ?? null,
    };
  }

  // ─── Add a relative / link two people ──────────────────────

  async addRelative(actor: Actor, req: AddRelativeRequest) {
    if (!req.personId && !req.username && !req.person) throw new BadRequestException('Isi data orang baru atau pilih orang yang sudah ada');
    const notify = new Map<string, number>();
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('graph-write'))`;
      const egoId = await this.ensureEgo(tx, actor.userId);
      const scope = await this.scope(tx, egoId);
      if (!scope.has(req.of)) throw new ForbiddenException('Orang yang dituju bukan bagian dari keluarga Anda');
      for (const id of [req.otherParentId, ...(req.sharedParentIds ?? [])]) {
        if (id && !scope.has(id)) throw new ForbiddenException('Orang tua yang dipilih bukan bagian dari keluarga Anda');
      }
      let linked = req.personId ?? null;
      if (req.username) {
        const account = await tx.user.findFirst({ where: { username: req.username.replace(/^@/, '') }, select: { id: true } });
        if (!account) throw new NotFoundException('Akun dengan username itu tidak ditemukan');
        if (account.id === actor.userId) throw new BadRequestException('Tidak bisa menautkan akun Anda sendiri');
        linked = await this.ensureEgo(tx, account.id);
      } else if (req.personId) {
        const existing = await tx.person.findUnique({ where: { id: req.personId }, select: { mergedIntoId: true } });
        if (!existing || existing.mergedIntoId) throw new NotFoundException('Orang tidak ditemukan');
        // Accounts can be linked: the relation stays PROPOSED until they confirm (F2-03).
        if (!scope.has(req.personId)) throw new ForbiddenException('Orang itu bukan bagian dari keluarga Anda');
      }
      const relativeId = linked ?? '__new__';
      const g = await this.graph.loadGraph([...scope, ...(linked ? [linked] : [])], tx);
      const sex = req.person?.sex;
      const relativeSex = sex === 'MALE' || sex === 'FEMALE' ? sex : 'UNKNOWN';
      const planned = planAddRelative(g, { ...req, relativeId, relativeSex });
      if (!planned.ok) throw new BadRequestException(planned.error);
      const { plan } = planned;

      const idOf = new Map<string, string>();
      if (!linked) idOf.set('__new__', await this.createPerson(tx, actor.userId, req.person ?? {}));
      if (plan.placeholderParentId) {
        idOf.set(PLACEHOLDER_PARENT, await this.createPerson(tx, actor.userId, {}, 'UNKNOWN_PARENT'));
      }
      const id = (k: string) => idOf.get(k) ?? k;
      const created: { kind: Kind; id: string }[] = [];

      for (const u of plan.unions) {
        const unionId = await this.findOrCreateUnion(tx, actor.userId, id(u.aId), id(u.bId), u.status);
        created.push({ kind: 'UNION', id: unionId });
      }
      // F5-11 — a newly added child with no explicit order goes after the existing
      // children of its parent group, so siblings line up by age without anyone
      // numbering them. Computed across all the child's parents so both rows agree
      // even when a parent has children from another union.
      let nextOrder: number | null = null;
      const childRows = plan.parentages.filter((p) => id(p.childId) === id(relativeId) && p.parentId !== p.childId);
      if (childRows.length && childRows.some((p) => p.birthOrder == null)) {
        const sibs = await tx.parentage.findMany({ where: { parentId: { in: childRows.map((p) => id(p.parentId)) } }, select: { birthOrder: true } });
        nextOrder = Math.max(0, ...sibs.map((s) => s.birthOrder ?? 0)) + 1;
      }
      for (const p of plan.parentages) {
        const parentId = id(p.parentId), childId = id(p.childId);
        // The planner only saw my neighbourhood; the database has the last word on cycles.
        if (await this.graph.isAncestor(childId, parentId, tx)) throw new BadRequestException('Hubungan ini membuat seseorang menjadi leluhurnya sendiri');
        const unionId = p.union ? await this.unionBetween(tx, id(p.union[0]), id(p.union[1])) : null;
        const birthOrder = p.birthOrder ?? (childId === id(relativeId) ? nextOrder : null);
        const row = await tx.parentage.upsert({
          where: { parentId_childId_kind: { parentId, childId, kind: p.kind } },
          create: { parentId, childId, kind: p.kind, certainty: 'CONFIRMED', unionId, birthOrder, status: 'PROPOSED', proposedById: actor.userId },
          update: {},
        });
        created.push({ kind: 'PARENTAGE', id: row.id });
      }
      for (const c of created) {
        await tx.graphAssertion.createMany({ data: [{ userId: actor.userId, kind: c.kind, targetId: c.id }], skipDuplicates: true });
        const r = await this.relations.refresh(tx, c.kind, c.id);
        for (const u of r?.pending ?? []) if (u !== actor.userId) notify.set(u, (notify.get(u) ?? 0) + 1);
      }
      return {
        personId: id(relativeId),
        placeholderParentId: plan.placeholderParentId ? id(PLACEHOLDER_PARENT) : null,
        relations: created,
        warnings: plan.warnings.map((w) => w.message),
      };
    }, TX);
    await this.relations.notifyPendingBy(actor.userId, notify);
    // Couple units are derived from the graph itself (F3-08b) — a partner added
    // here never goes through a legacy tree sync.
    await this.units.syncUnionsFor([req.of, result.personId]).catch((e) => this.logger.warn(`unit sync after addRelative: ${e?.message}`));
    return result;
  }

  private async createPerson(tx: Db, actorId: string, input: Record<string, unknown>, placeholderKind?: 'UNKNOWN_PARENT') {
    const data = toPersonData(changesFrom(input, {}));
    const named = typeof data.displayName === 'string' && !!data.displayName;
    const p = await tx.person.create({
      data: {
        ...(data as Prisma.PersonUncheckedCreateInput),
        displayName: named ? (data.displayName as string) : placeholderKind ? 'Orang tua (belum diketahui)' : 'Belum diketahui',
        isPlaceholder: !named, placeholderKind: named ? null : (placeholderKind ?? 'UNFILLED_SLOT'), createdById: actorId,
      },
    });
    await tx.personSteward.create({ data: { personId: p.id, userId: actorId, role: 'PRIMARY' } });
    return p.id;
  }

  private async unionBetween(tx: Db, a: string, b: string) {
    return (await tx.union.findFirst({ where: { OR: [{ partnerAId: a, partnerBId: b }, { partnerAId: b, partnerBId: a }] }, orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id ?? null;
  }

  private async findOrCreateUnion(tx: Db, actorId: string, a: string, b: string, status: UnionStatus) {
    const found = await this.unionBetween(tx, a, b);
    if (found) return found;
    return (await tx.union.create({ data: { partnerAId: a, partnerBId: b, status, confirmStatus: 'PROPOSED', proposedById: actorId } })).id;
  }

  // ─── Name variants (F5-10) ─────────────────────────────────

  /** Add a recorded name variant (alias, nickname, married name, …). DIRECT authority only. */
  async addName(actor: Actor, personId: string, kind: string, value: string) {
    const verdict = await this.permissions.can(actor, 'person.edit', personId);
    if (verdict.decision !== 'DIRECT') throw new ForbiddenException(verdict.decision === 'PROPOSAL' ? 'Perubahan nama untuk orang ini perlu persetujuan pengelolanya' : verdict.reason);
    const trimmed = value.trim();
    if (trimmed.length < 2) throw new BadRequestException('Nama terlalu pendek');
    const KINDS = ['BIRTH', 'MARRIED', 'NICKNAME', 'RELIGIOUS', 'TITLE', 'CLAN', 'ALIAS'];
    if (!KINDS.includes(kind)) throw new BadRequestException('Jenis nama tidak dikenal');
    const person = await this.prisma.person.findUnique({ where: { id: personId }, select: { mergedIntoId: true } });
    if (!person || person.mergedIntoId) throw new NotFoundException('Orang tidak ditemukan');
    const existing = await this.prisma.personName.findFirst({ where: { personId, value: { equals: trimmed, mode: 'insensitive' } } });
    if (existing) return existing;
    return this.prisma.personName.create({ data: { personId, kind, value: trimmed } });
  }

  async removeName(actor: Actor, personId: string, nameId: string) {
    const verdict = await this.permissions.can(actor, 'person.edit', personId);
    if (verdict.decision !== 'DIRECT') throw new ForbiddenException(verdict.decision === 'PROPOSAL' ? 'Perubahan nama untuk orang ini perlu persetujuan pengelolanya' : verdict.reason);
    const row = await this.prisma.personName.findFirst({ where: { id: nameId, personId } });
    if (!row) throw new NotFoundException('Nama tidak ditemukan');
    await this.prisma.personName.delete({ where: { id: nameId } });
    return { removed: true };
  }

  // ─── Change / remove a relation ────────────────────────────

  private async authority(db: Db, actor: Actor, kind: Kind, id: string): Promise<RelationAuthority & { ends: string[] }> {
    const rel = kind === 'PARENTAGE'
      ? await db.parentage.findUnique({ where: { id }, select: { parentId: true, childId: true } })
      : await db.union.findUnique({ where: { id }, select: { partnerAId: true, partnerBId: true } });
    if (!rel) throw new NotFoundException('Hubungan tidak ditemukan');
    const ends = ('parentId' in rel ? [rel.parentId, rel.childId] : [rel.partnerAId, rel.partnerBId]).filter((x): x is string => !!x);
    const assertions = await db.graphAssertion.findMany({ where: { kind, targetId: id }, select: { userId: true, tree: { select: { userId: true } } } });
    const users = new Set(assertions.map((a) => a.userId ?? a.tree?.userId).filter((u): u is string => !!u));
    return {
      ends,
      actorAsserts: users.has(actor.userId),
      otherAsserters: [...users].filter((u) => u !== actor.userId).length,
      actorIsApprover: (await this.permissions.approvers(ends, db)).includes(actor.userId),
      isAdmin: actor.roles.some((r) => ADMIN.includes(r)),
    };
  }

  async updateRelation(actor: Actor, kind: Kind, id: string, d: RelationDetails) {
    const auth = await this.authority(this.prisma, actor, kind, id);
    const verdict = canEditRelation(auth);
    if (!verdict.ok) throw new ForbiddenException(verdict.error);
    const date = (v: string | null | undefined) => (v === undefined ? undefined : v === null ? null : new Date(v));
    if (kind === 'PARENTAGE') {
      const data: Prisma.ParentageUpdateInput = {
        ...(d.kind && { kind: d.kind }), ...(d.certainty && { certainty: d.certainty }),
        ...(d.birthOrder !== undefined && { birthOrder: d.birthOrder }),
        ...(d.startDate !== undefined && { startDate: date(d.startDate) }), ...(d.endDate !== undefined && { endDate: date(d.endDate) }),
        version: { increment: 1 },
      };
      try {
        await this.prisma.parentage.update({ where: { id }, data });
        // The child's order is one fact: mirror it onto the other parent's row so
        // both rows of the same child always agree (F5-11).
        if (d.birthOrder !== undefined) {
          const row = await this.prisma.parentage.findUnique({ where: { id }, select: { childId: true, parentId: true, kind: true } });
          if (row) {
            await this.prisma.parentage.updateMany({
              where: { childId: row.childId, parentId: { not: row.parentId }, kind: row.kind },
              data: { birthOrder: d.birthOrder },
            });
          }
        }
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('Hubungan dengan jenis ini sudah tercatat');
        throw err;
      }
    } else {
      await this.prisma.union.update({
        where: { id },
        data: {
          ...(d.status && { status: d.status }), ...(d.unionKind && { kind: d.unionKind }),
          ...(d.startDate !== undefined && { startDate: date(d.startDate) }), ...(d.endDate !== undefined && { endDate: date(d.endDate) }),
          version: { increment: 1 },
        },
      });
    }
    return { kind, id, updated: true };
  }

  async retractRelation(actor: Actor, kind: Kind, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('graph-write'))`;
      const auth = await this.authority(tx, actor, kind, id);
      const effect = retractEffect(auth);
      if (!effect.ok) throw new ForbiddenException(effect.error);
      if (effect.withdraw) {
        const removed = await tx.graphAssertion.deleteMany({ where: { kind, targetId: id, userId: actor.userId } });
        if (!removed.count && !effect.reject) {
          // Only my legacy tree draws it; the next save of that tree would bring it back.
          throw new ConflictException('Hubungan ini berasal dari silsilah lama Anda; hapus lingkarannya di editor silsilah');
        }
      }
      if (effect.reject) {
        await tx.relationConfirmation.upsert({
          where: { kind_targetId_userId: { kind, targetId: id, userId: actor.userId } },
          update: { approve: false }, create: { kind, targetId: id, userId: actor.userId, approve: false },
        });
      }
      if (!(await tx.graphAssertion.count({ where: { kind, targetId: id } }))) {
        if (kind === 'PARENTAGE') await tx.parentage.deleteMany({ where: { id } });
        else {
          await tx.union.deleteMany({ where: { id } });
          await this.units.unionRetracted(id, tx);
        }
        await tx.relationConfirmation.deleteMany({ where: { kind, targetId: id } });
        return { kind, id, removed: true };
      }
      const r = await this.relations.refresh(tx, kind, id);
      return { kind, id, removed: false, status: r?.status ?? null };
    }, TX);
  }

  // ─── Delete a person ───────────────────────────────────────

  async deletePerson(actor: Actor, personId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('graph-write'))`;
      const p = await tx.person.findUnique({
        where: { id: personId },
        select: { userId: true, mergedIntoId: true, createdById: true, stewards: { select: { userId: true } }, _count: { select: { legacyNodes: true } } },
      });
      if (!p || p.mergedIntoId) throw new NotFoundException('Orang tidak ditemukan');
      const rels = [
        ...(await tx.parentage.findMany({ where: { OR: [{ parentId: personId }, { childId: personId }] }, select: { id: true } })).map((r) => ({ kind: 'PARENTAGE' as const, id: r.id })),
        ...(await tx.union.findMany({ where: { OR: [{ partnerAId: personId }, { partnerBId: personId }] }, select: { id: true } })).map((r) => ({ kind: 'UNION' as const, id: r.id })),
      ];
      const assertedByOthers = rels.length
        ? await tx.graphAssertion.count({ where: { targetId: { in: rels.map((r) => r.id) }, OR: [{ userId: null }, { userId: { not: actor.userId } }] } })
        : 0;
      const stewards = p.stewards.length ? p.stewards.map((s) => s.userId) : [p.createdById];
      const verdict = canDeletePerson({ hasAccount: !!p.userId, stewardUserIds: stewards, actorId: actor.userId, assertedByOthers, legacyCircles: p._count.legacyNodes });
      if (!verdict.ok) throw new ForbiddenException(verdict.error);
      for (const r of rels) {
        await tx.graphAssertion.deleteMany({ where: { kind: r.kind, targetId: r.id } });
        await tx.relationConfirmation.deleteMany({ where: { kind: r.kind, targetId: r.id } });
      }
      await tx.person.delete({ where: { id: personId } });
      this.logger.log(`Person ${personId} deleted by ${actor.userId} (${rels.length} relations)`);
      return { personId, deleted: true, relationsRemoved: rels.length };
    }, TX);
  }

  // ─── Early access (account for a relative without one) ────────

  /**
   * F3-08b — graph-native early access: a super_user who manages a person
   * without an account creates login credentials for them. The account is
   * linked straight to the Person (`userId`), the creator becomes its
   * guardian (`User.createdById`) — the authority matrix already routes
   * decisions on early-access people through their guardian.
   */
  async createEarlyAccess(actor: Actor, personId: string, dto: { email: string; password: string; phone?: string }) {
    if (!actor.roles.includes('super_user')) throw new ForbiddenException('Hanya super_user yang dapat membuat early access');
    const person = await this.prisma.person.findUnique({
      where: { id: personId },
      select: { id: true, userId: true, mergedIntoId: true, displayName: true },
    });
    if (!person || person.mergedIntoId) throw new NotFoundException('Orang tidak ditemukan');
    if (person.userId) throw new BadRequestException('Orang ini sudah memiliki akun');
    const verdict = await this.permissions.can(actor, 'person.manageStewards', personId);
    if (verdict.decision !== 'DIRECT') throw new ForbiddenException('Hanya pengelola utama orang ini yang dapat membuatkan akun');
    if (await this.prisma.user.findUnique({ where: { email: dto.email } })) throw new ConflictException('Email sudah terdaftar');
    if (dto.phone && (await this.prisma.user.findUnique({ where: { phone: dto.phone } }))) throw new ConflictException('Nomor telepon sudah terdaftar');

    const username = await this.uniqueUsername(person.displayName);
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: dto.email, name: person.displayName, username, passwordHash,
          phone: dto.phone || null, status: 'EARLY_ACCESS', createdById: actor.userId,
        },
      });
      const role = await tx.role.findUnique({ where: { name: 'user' } });
      if (role) await tx.userRole.create({ data: { userId: created.id, roleId: role.id } });
      await tx.person.update({ where: { id: personId }, data: { userId: created.id, isPlaceholder: false, placeholderKind: null, version: { increment: 1 } } });
      return created;
    });

    // Relations touching them now end at an account — recompute who must confirm.
    for (const rel of await this.prisma.parentage.findMany({ where: { OR: [{ parentId: personId }, { childId: personId }] }, select: { id: true } })) {
      await this.relations.refresh(this.prisma, 'PARENTAGE', rel.id);
    }
    for (const rel of await this.prisma.union.findMany({ where: { OR: [{ partnerAId: personId }, { partnerBId: personId }] }, select: { id: true } })) {
      await this.relations.refresh(this.prisma, 'UNION', rel.id);
    }
    this.logger.log(`Early access @${username} created for person ${personId} by ${actor.userId}`);
    return { message: 'Early access berhasil dibuat', publicProfileUrl: `/id/${username}`, user: { id: user.id, email: user.email, name: user.name, username, status: user.status } };
  }

  private async uniqueUsername(base: string): Promise<string> {
    const root = slugify(base, 'user');
    for (let n = 1; ; n += 1) {
      const candidate = n === 1 ? root : `${root}-${n}`;
      if (!(await this.prisma.user.findUnique({ where: { username: candidate }, select: { id: true } }))) return candidate;
    }
  }

  // ─── Editor positions (TreeView) ───────────────────────────

  async savePositions(actor: Actor, positions: unknown, baseUpdatedAt?: string | null) {
    const egoId = await this.ensureEgo(this.prisma, actor.userId);
    const visible = await this.scope(this.prisma, egoId);
    const clean = sanitizePositions(positions, visible);
    const current = await this.prisma.treeView.findUnique({ where: { userId: actor.userId } });
    if (!current) {
      const created = await this.prisma.treeView.create({ data: { userId: actor.userId, positions: clean } });
      return { positions: clean, updatedAt: created.updatedAt };
    }
    // Compare-and-swap like the legacy layout: a stale editor must reload first.
    const base = baseUpdatedAt ? new Date(baseUpdatedAt) : null;
    const res = await this.prisma.treeView.updateMany({
      where: { userId: actor.userId, ...(base && { updatedAt: base }) },
      data: { positions: clean },
    });
    if (!res.count) throw new ConflictException('Susunan silsilah sudah diubah di perangkat lain; muat ulang dulu');
    const saved = await this.prisma.treeView.findUniqueOrThrow({ where: { userId: actor.userId } });
    return { positions: clean, updatedAt: saved.updatedAt };
  }
}
