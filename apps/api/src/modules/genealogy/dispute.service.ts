import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import type { Db } from './graph.repository';
import { PermissionService } from './permission.service';
import { detectConflicts, resolversFrom, upsertVersion, type DisputeVersion } from './dispute.util';
import type { Changes } from './profile-change.util';

const ADMIN_ROLES = ['admin', 'super_admin'];
const FIELD: Record<string, string> = {
  displayName: 'nama', sex: 'jenis kelamin', vitalStatus: 'status hidup/wafat',
  birthDate: 'tanggal lahir', deathDate: 'tanggal wafat', birthPlace: 'tempat lahir',
};
const LIVE = { notIn: ['REJECTED', 'RETRACTED'] as ('REJECTED' | 'RETRACTED')[] };

/**
 * F2-07 — conflicting edits by two managers. Screening runs inside the
 * write transaction (ProposalService.apply); resolution applies the chosen
 * version through ProposalService so every tree follows.
 */
@Injectable()
export class DisputeService {
  private readonly logger = new Logger(DisputeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
    private readonly notifications: NotificationService,
  ) {}

  static standalone(prisma: PrismaService, permissions: PermissionService) {
    const noop = { create: async () => null, sendPushSafe: async () => undefined };
    return new DisputeService(prisma, permissions, noop as unknown as NotificationService);
  }

  /**
   * Split a manager's direct edit into what may be applied and what is
   * disputed: fields already in an open dispute get this version added;
   * fields another manager recently set differently open a new dispute.
   */
  async screen(db: Db, personId: string, changes: Changes, actorId: string, source: string): Promise<{ applied: Changes; disputes: string[]; opened: string[] }> {
    const applied: Changes = { ...changes };
    const disputes: string[] = [];
    const opened: string[] = [];
    const mine = (value: unknown): DisputeVersion => ({ value: value ?? null, userId: actorId, at: new Date().toISOString(), source });

    const open = await db.personDispute.findMany({ where: { personId, status: 'OPEN', field: { in: Object.keys(changes) } } });
    for (const d of open) {
      const c = (applied as Record<string, { to: unknown }>)[d.field];
      await db.personDispute.update({ where: { id: d.id }, data: { versions: upsertVersion(d.versions as unknown as DisputeVersion[], mine(c.to)) as any } });
      delete (applied as Record<string, unknown>)[d.field];
      disputes.push(d.id);
    }
    if (!Object.keys(applied).length) return { applied, disputes, opened };

    const revisions = await db.personRevision.findMany({
      where: { personId, createdAt: { gte: new Date(Date.now() - 31 * 86_400_000) } },
      orderBy: { createdAt: 'desc' }, take: 200,
      select: { actorId: true, source: true, createdAt: true, diff: true },
    });
    const managers = new Set(await this.permissions.approvers([personId], db));
    const conflicts = detectConflicts(applied as any, revisions.map((r) => ({ ...r, diff: r.diff as Record<string, any> })), actorId, managers);
    for (const [field, theirs] of conflicts) {
      const c = (applied as Record<string, { to: unknown }>)[field];
      const created = await db.personDispute.create({ data: { personId, field, versions: [theirs, mine(c.to)] as any } });
      delete (applied as Record<string, unknown>)[field];
      disputes.push(created.id);
      opened.push(created.id);
    }
    return { applied, disputes, opened };
  }

