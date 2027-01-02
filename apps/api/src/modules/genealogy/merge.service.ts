import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, type Certainty, type ParentageKind, type UnionKind, type UnionStatus } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { GraphRepository, type Db } from './graph.repository';
import { chooseSurvivor, findMergeCandidates, mergeBlocker, type CandidatePair, type MergePerson } from './merge-rules.util';
import { GenealogyService } from './genealogy.service';
import { PermissionService } from './permission.service';
import { RelationService } from './relation.service';
import { FamilyUnitService } from './family-unit.service';
import { demoUserIds, withoutDemoPairs } from './demo-family.util';

/** F3-08 — a relation users asserted directly, recorded so unmerge can give it back. */
type DirectRelation =
  | { kind: 'PARENTAGE'; users: string[]; parentId: string; childId: string; parentageKind: ParentageKind; certainty: Certainty; birthOrder: number | null }
  | { kind: 'UNION'; users: string[]; aId: string; bId: string | null; status: UnionStatus; unionKind: UnionKind };

type Notifier = Pick<NotificationService, 'create' | 'sendPushSafe'>;

const PERSON_SELECT = {
  id: true, displayName: true, sex: true, isPlaceholder: true, userId: true, photo: true, vitalStatus: true,
  birthDate: true, birthPlace: true, deathDate: true, mergedIntoId: true, createdAt: true,
  names: { select: { value: true } },
  burial: { select: { id: true } },
} as const;

/**
 * F2-04 / F2-06 — duplicate detection and consent-based merging of Persons.
 *
 * A candidate needs the approval of every steward of BOTH Persons (for an
 * account Person that is the account itself). Merging rewires relationships,
 * legacy node maps and assertions onto the surviving Person and leaves the
 * other as a tombstone (`mergedIntoId`) with a revision for audit.
 */
@Injectable()
export class MergeService {
  private readonly logger = new Logger(MergeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: GraphRepository,
    private readonly notifications: NotificationService,
    private readonly permissions: PermissionService,
    private readonly relations: RelationService,
    private readonly units: FamilyUnitService,
  ) {}

  /** For scripts without the Nest container (no notifications). */
  static standalone(prisma: PrismaService, graph: GraphRepository) {
    const noop: Notifier = { create: async () => null as any, sendPushSafe: async () => undefined };
    const permissions = new PermissionService(prisma, new GenealogyService(prisma, graph), graph);
    return new MergeService(prisma, graph, noop as NotificationService, permissions, RelationService.standalone(prisma, permissions), new FamilyUnitService(prisma, graph));
  }

  private async loadPersons(db: Db) {
    const persons = await db.person.findMany({ select: PERSON_SELECT });
    return new Map<string, MergePerson & Record<string, any>>(
      persons.map((p) => [p.id, { ...p, hasBurial: !!(p as { burial?: unknown }).burial, nameVariants: p.names.map((n) => n.value) }]),
    );
  }

  /** Authority matrix (F2-01): account itself, early-access guardian, or every steward. */
  private approversOf(personIds: string[], db: Db = this.prisma): Promise<string[]> {
    return this.permissions.approvers(personIds, db);
  }

  /** Detect candidates over the whole graph; create new ones and notify their approvers. */
  async detect(): Promise<{ open: number; created: number }> {
    const g = await this.graph.loadAll();
    const persons = await this.loadPersons(this.prisma);
    const pairs = findMergeCandidates(g, persons);
    const created = await this.proposePairs(pairs, persons);

    // Candidates whose people were merged/removed meanwhile are obsolete.
    const open = await this.prisma.mergeCandidate.findMany({ where: { status: 'OPEN' } });
    for (const c of open) {
      const a = persons.get(c.personAId);
      const b = persons.get(c.personBId);
      if (!a || !b || a.mergedIntoId || b.mergedIntoId) {
        await this.prisma.mergeCandidate.update({ where: { id: c.id }, data: { status: 'OBSOLETE', resolvedAt: new Date() } });
      }
    }
    const openCount = await this.prisma.mergeCandidate.count({ where: { status: 'OPEN' } });
    if (created) this.logger.log(`Merge detection: ${created} new candidate(s), ${openCount} open`);
    return { open: openCount, created };
  }

  /** Fire-and-forget detection (after a dual-write sync). */
  detectInBackground() {
    this.detect().catch((err) => this.logger.error(`Merge detection failed: ${err}`));
  }

