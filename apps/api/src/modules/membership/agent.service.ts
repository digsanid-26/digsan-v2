import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { MembershipService } from './membership.service';
import { referralCodeFromId, isQualified, fraudFlags, blockedByFraud } from './referral-rules.util';

export const ETHICS_VERSION = 'kode-etik-agen-v1';
export const ONBOARDING_VERSION = 'onboarding-agen-v1';

/**
 * AgentService — pengajuan Agen (MB-06) dan referal (MB-07).
 *
 * Alur Agen (≤ 3 langkah untuk user terverifikasi): setuju kode etik →
 * selesaikan modul onboarding → aktif otomatis begitu identitas terverifikasi
 * (MB-05). Verifikasi adalah satu-satunya gerbang — tidak ada pembelian posisi.
 */
@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly membership: MembershipService,
    private readonly notifications: NotificationService,
  ) {}

  private async getOrCreate(userId: string) {
    let app = await this.prisma.agentApplication.findUnique({ where: { userId } });
    if (!app) {
      app = await this.prisma.agentApplication.create({ data: { userId } });
    }
    return app;
  }

  /** Status langkah pengajuan — jujur apa yang sudah dan belum. */
  async status(userId: string) {
    const [app, user, mStatus] = await Promise.all([
      this.getOrCreate(userId),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { identityVerifiedAt: true },
      }),
      this.membership.status(userId),
    ]);
    const steps = {
      ethics: !!app.agreedEthicsAt,
      onboarding: !!app.onboardingCompletedAt,
      identityVerified: !!user?.identityVerifiedAt,
    };
    return {
      steps,
      activated: !!app.activatedAt,
      activatedAt: app.activatedAt,
      currentTier: mStatus.tierKey,
      // langkah berikutnya yang perlu dilakukan — UI tinggal menampilkan
      nextStep: !steps.ethics
        ? 'ethics'
        : !steps.onboarding
          ? 'onboarding'
          : !steps.identityVerified
            ? 'verification'
            : 'done',
    };
  }

  async agreeEthics(userId: string) {
    const app = await this.getOrCreate(userId);
    if (app.agreedEthicsAt) return app; // idempoten
    const updated = await this.prisma.agentApplication.update({
      where: { userId },
      data: { agreedEthicsAt: new Date(), ethicsVersion: ETHICS_VERSION },
    });
    await this.tryActivate(userId);
    return updated;
  }

  async completeOnboarding(userId: string) {
    const app = await this.getOrCreate(userId);
    if (!app.agreedEthicsAt) {
      throw new BadRequestException('Setujui kode etik terlebih dahulu');
    }
    if (app.onboardingCompletedAt) return app;
    const updated = await this.prisma.agentApplication.update({
      where: { userId },
      data: { onboardingCompletedAt: new Date(), onboardingVersion: ONBOARDING_VERSION },
    });
    await this.tryActivate(userId);
    return updated;
  }

  /**
   * Aktivasi otomatis begitu ketiga syarat terpenuhi. Dipanggil setelah
   * setiap langkah dan juga setelah verifikasi identitas disetujui.
   */
  async tryActivate(userId: string) {
    const app = await this.prisma.agentApplication.findUnique({ where: { userId } });
    if (!app || app.activatedAt) return false;
    if (!app.agreedEthicsAt || !app.onboardingCompletedAt) return false;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { identityVerifiedAt: true, referralCode: true },
    });
    if (!user?.identityVerifiedAt) return false;

    await this.prisma.agentApplication.update({
      where: { userId },
      data: { activatedAt: new Date() },
    });
    if (!user.referralCode) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { referralCode: referralCodeFromId(userId) },
      });
    }
    await this.membership.changeTier({
      userId,
      toTier: 'AGEN',
      reason: 'agen-aktivasi',
      metadata: { fastTrack: app.fastTrack },
    });
    this.logger.log(`agen diaktifkan: ${userId}`);
    return true;
  }

  // ── Referal (MB-07) ───────────────────────────────────────────────────

  /** Tautan referal saya + statistik. Kode dibuat sekali, tidak berubah. */
  async myReferral(userId: string) {
    let user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { referralCode: true },
    });
    if (!user?.referralCode) {
      user = await this.prisma.user.update({
        where: { id: userId },
        data: { referralCode: referralCodeFromId(userId) },
        select: { referralCode: true },
      });
    }
    const [total, qualified, pendingReview] = await Promise.all([
      this.prisma.referral.count({ where: { referrerId: userId } }),
      this.prisma.referral.count({ where: { referrerId: userId, qualifiedAt: { not: null } } }),
      this.prisma.referral.count({
        where: { referrerId: userId, qualifiedAt: null, fraudFlags: { not: Prisma.DbNull } },
      }),
    ]);
    return {
      code: user.referralCode,
      link: `https://app.digsan.id/register?ref=${user.referralCode}`,
      stats: { total, qualified, pendingReview },
    };
  }

  /**
   * Atribusi saat registrasi — dipanggil auth.service. Tidak pernah
   * menggagalkan registrasi: kesalahan atribusi hanya tercatat.
   */
  async attribute(opts: {
    referredUserId: string;
    code: string;
    ipAddress?: string | null;
    device?: string | null;
  }) {
    try {
      const referrer = await this.prisma.user.findUnique({
        where: { referralCode: opts.code.trim().toUpperCase() },
        select: { id: true },
      });
      if (!referrer) return { attributed: false, reason: 'kode tidak dikenal' };
      if (referrer.id === opts.referredUserId) return { attributed: false, reason: 'self' };

      // penanda anti-kecurangan: IP/perangkat sama dengan aktivitas referrer
      let sameIp = false;
      let sameDevice = false;
      if (opts.ipAddress) {
        sameIp = !!(await this.prisma.loginHistory.findFirst({
          where: { userId: referrer.id, ipAddress: opts.ipAddress },
          select: { id: true },
        }));
      }
      if (opts.device) {
        sameDevice = !!(await this.prisma.loginHistory.findFirst({
          where: { userId: referrer.id, device: opts.device },
          select: { id: true },
        }));
      }
      const flags = fraudFlags({
        selfReferral: false,
        sameIpAsReferrer: sameIp,
        sameDeviceAsReferrer: sameDevice,
      });

      await this.prisma.referral.create({
        data: {
          referrerId: referrer.id,
          referredUserId: opts.referredUserId,
          code: opts.code.trim().toUpperCase(),
          fraudFlags: flags.length ? flags : undefined,
        },
      });
      return { attributed: true, flags };
    } catch (e: any) {
      this.logger.warn(`atribusi referal gagal (registrasi tetap jalan): ${e.message}`);
      return { attributed: false, reason: e.message };
    }
  }

  /**
   * Pemindaian kualifikasi harian: referal aktif 30 hari → qualifiedAt.
   * Self-referral/penanda berat tidak pernah memenuhi syarat otomatis.
   */
  async scanQualifications(now = new Date()) {
    const pending = await this.prisma.referral.findMany({
      where: { qualifiedAt: null },
    });
    let qualified = 0;
    for (const ref of pending) {
      const flags = (ref.fraudFlags as string[] | null) ?? [];
      if (blockedByFraud(flags)) continue;

      const u = await this.prisma.user.findUnique({
        where: { id: ref.referredUserId },
        select: {
          createdAt: true,
          lastLoginAt: true,
          status: true,
          emailVerified: true,
          createdById: true,
        },
      });
      if (!u) continue;
      const ok = isQualified(
        {
          referredCreatedAt: u.createdAt,
          referredLastLoginAt: u.lastLoginAt,
          referredStatus: u.status,
          // akun early-access yang sudah aktif login sendiri dianggap terklaim
          referredClaimed: u.status !== 'EARLY_ACCESS' || !u.createdById,
          emailVerified: !!u.emailVerified,
        },
        now,
      );
      if (ok) {
        await this.prisma.referral.update({
          where: { id: ref.id },
          data: { qualifiedAt: now },
        });
        qualified++;
      }
    }
    return { scanned: pending.length, qualified };
  }
}