  /** Closest relatives with an account: children > partner > siblings > grandchildren. */
  async resolversOf(personId: string, parties: ReadonlySet<string> = new Set(), db: Db = this.prisma): Promise<string[]> {
    const accountsOf = async (ids: string[]) => (ids.length
      ? (await db.person.findMany({ where: { id: { in: ids }, userId: { not: null }, mergedIntoId: null }, select: { userId: true } })).map((p) => p.userId!)
      : []);
    const childIds = (await db.parentage.findMany({ where: { parentId: personId, status: LIVE }, select: { childId: true } })).map((p) => p.childId);
    const unions = await db.union.findMany({ where: { OR: [{ partnerAId: personId }, { partnerBId: personId }], confirmStatus: LIVE } });
    const partnerIds = unions.map((u) => (u.partnerAId === personId ? u.partnerBId : u.partnerAId)).filter((x): x is string => !!x);
    const parentIds = (await db.parentage.findMany({ where: { childId: personId, status: LIVE }, select: { parentId: true } })).map((p) => p.parentId);
    const siblingIds = parentIds.length
      ? (await db.parentage.findMany({ where: { parentId: { in: parentIds }, status: LIVE, childId: { not: personId } }, select: { childId: true } })).map((p) => p.childId)
      : [];
    const grandIds = childIds.length
      ? (await db.parentage.findMany({ where: { parentId: { in: childIds }, status: LIVE }, select: { childId: true } })).map((p) => p.childId)
      : [];
    return resolversFrom({
      children: await accountsOf(childIds), partners: await accountsOf(partnerIds),
      siblings: await accountsOf(siblingIds), grandchildren: await accountsOf(grandIds),
    }, parties);
  }

  private partiesOf(versions: unknown): Set<string> {
    return new Set((versions as DisputeVersion[]).map((v) => v.userId).filter((x): x is string => !!x));
  }

  /** May this user settle the dispute by picking `versionIndex`? */
  async canResolve(actor: { userId: string; roles: string[] }, dispute: { personId: string; versions: unknown }, versionIndex: number) {
    if (actor.roles.some((r) => ADMIN_ROLES.includes(r))) return true;
    if ((await this.resolversOf(dispute.personId, this.partiesOf(dispute.versions))).includes(actor.userId)) return true;
    // A party may give in: pick someone else's version.
    const versions = dispute.versions as DisputeVersion[];
    return versions.some((v) => v.userId === actor.userId) && versions[versionIndex]?.userId !== actor.userId;
  }

  /** Open disputes this user takes part in or may settle. */
  async listFor(actor: { userId: string; roles: string[] }) {
    const isAdmin = actor.roles.some((r) => ADMIN_ROLES.includes(r));
    const open = await this.prisma.personDispute.findMany({
      where: { status: 'OPEN' }, orderBy: { createdAt: 'desc' }, take: 200,
      include: { person: { select: { id: true, displayName: true } } },
    });
    const out = [];
    for (const d of open) {
      const versions = d.versions as unknown as DisputeVersion[];
      const party = versions.some((v) => v.userId === actor.userId);
      const resolver = (await this.resolversOf(d.personId, this.partiesOf(versions))).includes(actor.userId);
      if (!party && !resolver && !isAdmin) continue;
      const names = new Map(
        (await this.prisma.user.findMany({ where: { id: { in: versions.map((v) => v.userId).filter((x): x is string => !!x) } }, select: { id: true, name: true } }))
          .map((u) => [u.id, u.name]),
      );
      out.push({
        id: d.id, field: d.field, fieldLabel: FIELD[d.field] ?? d.field, person: d.person, createdAt: d.createdAt,
        versions: versions.map((v) => ({ value: v.value, by: v.userId ? names.get(v.userId) ?? null : null, mine: v.userId === actor.userId, at: v.at })),
        myRole: resolver ? 'RESOLVER' : isAdmin ? 'ADMIN' : 'PARTY',
      });
    }
    return out;
  }

  /** After commit: tell both parties and the people who can settle it. */
  async notifyOpened(disputeIds: string[]) {
    for (const id of [...new Set(disputeIds)]) {
      const d = await this.prisma.personDispute.findUnique({ where: { id }, include: { person: { select: { displayName: true } } } });
      if (!d || d.status !== 'OPEN') continue;
      const versions = d.versions as unknown as DisputeVersion[];
      if (versions.length < 2) continue;
      const parties = this.partiesOf(versions);
      const to = new Set([...parties, ...(await this.resolversOf(d.personId, parties))]);
      const msg = `Ada dua versi ${FIELD[d.field] ?? d.field} untuk "${d.person.displayName}". Data ini ditahan sampai salah satu versi dipilih.`;
      for (const userId of to) {
        this.notifications.create({ userId, type: 'SYSTEM' as any, title: 'Perbedaan data keluarga', message: msg, data: { kind: 'PERSON_DISPUTE', disputeId: id } })
          .catch((err) => this.logger.warn(`notify dispute failed: ${err}`));
      }
    }
  }
}