  /**
   * Create/refresh candidates from externally computed pairs. Shared by the
   * structural detection and the AI-24 semantic scan: both honour the same
   * rules — never re-propose what people already rejected or merged, never
   * merge automatically.
   */
  private async proposePairs(allPairs: CandidatePair[], persons: Map<string, MergePerson & Record<string, any>>): Promise<number> {
    // Keluarga demo publik adalah data fiktif — tidak pernah diusulkan sebagai duplikat orang nyata.
    const demoUsers = new Set(await demoUserIds(this.prisma));
    const demoPersons = demoUsers.size
      ? new Set((await this.prisma.person.findMany({ where: { createdById: { in: [...demoUsers] } }, select: { id: true } })).map((p) => p.id))
      : new Set<string>();
    const pairs = withoutDemoPairs(allPairs, (id) => demoPersons.has(id));
    let created = 0;
    for (const pair of pairs) {
      const existing = await this.prisma.mergeCandidate.findUnique({
        where: { personAId_personBId: { personAId: pair.personAId, personBId: pair.personBId } },
      });
      if (existing) {
        if (existing.status === 'OPEN') {
          // Structural rows keep their own reasons; semantic additions merge in.
          const merged = [...new Set([...(existing.reasons as string[]), ...pair.reasons])];
          await this.prisma.mergeCandidate.update({ where: { id: existing.id }, data: { score: Math.max(existing.score, pair.score), reasons: merged } });
        }
        continue; // never re-propose what people already rejected or merged
      }
      let candidate;
      try {
        candidate = await this.prisma.mergeCandidate.create({
          data: { personAId: pair.personAId, personBId: pair.personBId, score: pair.score, reasons: pair.reasons },
        });
      } catch (err) {
        // A concurrent detection created it first — nothing to do.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
        throw err;
      }
      created += 1;
      await this.notifyApprovers(candidate.id, persons.get(pair.personAId)!, persons.get(pair.personBId)!);
    }
    return created;
  }

  /**
   * AI-24 — propose pairs found by the semantic (embedding) scan. The scan
   * already filtered every hard blocker through the same mergeBlocker rules;
   * this entry point only persists them under the exact same candidate rules
   * as structural detection.
   */
  async proposeSemantic(pairs: CandidatePair[]): Promise<{ created: number }> {
    const persons = await this.loadPersons(this.prisma);
    const created = await this.proposePairs(pairs, persons);
    if (created) this.logger.log(`Semantic merge detection: ${created} new candidate(s)`);
    return { created };
  }

  private async notifyApprovers(candidateId: string, a: MergePerson, b: MergePerson) {
    for (const userId of await this.approversOf([a.id, b.id])) {
      this.notifications.create({
        userId,
        type: 'SYSTEM' as any,
        title: 'Kemungkinan orang yang sama',
        message: `"${a.displayName}" dan "${b.displayName}" tampaknya orang yang sama yang tercatat dua kali di silsilah. Gabungkan?`,
        data: { kind: 'MERGE_CANDIDATE', candidateId },
      }).catch(() => undefined);
      // F5-14 — push shows on the lock screen: keep it free of names; the in-app
      // notification above carries the detail for the steward's eyes only.
      this.notifications.sendPushSafe(userId, 'Kemungkinan orang yang sama', 'Satu kemungkinan duplikat di silsilah Anda menunggu tinjauan — buka Digsan.').catch(() => undefined);
    }
  }

  /** Open candidates the user is asked to decide on, with context to decide. */
  async listForUser(userId: string) {
    const stewardOf = await this.permissions.managedPersonIds(userId);
    if (!stewardOf.length) return [];
    const candidates = await this.prisma.mergeCandidate.findMany({
      where: { status: 'OPEN', OR: [{ personAId: { in: stewardOf } }, { personBId: { in: stewardOf } }] },
      include: { approvals: true },
      orderBy: { score: 'desc' },
    });
    const out = [];
    for (const c of candidates) {
      const [a, b] = await Promise.all([this.describe(c.personAId), this.describe(c.personBId)]);
      // One side was linked to an existing person / merged meanwhile → nothing left to decide.
      if (!a || !b || a.mergedIntoId || b.mergedIntoId) {
        await this.prisma.mergeCandidate.update({ where: { id: c.id }, data: { status: 'OBSOLETE', resolvedAt: new Date() } });
        continue;
      }
      const approvers = await this.approversOf([c.personAId, c.personBId]);
      if (!approvers.includes(userId)) continue;
      out.push({
        id: c.id,
        score: c.score,
        reasons: c.reasons,
        personA: a,
        personB: b,
        sharedChildren: await this.sharedChildren(c.personAId, c.personBId),
        myDecision: c.approvals.find((x) => x.userId === userId)?.approve ?? null,
        approvalsNeeded: approvers.length,
        approvalsGiven: c.approvals.filter((x) => x.approve).length,
      });
    }
    return out;
  }

  private async describe(personId: string) {
    const p = await this.prisma.person.findUnique({
      where: { id: personId },
      select: { id: true, displayName: true, sex: true, isPlaceholder: true, photo: true, userId: true, mergedIntoId: true, legacyNodes: { select: { tree: { select: { user: { select: { name: true } } } } } } },
    });
    if (!p) return null;
    const { userId, legacyNodes, ...rest } = p;
    return { ...rest, hasAccount: !!userId, drawnBy: [...new Set(legacyNodes.map((n) => n.tree.user?.name).filter(Boolean))] };
  }

