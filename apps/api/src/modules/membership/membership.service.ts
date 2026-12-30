import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { can, capabilitiesOf, effectiveTier, tierRank, Capability } from './entitlements.util';
import { lifecycleAction, mayTransition } from './membership-lifecycle.util';

/**
 * MembershipService — siklus hidup tier keanggotaan (MB-03) dan penyatuan
 * super_user (MB-04). Satu-satunya pintu perubahan tier: setiap perubahan
 * menulis MembershipEvent dan menyelaraskan role yang diberikan tier
 * (super_user untuk AGEN ke atas). Role tidak pernah dikelola terpisah.
 */
@Injectable()
export class MembershipService {
  private readonly logger = new Logger(MembershipService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  /** Membership user, lazy-create GENERAL bila belum ada (akun baru). */
  async getFor(userId: string) {
    let membership = await this.prisma.membership.findUnique({
      where: { userId },
      include: { tier: true },
    });
    if (!membership) {
      membership = await this.prisma.membership.create({
        data: { userId, tierKey: 'GENERAL', source: 'daftar' },
        include: { tier: true },
      });
      await this.prisma.membershipEvent.create({
        data: { userId, toTier: 'GENERAL', reason: 'daftar' },
      });
    }
    return membership;
  }

  async status(userId: string) {
    const membership = await this.getFor(userId);
    const eff = effectiveTier(membership);
    return {
      tierKey: membership.tierKey,
      effectiveTier: eff,
      status: membership.status,
      tier: membership.tier,
      startedAt: membership.startedAt,
      expiresAt: membership.expiresAt,
      graceEndsAt: membership.graceEndsAt,
      capabilities: capabilitiesOf(membership),
    };
  }

  async canDo(userId: string, capability: Capability): Promise<boolean> {
    const membership = await this.getFor(userId);
    return can(membership, capability);
  }

  async listTiers() {
    return this.prisma.membershipTier.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  async eventsOf(userId: string, take = 50) {
    return this.prisma.membershipEvent.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  /**
   * Satu-satunya pintu perubahan tier. Menulis event, menyelaraskan role
   * yang diberikan tier (MB-04), mengatur expiresAt/grace sesuai jenis tier.
   */
  async changeTier(opts: {
    userId: string;
    toTier: string;
    reason: string;
    actorId?: string;
    expiresAt?: Date | null;
    metadata?: any;
  }) {
    const { userId, toTier, reason, actorId, metadata } = opts;
    const tier = await this.prisma.membershipTier.findUnique({ where: { key: toTier } });
    if (!tier) throw new NotFoundException(`Tier ${toTier} tidak dikenal`);

    const membership = await this.getFor(userId);
    const fromRank = tierRank(effectiveTier(membership));
    const toRank = tierRank(toTier);
    if (!mayTransition(fromRank, toRank, reason)) {
      throw new BadRequestException(
        'Penurunan tier hanya dapat terjadi lewat kedaluwarsa, pencabutan, atau keputusan admin',
      );
    }
    if (membership.tierKey === toTier && membership.status === 'ACTIVE') {
      return membership; // idempoten
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.membership.update({
        where: { userId },
        data: {
          tierKey: toTier,
          status: 'ACTIVE',
          startedAt: new Date(),
          expiresAt: opts.expiresAt !== undefined ? opts.expiresAt : null,
          graceEndsAt: null,
          source: reason,
        },
      });
      await tx.membershipEvent.create({
        data: {
          userId,
          fromTier: membership.tierKey,
          toTier,
          reason,
          actorId: actorId ?? null,
          metadata: metadata ?? undefined,
        },
      });
      return u;
    });

    await this.syncGrantedRoles(userId);
    this.logger.log(`tier ${userId}: ${membership.tierKey} → ${toTier} (${reason})`);
    return updated;
  }

  /**
   * MB-04: role super_user mengikuti tier. AGEN ke atas memegangnya;
   * turun di bawah AGEN mencabutnya. Role lain (admin/super_admin) tidak
   * disentuh — mereka dikelola terpisah.
   */
  async syncGrantedRoles(userId: string) {
    const membership = await this.prisma.membership.findUnique({ where: { userId } });
    const eff = effectiveTier(membership);
    const shouldHold = tierRank(eff) >= tierRank('AGEN');

    const role = await this.prisma.role.findUnique({ where: { name: 'super_user' } });
    if (!role) return; // seed belum jalan — jangan gagalkan membership

    const existing = await this.prisma.userRole.findFirst({
      where: { userId, roleId: role.id },
    });

    if (shouldHold && !existing) {
      await this.prisma.userRole.create({ data: { userId, roleId: role.id } });
      this.logger.log(`super_user diberikan ke ${userId} (tier ${eff})`);
    } else if (!shouldHold && existing) {
      await this.prisma.userRole.delete({ where: { id: existing.id } });
      this.logger.log(`super_user dicabut dari ${userId} (tier ${eff})`);
    }
  }

  /**
   * Pemindai siklus harian (MB-03): ACTIVE lewat expiresAt → GRACE + pengingat;
   * GRACE habis → EXPIRED (turun efektif ke GENERAL, data tidak pernah hilang).
   * Idempoten lewat aturan murni lifecycleAction.
   */
  async scanLifecycle(now = new Date()) {
    const rows = await this.prisma.membership.findMany({
      where: { status: { in: ['ACTIVE', 'GRACE'] }, expiresAt: { not: null } },
    });
    let graced = 0;
    let expired = 0;

    for (const row of rows) {
      const action = lifecycleAction(row, now);
      if (action.kind === 'enter-grace') {
        await this.prisma.membership.update({
          where: { id: row.id },
          data: { status: 'GRACE', graceEndsAt: action.graceEndsAt },
        });
        await this.prisma.membershipEvent.create({
          data: { userId: row.userId, fromTier: row.tierKey, toTier: row.tierKey, reason: 'tenggang' },
        });
        await this.notifySafe(
          row.userId,
          'Masa aktif keanggotaan berakhir',
          `Keanggotaan ${row.tierKey} Anda memasuki masa tenggang 7 hari. Perpanjang sebelum ${action.graceEndsAt.toLocaleDateString('id-ID')} agar fasilitas tidak berhenti.`,
        );
        graced++;
      } else if (action.kind === 'expire') {
        await this.prisma.membership.update({
          where: { id: row.id },
          data: { status: 'EXPIRED' },
        });
        await this.prisma.membershipEvent.create({
          data: { userId: row.userId, fromTier: row.tierKey, toTier: 'GENERAL', reason: 'kedaluwarsa' },
        });
        await this.syncGrantedRoles(row.userId);
        await this.notifySafe(
          row.userId,
          'Keanggotaan berakhir',
          `Masa tenggang ${row.tierKey} telah habis — akun Anda kembali ke Anggota. Semua data keluarga Anda tetap utuh; hanya fasilitas tier yang berhenti. Anda dapat memperpanjang kapan saja.`,
        );
        expired++;
      }
    }
    return { scanned: rows.length, graced, expired };
  }

  /** Pengingat H-7/H-1 sebelum kedaluwarsa — bagian dari job harian yang sama. */
  async scanExpiryReminders(now = new Date()) {
    const horizon = new Date(now.getTime() + 8 * 24 * 3600_000);
    const rows = await this.prisma.membership.findMany({
      where: {
        status: 'ACTIVE',
        expiresAt: { not: null, lte: horizon, gt: now },
      },
    });
    let reminded = 0;
    for (const row of rows) {
      const daysLeft = Math.ceil((row.expiresAt!.getTime() - now.getTime()) / 24 / 3600_000);
      if (daysLeft !== 7 && daysLeft !== 1) continue;
      // idempoten: cek event pengingat untuk tanggal kedaluwarsa yang sama
      const dup = await this.prisma.membershipEvent.findFirst({
        where: {
          userId: row.userId,
          reason: `pengingat-h${daysLeft}`,
          metadata: { path: ['expiresAt'], equals: row.expiresAt!.toISOString() },
        },
      });
      if (dup) continue;
      await this.prisma.membershipEvent.create({
        data: {
          userId: row.userId,
          fromTier: row.tierKey,
          toTier: row.tierKey,
          reason: `pengingat-h${daysLeft}`,
          metadata: { expiresAt: row.expiresAt!.toISOString() },
        },
      });
      await this.notifySafe(
        row.userId,
        `Keanggotaan berakhir dalam ${daysLeft} hari`,
        `Keanggotaan ${row.tierKey} Anda berakhir ${row.expiresAt!.toLocaleDateString('id-ID')}. Perpanjang sekarang agar fasilitas tidak terputus.`,
      );
      reminded++;
    }
    return { reminded };
  }

  private async notifySafe(userId: string, title: string, message: string) {
    try {
      await this.notifications.create({
        userId,
        type: 'SYSTEM' as any,
        title,
        message,
        data: { kind: 'membership' },
      });
    } catch (e: any) {
      this.logger.warn(`notifikasi membership gagal untuk ${userId}: ${e.message}`);
    }
  }

  // ── Admin ──────────────────────────────────────────────────────────────

  async adminList(opts: { tierKey?: string; status?: string; take?: number; skip?: number }) {
    const where: any = {};
    if (opts.tierKey) where.tierKey = opts.tierKey;
    if (opts.status) where.status = opts.status;
    const [items, total] = await Promise.all([
      this.prisma.membership.findMany({
        where,
        include: { tier: true, user: { select: { id: true, name: true, email: true } } },
        orderBy: { updatedAt: 'desc' },
        take: opts.take ?? 50,
        skip: opts.skip ?? 0,
      }),
      this.prisma.membership.count({ where }),
    ]);
    return { items, total };
  }

  async adminSetTier(adminId: string, userId: string, toTier: string, note?: string) {
    return this.changeTier({
      userId,
      toTier,
      reason: 'admin',
      actorId: adminId,
      metadata: note ? { note } : undefined,
    });
  }

  async adminRevoke(adminId: string, userId: string, note?: string) {
    const membership = await this.getFor(userId);
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.membership.update({
        where: { userId },
        data: { status: 'REVOKED', tierKey: 'GENERAL', expiresAt: null, graceEndsAt: null },
      });
      await tx.membershipEvent.create({
        data: {
          userId,
          fromTier: membership.tierKey,
          toTier: 'GENERAL',
          reason: 'pencabutan',
          actorId: adminId,
          metadata: note ? { note } : undefined,
        },
      });
      return u;
    });
    await this.syncGrantedRoles(userId);
    return updated;
  }
}