  private async sharedChildren(aId: string, bId: string) {
    const [ca, cb] = await Promise.all([
      this.prisma.parentage.findMany({ where: { parentId: aId }, select: { childId: true } }),
      this.prisma.parentage.findMany({ where: { parentId: bId }, select: { childId: true } }),
    ]);
    const shared = ca.map((x) => x.childId).filter((id) => cb.some((y) => y.childId === id));
    if (!shared.length) return [];
    return (await this.prisma.person.findMany({ where: { id: { in: shared } }, select: { displayName: true } })).map((p) => p.displayName);
  }

  /**
   * Graph-native claim (F3-08 lanjutan): "orang di halaman keluarga ini adalah saya".
   * Implemented as a merge proposal ego↔target that the claimant pre-approves;
   * the target person's stewards decide through the normal merge approval flow
   * (notifications, undo, and relation rewiring all reuse the merge machinery).
   */
  async claimPerson(userId: string, targetPersonId: string) {
    const target = await this.prisma.person.findUnique({
      where: { id: targetPersonId },
      select: { id: true, displayName: true, userId: true, mergedIntoId: true, isPlaceholder: true },
    });
    if (!target || target.mergedIntoId) throw new NotFoundException('Orang tidak ditemukan');
    if (target.userId) throw new ConflictException('Orang ini sudah terhubung dengan sebuah akun');
    if (target.isPlaceholder) throw new BadRequestException('Orang ini hanya penanda sementara dan tidak bisa diklaim');
    const creator = await this.prisma.person.findUnique({ where: { id: targetPersonId }, select: { createdById: true } });
    if (creator && (await demoUserIds(this.prisma)).includes(creator.createdById)) {
      throw new ForbiddenException('Ini keluarga demo berisi data fiktif — tidak bisa diklaim. Buat silsilah keluarga Anda sendiri untuk mencoba fitur ini.');
    }

    // The claimant's own Person; created from the account when they never drew a tree.
    let ego = await this.prisma.person.findUnique({ where: { userId }, select: { id: true } });
    if (!ego) {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true, avatar: true } });
      if (!user) throw new NotFoundException('Akun tidak ditemukan');
      ego = await this.prisma.person.create({
        data: { userId, displayName: user.name || 'Saya', photo: user.avatar, createdById: userId, isPlaceholder: false },
        select: { id: true },
      });
      await this.prisma.personSteward.create({ data: { personId: ego.id, userId, role: 'OWNER' } });
    }
    if (ego.id === target.id) throw new BadRequestException('Orang ini sudah terhubung dengan akun Anda');

    // Ordered pair matches the unique index (detection uses sorted ids).
    const [personAId, personBId] = [ego.id, target.id].sort();
    let candidate = await this.prisma.mergeCandidate.findUnique({
      where: { personAId_personBId: { personAId, personBId } },
    });
    if (candidate && candidate.status !== 'OPEN') {
      // A rejected/obsolete pair may be proposed again when a human explicitly claims it.
      candidate = await this.prisma.mergeCandidate.update({
        where: { id: candidate.id },
        data: { status: 'OPEN', score: 1, reasons: ['Klaim: pengguna menyatakan ini adalah dirinya'], resolvedAt: null },
      });
    }
    if (!candidate) {
      candidate = await this.prisma.mergeCandidate.create({
        data: { personAId, personBId, score: 1, reasons: ['Klaim: pengguna menyatakan ini adalah dirinya'] },
      });
    }

    // Notify the target's stewards with claim-specific wording (skip the claimant).
    for (const approver of await this.approversOf([personAId, personBId])) {
      if (approver === userId) continue;
      this.notifications.create({
        userId: approver,
        type: 'SYSTEM' as any,
        title: 'Klaim profil keluarga',
        message: `Seseorang menyatakan bahwa "${target.displayName}" adalah dirinya dan meminta persetujuan Anda untuk menghubungkan akunnya.`,
        data: { kind: 'MERGE_CANDIDATE', candidateId: candidate.id, claim: true },
      }).catch(() => undefined);
      this.notifications.sendPushSafe(approver, 'Klaim profil keluarga', `"${target.displayName}" diklaim sebagai diri seseorang — setujui?`).catch(() => undefined);
    }
    // The claimant approves immediately; the merge executes once every approver agrees.
    return this.decide(userId, candidate.id, true);
  }

  /** Approve or reject; when every approver agreed the merge executes. */
  async decide(userId: string, candidateId: string, approve: boolean) {
    const candidate = await this.prisma.mergeCandidate.findUnique({ where: { id: candidateId }, include: { approvals: true } });
    if (!candidate) throw new NotFoundException('Usulan penggabungan tidak ditemukan');
    if (candidate.status !== 'OPEN') throw new BadRequestException('Usulan ini sudah diputuskan');
    const alive = await this.prisma.person.count({ where: { id: { in: [candidate.personAId, candidate.personBId] }, mergedIntoId: null } });
    if (alive !== 2) {
      await this.prisma.mergeCandidate.update({ where: { id: candidateId }, data: { status: 'OBSOLETE', resolvedAt: new Date() } });
      throw new BadRequestException('Usulan ini sudah tidak berlaku (data telah dihubungkan atau digabung)');
    }
    const approvers = await this.approversOf([candidate.personAId, candidate.personBId]);
    if (!approvers.includes(userId)) throw new ForbiddenException('Anda bukan pengelola salah satu orang ini');

    await this.prisma.mergeApproval.upsert({
      where: { candidateId_userId: { candidateId, userId } },
      create: { candidateId, userId, approve },
      update: { approve },
    });

    if (!approve) {
      await this.prisma.mergeCandidate.update({ where: { id: candidateId }, data: { status: 'REJECTED', resolvedAt: new Date() } });
      return { id: candidateId, status: 'REJECTED' as const };
    }

    const yes = new Set((await this.prisma.mergeApproval.findMany({ where: { candidateId, approve: true } })).map((a) => a.userId));
    if (!approvers.every((u) => yes.has(u))) {
      return { id: candidateId, status: 'OPEN' as const, waitingFor: approvers.filter((u) => !yes.has(u)).length };
    }
    const keepPersonId = await this.executeMerge(candidateId);
    // Rewired unions may lack a public page — derive them from the graph (F3-08b).
    await this.units.syncUnionsFor([keepPersonId]).catch((e) => this.logger.warn(`unit sync after merge: ${e?.message}`));
    this.detectInBackground();
    return { id: candidateId, status: 'MERGED' as const, keepPersonId };
  }

  /** Merge the two Persons of a candidate. Returns the surviving Person id. */
  async executeMerge(candidateId: string): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('graph-merge'))`;
      const candidate = await tx.mergeCandidate.findUnique({ where: { id: candidateId } });
      if (!candidate || candidate.status !== 'OPEN') throw new BadRequestException('Usulan ini sudah diputuskan');

      const persons = await this.loadPersons(tx);
      const g = await this.graph.loadGraph(
        await this.graph.relationSubgraphIds(candidate.personAId, candidate.personBId, 60, tx),
        tx,
      );
      const blocker = mergeBlocker(g, persons, candidate.personAId, candidate.personBId);
      if (blocker) throw new ConflictException(`Tidak dapat digabung: ${blocker}`);

      const [keep, drop] = chooseSurvivor(persons.get(candidate.personAId)!, persons.get(candidate.personBId)!);
      // Everything needed to undo this merge later (F2-06 unmerge).
      const undo = {
        maps: (await tx.legacyNodeMap.findMany({ where: { personId: drop.id }, select: { id: true } })).map((m) => m.id),
        names: (await tx.personName.findMany({ where: { personId: drop.id }, select: { id: true } })).map((n) => n.id),
        proposals: (await tx.changeProposal.findMany({ where: { personId: drop.id, status: 'PENDING' }, select: { id: true } })).map((x) => x.id),
        dropStewards: await tx.personSteward.findMany({ where: { personId: drop.id }, select: { userId: true, role: true, grantedById: true } }),
        keepStewards: (await tx.personSteward.findMany({ where: { personId: keep.id }, select: { userId: true } })).map((s) => s.userId),
        alias: null as string | null,
        // F3-08 — relations asserted directly by users have no tree to rebuild them from.
        direct: await this.directRelationsOf(tx, drop.id),
        keepDirect: await this.directRelationsOf(tx, keep.id),
        // PS-12 — makam ikut berpindah; dua makam tidak pernah digabung mesin (blocker).
        burialId: (await tx.burial.findUnique({ where: { personId: drop.id }, select: { id: true } }))?.id ?? null,
      };
      if (undo.burialId && (await tx.burial.findUnique({ where: { personId: keep.id }, select: { id: true } }))) {
        throw new ConflictException('Keduanya memiliki data makam — keluarga harus memutuskan dulu makam mana yang benar');
      }
      const namesBefore = new Set((await tx.personName.findMany({ where: { personId: keep.id }, select: { id: true } })).map((n) => n.id));
      const filled = await this.fillProfile(tx, keep, drop);
      undo.alias = (await tx.personName.findFirst({ where: { personId: keep.id, id: { notIn: [...namesBefore, ...undo.names] } }, select: { id: true } }))?.id ?? null;
      await this.rewire(tx, keep.id, drop.id);
      if (undo.burialId) await tx.burial.update({ where: { id: undo.burialId }, data: { personId: keep.id } });

      await tx.person.update({ where: { id: drop.id }, data: { mergedIntoId: keep.id, version: { increment: 1 } } });
      // The survivor may be an account the merged relations never asked: recompute (F2-03).
      for (const p of await tx.parentage.findMany({ where: { OR: [{ parentId: keep.id }, { childId: keep.id }] }, select: { id: true } })) {
        await this.relations.refresh(tx, 'PARENTAGE', p.id);
      }
      for (const u of await tx.union.findMany({ where: { OR: [{ partnerAId: keep.id }, { partnerBId: keep.id }] }, select: { id: true } })) {
        await this.relations.refresh(tx, 'UNION', u.id);
      }
      await tx.personRevision.create({
        data: { personId: keep.id, actorId: null, source: 'MERGE', diff: { mergedFrom: drop.id, mergedName: drop.displayName, filled } as any },
      });
      await tx.personRevision.create({
        data: { personId: drop.id, actorId: null, source: 'MERGE', diff: { mergedInto: keep.id, candidateId, filled, undo } as any },
      });
      await tx.mergeCandidate.update({
        where: { id: candidateId },
        data: { status: 'MERGED', keepPersonId: keep.id, resolvedAt: new Date() },
      });
      await tx.mergeCandidate.updateMany({
        where: { status: 'OPEN', id: { not: candidateId }, OR: [{ personAId: drop.id }, { personBId: drop.id }] },
        data: { status: 'OBSOLETE', resolvedAt: new Date() },
      });
      this.logger.log(`Merged person ${drop.id} into ${keep.id} (candidate ${candidateId})`);
      return keep.id;
    }, { timeout: 60_000, maxWait: 30_000 });
  }

  /**
   * F2-06 — undo a merge ("ternyata bukan orang yang sama"). The merged
   * Person comes back, the tree circles that pointed at it point at it again,
   * its names, stewards and pending proposals return, and fields it filled on
   * the survivor are cleared if unchanged. Relations rebuild from those trees
   * on their next sync — the caller re-syncs the returned trees. The pair is
   * marked REJECTED so it is never proposed again.
   */
  async unmerge(actor: { userId: string; roles: string[] }, candidateId: string): Promise<{ restoredPersonId: string; keepPersonId: string; trees: string[] }> {
    const candidate = await this.prisma.mergeCandidate.findUnique({ where: { id: candidateId } });
    if (!candidate || candidate.status !== 'MERGED' || !candidate.keepPersonId) throw new BadRequestException('Penggabungan ini tidak ditemukan atau sudah dibatalkan');
    const keepId = candidate.keepPersonId;
    const dropId = candidate.personAId === keepId ? candidate.personBId : candidate.personAId;
    const isAdmin = actor.roles.some((r) => ['admin', 'super_admin'].includes(r));
    if (!isAdmin && !(await this.approversOf([keepId])).includes(actor.userId)) {
      throw new ForbiddenException('Hanya pengelola orang ini yang dapat membatalkan penggabungan');
    }
    const rev = await this.prisma.personRevision.findFirst({ where: { personId: dropId, source: 'MERGE' }, orderBy: { createdAt: 'desc' } });
    const diff = (rev?.diff ?? {}) as Record<string, any>;
    if (!diff.undo) throw new BadRequestException('Penggabungan ini dibuat sebelum fitur pembatalan tersedia, sehingga tidak bisa dibatalkan otomatis');
    const undo = diff.undo as { maps: string[]; names: string[]; proposals: string[]; dropStewards: { userId: string; role: any; grantedById: string | null }[]; keepStewards: string[]; alias: string | null; direct?: DirectRelation[]; keepDirect?: DirectRelation[] };
    const filled = (diff.filled ?? {}) as Record<string, unknown>;

    const work = this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('graph-merge'))`;
      await tx.person.update({ where: { id: dropId }, data: { mergedIntoId: null, version: { increment: 1 } } });
      const maps = await tx.legacyNodeMap.findMany({ where: { id: { in: undo.maps }, personId: keepId }, select: { treeId: true } });
      await tx.legacyNodeMap.updateMany({ where: { id: { in: undo.maps }, personId: keepId }, data: { personId: dropId } });
      await tx.personName.updateMany({ where: { id: { in: undo.names } }, data: { personId: dropId } });
      if (undo.alias) await tx.personName.deleteMany({ where: { id: undo.alias, personId: keepId } });
      await tx.changeProposal.updateMany({ where: { id: { in: undo.proposals }, status: 'PENDING' }, data: { personId: dropId } });
      for (const st of undo.dropStewards) {
        await tx.personSteward.upsert({
          where: { personId_userId: { personId: dropId, userId: st.userId } },
          create: { personId: dropId, userId: st.userId, role: st.role, grantedById: st.grantedById },
          update: {},
        });
        if (!undo.keepStewards.includes(st.userId)) await tx.personSteward.deleteMany({ where: { personId: keepId, userId: st.userId } });
      }
      // Fields the merge filled on the survivor go back to empty, unless someone changed them since.
      const keep = await tx.person.findUniqueOrThrow({ where: { id: keepId } });
      const revert: Record<string, unknown> = {};
      const empty: Record<string, unknown> = { photo: null, birthDate: null, birthPlace: null, deathDate: null, sex: 'UNKNOWN', vitalStatus: 'LIVING' };
      for (const [f, v] of Object.entries(filled)) {
        if (!(f in empty)) continue;
        const cur = (keep as Record<string, unknown>)[f];
        const curS = cur instanceof Date ? cur.toISOString() : cur;
        const vS = typeof v === 'string' || v === null ? v : v instanceof Date ? v.toISOString() : String(v);
        if (JSON.stringify(curS ?? null) === JSON.stringify(vS ?? null)) revert[f] = empty[f];
      }
      if (Object.keys(revert).length) await tx.person.update({ where: { id: keepId }, data: { ...revert, version: { increment: 1 } } as any });
      for (const rel of undo.direct ?? []) await this.restoreDirectRelation(tx, rel, keepId, dropId, undo.keepDirect ?? []);

      // PS-12 — makam yang ikut berpindah kembali ke orang yang dipulihkan.
      const undoBurialId = (diff.undo as { burialId?: string | null }).burialId;
      if (undoBurialId) {
        await tx.burial.updateMany({ where: { id: undoBurialId, personId: keepId }, data: { personId: dropId } });
      }

      await tx.mergeCandidate.update({ where: { id: candidateId }, data: { status: 'REJECTED', resolvedAt: new Date() } });
      await tx.personRevision.create({ data: { personId: dropId, actorId: actor.userId, source: 'MERGE', diff: { unmerged: true, from: keepId } as any } });
      await tx.personRevision.create({ data: { personId: keepId, actorId: actor.userId, source: 'MERGE', diff: { unmerged: true, restored: dropId, reverted: Object.keys(revert) } as any } });
      this.logger.log(`Unmerged person ${dropId} from ${keepId} (candidate ${candidateId})`);
      return { restoredPersonId: dropId, keepPersonId: keepId, trees: [...new Set(maps.map((m) => m.treeId))] };
    }, { timeout: 60_000, maxWait: 30_000 });
    const result = await work;
    // Relations the unmerge restored may lack a public page — derive from the graph (F3-08b).
    await this.units.syncUnionsFor([result.restoredPersonId, result.keepPersonId]).catch((e) => this.logger.warn(`unit sync after unmerge: ${e?.message}`));
    return result;
  }

  /** Merges of the last 90 days involving people I decide for (to offer "batalkan"). */
  async listMerged(userId: string) {
    const managed = await this.permissions.managedPersonIds(userId);
    if (!managed.length) return [];
    const rows = await this.prisma.mergeCandidate.findMany({
      where: { status: 'MERGED', keepPersonId: { in: managed }, resolvedAt: { gte: new Date(Date.now() - 90 * 86_400_000) } },
      orderBy: { resolvedAt: 'desc' }, take: 50,
    });
    const out = [];
    for (const c of rows) {
      const dropId = c.personAId === c.keepPersonId ? c.personBId : c.personAId;
      const [keep, drop] = await Promise.all([
        this.prisma.person.findUnique({ where: { id: c.keepPersonId! }, select: { id: true, displayName: true } }),
        this.prisma.person.findUnique({ where: { id: dropId }, select: { displayName: true } }),
      ]);
      if (keep) out.push({ id: c.id, keep, mergedName: drop?.displayName ?? null, mergedAt: c.resolvedAt });
    }
    return out;
  }

  /** Relations touching `personId` that users asserted directly in the graph (F3-08). */
  private async directRelationsOf(tx: Prisma.TransactionClient, personId: string): Promise<DirectRelation[]> {
    const out: DirectRelation[] = [];
    const usersOf = async (kind: 'PARENTAGE' | 'UNION', targetId: string) =>
      (await tx.graphAssertion.findMany({ where: { kind, targetId, userId: { not: null } }, select: { userId: true } })).map((a) => a.userId!);
    for (const p of await tx.parentage.findMany({ where: { OR: [{ parentId: personId }, { childId: personId }] } })) {
      const users = await usersOf('PARENTAGE', p.id);
      if (users.length) out.push({ kind: 'PARENTAGE', users, parentId: p.parentId, childId: p.childId, parentageKind: p.kind, certainty: p.certainty, birthOrder: p.birthOrder });
    }
    for (const u of await tx.union.findMany({ where: { OR: [{ partnerAId: personId }, { partnerBId: personId }] } })) {
      const users = await usersOf('UNION', u.id);
      if (users.length) out.push({ kind: 'UNION', users, aId: u.partnerAId, bId: u.partnerBId, status: u.status, unionKind: u.kind });
    }
    return out;
  }

  /**
   * Unmerge: give a directly asserted relation back to the restored Person.
   * The users' assertions leave the survivor's copy (removed if nothing else
   * asserts it) and go to the relation of the restored Person again.
   */
  private async restoreDirectRelation(tx: Prisma.TransactionClient, rel: DirectRelation, keepId: string, dropId: string, keepDirect: DirectRelation[]) {
    const onKeep = (id: string) => (id === dropId ? keepId : id);
    // Users who already asserted the survivor's own copy before the merge keep that assertion.
    const same = (k: DirectRelation) => rel.kind === 'PARENTAGE'
      ? k.kind === 'PARENTAGE' && k.parentId === onKeep(rel.parentId) && k.childId === onKeep(rel.childId) && k.parentageKind === rel.parentageKind
      : k.kind === 'UNION' && [k.aId, k.bId].sort().join() === [onKeep(rel.aId), rel.bId ? onKeep(rel.bId) : null].sort().join();
    const hadOwn = new Set(keepDirect.filter(same).flatMap((k) => k.users));
    const movers = rel.users.filter((u) => !hadOwn.has(u));
    const leave = async (kind: 'PARENTAGE' | 'UNION', targetId: string | undefined) => {
      if (!targetId || !movers.length) return;
      await tx.graphAssertion.deleteMany({ where: { kind, targetId, userId: { in: movers } } });
      if (await tx.graphAssertion.count({ where: { kind, targetId } })) return this.relations.refresh(tx, kind, targetId);
      if (kind === 'PARENTAGE') await tx.parentage.deleteMany({ where: { id: targetId } });
      else await tx.union.deleteMany({ where: { id: targetId } });
      await tx.relationConfirmation.deleteMany({ where: { kind, targetId } });
    };
    let targetId: string;
    if (rel.kind === 'PARENTAGE') {
      const merged = await tx.parentage.findUnique({ where: { parentId_childId_kind: { parentId: onKeep(rel.parentId), childId: onKeep(rel.childId), kind: rel.parentageKind } } });
      await leave('PARENTAGE', merged?.id);
      const row = await tx.parentage.upsert({
        where: { parentId_childId_kind: { parentId: rel.parentId, childId: rel.childId, kind: rel.parentageKind } },
        create: { parentId: rel.parentId, childId: rel.childId, kind: rel.parentageKind, certainty: rel.certainty, birthOrder: rel.birthOrder, status: 'PROPOSED', proposedById: rel.users[0] },
        update: {},
      });
      targetId = row.id;
    } else {
      const [a, b] = [onKeep(rel.aId), rel.bId ? onKeep(rel.bId) : null];
      const merged = await tx.union.findFirst({ where: { OR: [{ partnerAId: a, partnerBId: b }, { partnerAId: b ?? undefined, partnerBId: a }] } });
      await leave('UNION', merged?.id);
      const existing = await tx.union.findFirst({ where: { OR: [{ partnerAId: rel.aId, partnerBId: rel.bId }, { partnerAId: rel.bId ?? undefined, partnerBId: rel.aId }] } });
      targetId = existing?.id ?? (await tx.union.create({
        data: { partnerAId: rel.aId, partnerBId: rel.bId, status: rel.status, kind: rel.unionKind, confirmStatus: 'PROPOSED', proposedById: rel.users[0] },
      })).id;
    }
    await tx.graphAssertion.createMany({ data: rel.users.map((userId) => ({ userId, kind: rel.kind, targetId })), skipDuplicates: true });
    await this.relations.refresh(tx, rel.kind, targetId);
  }

  /** Fill empty profile fields of the survivor from the merged Person. */
  private async fillProfile(tx: Prisma.TransactionClient, keep: Record<string, any>, drop: Record<string, any>) {
    const fill: Record<string, unknown> = {};
    if (keep.isPlaceholder && !drop.isPlaceholder) Object.assign(fill, { displayName: drop.displayName, isPlaceholder: false, placeholderKind: null });
    if (keep.sex === 'UNKNOWN' && drop.sex !== 'UNKNOWN') fill.sex = drop.sex;
    for (const f of ['photo', 'birthDate', 'birthPlace', 'deathDate'] as const) if (!keep[f] && drop[f]) fill[f] = drop[f];
    if (keep.vitalStatus === 'LIVING' && drop.vitalStatus === 'DECEASED') fill.vitalStatus = 'DECEASED';
    if (Object.keys(fill).length) await tx.person.update({ where: { id: keep.id }, data: { ...fill, version: { increment: 1 } } as any });

    const altName = drop.displayName?.trim();
    const keepName = (fill.displayName as string) ?? keep.displayName;
    if (altName && !drop.isPlaceholder && altName.toLowerCase() !== String(keepName).trim().toLowerCase()) {
      await tx.personName.create({ data: { personId: keep.id, kind: 'ALIAS', value: altName } });
    }
    await tx.personName.updateMany({ where: { personId: drop.id }, data: { personId: keep.id } });
    return fill;
  }

  /** Move every relation, map, steward and assertion from `dropId` to `keepId`. */
  private async rewire(tx: Prisma.TransactionClient, keepId: string, dropId: string) {
    const moveAssertions = async (kind: 'PARENTAGE' | 'UNION', fromId: string, toId: string) => {
      for (const a of await tx.graphAssertion.findMany({ where: { kind, targetId: fromId } })) {
        const dup = await tx.graphAssertion.findFirst({ where: { treeId: a.treeId, userId: a.userId, kind, targetId: toId } });
        if (dup) await tx.graphAssertion.delete({ where: { id: a.id } });
        else await tx.graphAssertion.update({ where: { id: a.id }, data: { targetId: toId } });
      }
      // F2-03 confirmations follow the relation (an existing decision on the survivor wins).
      for (const c of await tx.relationConfirmation.findMany({ where: { kind, targetId: fromId } })) {
        const dup = await tx.relationConfirmation.findUnique({ where: { kind_targetId_userId: { kind, targetId: toId, userId: c.userId } } });
        if (dup) await tx.relationConfirmation.delete({ where: { id: c.id } });
        else await tx.relationConfirmation.update({ where: { id: c.id }, data: { targetId: toId } });
      }
    };

    // Unions first (parentages reference them).
    const unions = await tx.union.findMany({ where: { OR: [{ partnerAId: dropId }, { partnerBId: dropId }] } });
    for (const u of unions) {
      const a = u.partnerAId === dropId ? keepId : u.partnerAId;
      const b = u.partnerBId === dropId ? keepId : u.partnerBId;
      if (a === b) {
        await tx.graphAssertion.deleteMany({ where: { kind: 'UNION', targetId: u.id } });
        await tx.union.delete({ where: { id: u.id } });
        continue;
      }
      const existing = b
        ? await tx.union.findFirst({
          where: { id: { not: u.id }, OR: [{ partnerAId: a, partnerBId: b }, { partnerAId: b, partnerBId: a }] },
        })
        : null;
      if (existing) {
        await moveAssertions('UNION', u.id, existing.id);
        await tx.parentage.updateMany({ where: { unionId: u.id }, data: { unionId: existing.id } });
        if (existing.status === 'UNKNOWN' && u.status !== 'UNKNOWN') await tx.union.update({ where: { id: existing.id }, data: { status: u.status } });
        await tx.union.delete({ where: { id: u.id } });
      } else {
        await tx.union.update({ where: { id: u.id }, data: { partnerAId: a, partnerBId: b } });
      }
    }

    const parentages = await tx.parentage.findMany({ where: { OR: [{ parentId: dropId }, { childId: dropId }] } });
    for (const p of parentages) {
      const parentId = p.parentId === dropId ? keepId : p.parentId;
      const childId = p.childId === dropId ? keepId : p.childId;
      if (parentId === childId) {
        await tx.graphAssertion.deleteMany({ where: { kind: 'PARENTAGE', targetId: p.id } });
        await tx.parentage.delete({ where: { id: p.id } });
        continue;
      }
      const existing = await tx.parentage.findUnique({ where: { parentId_childId_kind: { parentId, childId, kind: p.kind } } });
      if (existing && existing.id !== p.id) {
        await moveAssertions('PARENTAGE', p.id, existing.id);
        await tx.parentage.update({
          where: { id: existing.id },
          data: { unionId: existing.unionId ?? p.unionId, birthOrder: existing.birthOrder ?? p.birthOrder },
        });
        await tx.parentage.delete({ where: { id: p.id } });
      } else {
        await tx.parentage.update({ where: { id: p.id }, data: { parentId, childId } });
      }
    }

    await tx.legacyNodeMap.updateMany({ where: { personId: dropId }, data: { personId: keepId } });
    // Open proposals follow the person; approving re-checks they're not stale.
    await tx.changeProposal.updateMany({ where: { personId: dropId }, data: { personId: keepId } });
    for (const s of await tx.personSteward.findMany({ where: { personId: dropId } })) {
      await tx.personSteward.upsert({
        where: { personId_userId: { personId: keepId, userId: s.userId } },
        create: { personId: keepId, userId: s.userId, role: s.role === 'OWNER' ? 'CO_STEWARD' : s.role, grantedById: s.grantedById },
        update: {},
      });
    }
    await tx.personSteward.deleteMany({ where: { personId: dropId } });
  }
}
