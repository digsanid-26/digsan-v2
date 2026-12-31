import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { EmailService } from '../notification/email.service';
import { WhatsappService } from '../notification/whatsapp.service';
import { normalizePhone } from '../auth/phone.util';
import { MergeService } from './merge.service';
import { PermissionService } from './permission.service';

/**
 * Graph-native invitations (F3-08 lanjutan): a steward invites someone by
 * email/phone to claim a person in the graph. Accepting the invite runs the
 * merge flow (invitee's ego ↔ invited person) where the inviter's steward
 * approval is pre-recorded — so if the inviter is the only approver the link
 * completes immediately, otherwise the remaining stewards decide as usual.
 */
@Injectable()
export class InviteService {
  private readonly logger = new Logger(InviteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
    private readonly merges: MergeService,
    private readonly notifications: NotificationService,
    private readonly email: EmailService,
    private readonly whatsapp: WhatsappService,
    private readonly config: ConfigService,
  ) {}

  /** Invite someone to claim `personId`. The inviter must manage the person. */
  async create(actor: { userId: string; roles: string[] }, personId: string, dto: { email?: string; phone?: string; message?: string }) {
    if (dto.phone) {
      const canon = normalizePhone(dto.phone);
      if (!canon) throw new BadRequestException('Format nomor telepon tidak dikenali');
      dto.phone = canon;
    }
    if (!dto.email && !dto.phone) throw new BadRequestException('Email atau nomor telepon harus diisi');
    const person = await this.prisma.person.findUnique({
      where: { id: personId },
      select: { id: true, displayName: true, userId: true, mergedIntoId: true, isPlaceholder: true },
    });
    if (!person || person.mergedIntoId) throw new NotFoundException('Orang tidak ditemukan');
    if (person.userId) throw new BadRequestException('Orang ini sudah memiliki akun — minta mereka menambahkan Anda lewat username');
    if (person.isPlaceholder) throw new BadRequestException('Orang ini hanya penanda sementara dan tidak bisa diundang');
    const verdict = await this.permissions.can(actor, 'person.edit', personId);
    if (verdict.decision !== 'DIRECT') throw new ForbiddenException('Hanya pengelola orang ini yang dapat mengundang pemiliknya');
    if (dto.email) {
      const taken = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true } });
      if (taken?.id === actor.userId) throw new BadRequestException('Anda tidak bisa mengundang diri sendiri');
    }

    // Reuse a still-open invite for the same person+contact instead of duplicating.
    const existing = await this.prisma.personInvite.findFirst({
      where: {
        personId,
        status: 'PENDING',
        expiresAt: { gt: new Date() },
        OR: [...(dto.email ? [{ email: { equals: dto.email, mode: 'insensitive' as const } }] : []), ...(dto.phone ? [{ phone: dto.phone }] : [])],
      },
    });
    if (existing) {
      await this.fire(dto, existing.token, actor.userId, person.displayName);
      return { inviteId: existing.id, token: existing.token, resent: true, expiresAt: existing.expiresAt };
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const invite = await this.prisma.personInvite.create({
      data: { personId, inviterId: actor.userId, email: dto.email, phone: dto.phone, message: dto.message, token, expiresAt },
    });
    await this.fire(dto, token, actor.userId, person.displayName);
    this.logger.log(`Invite ${invite.id} for person ${personId} created by ${actor.userId}`);
    return { inviteId: invite.id, token, resent: false, expiresAt };
  }

  /** Best-effort delivery: email, and an in-app notification when the contact already has an account. */
  private async fire(dto: { email?: string; phone?: string; message?: string }, token: string, inviterId: string, personName: string) {
    const webUrl = this.config.get('WEB_URL', 'http://localhost:3000');
    const acceptUrl = `${webUrl}/invite/person/${token}`;
    const inviter = await this.prisma.user.findUnique({ where: { id: inviterId }, select: { name: true, avatar: true } });
    if (dto.email) {
      try {
        await this.email.sendTreeInvitationEmail(dto.email, inviter?.name || 'Seseorang', `sebagai "${personName}"`, acceptUrl, dto.message, inviter?.avatar || null, webUrl);
      } catch (err) {
        this.logger.warn(`invite email failed: ${err}`);
      }
    }
    if (dto.phone) {
      this.whatsapp
        .sendTreeInvitation(dto.phone, inviter?.name || 'Seseorang', `sebagai "${personName}"`, acceptUrl, dto.message)
        .catch((err) => this.logger.warn(`invite WA failed: ${err}`));
    }
    const invitee = dto.email
      ? await this.prisma.user.findFirst({ where: { email: { equals: dto.email, mode: 'insensitive' } }, select: { id: true } })
      : dto.phone
        ? await this.prisma.user.findFirst({ where: { phone: dto.phone }, select: { id: true } })
        : null;
    if (invitee) {
      this.notifications.create({
        userId: invitee.id,
        type: 'SYSTEM' as any,
        title: 'Undangan silsilah keluarga',
        message: `${inviter?.name || 'Seseorang'} mengundang Anda untuk terhubung sebagai "${personName}" di silsilah keluarga mereka.`,
        data: { kind: 'PERSON_INVITE', token },
      }).catch(() => undefined);
      this.notifications.sendPushSafe(invitee.id, 'Undangan silsilah', `${inviter?.name || 'Seseorang'} mengundang Anda ke silsilah keluarga`).catch(() => undefined);
    }
  }

  /** Open invites addressed to my account's email/phone. */
  async listForUser(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, phone: true } });
    if (!user) return [];
    const invites = await this.prisma.personInvite.findMany({
      where: {
        status: 'PENDING',
        expiresAt: { gt: new Date() },
        OR: [
          ...(user.email ? [{ email: { equals: user.email, mode: 'insensitive' as const } }] : []),
          ...(user.phone ? [{ phone: user.phone }] : []),
        ],
      },
      include: { person: { select: { id: true, displayName: true, sex: true, photo: true, userId: true } }, inviter: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return invites
      .filter((i) => !i.person.userId) // already claimed meanwhile — nothing to accept
      .map((i) => ({
        token: i.token,
        person: { id: i.person.id, displayName: i.person.displayName, sex: i.person.sex, photo: i.person.photo },
        inviterName: i.inviter.name,
        message: i.message,
        expiresAt: i.expiresAt,
      }));
  }

  /** Peek at an invite (for the acceptance page — no auth needed, the token is the secret). */
  async peek(token: string) {
    const invite = await this.prisma.personInvite.findUnique({
      where: { token },
      include: { person: { select: { displayName: true, userId: true, mergedIntoId: true } }, inviter: { select: { name: true } } },
    });
    if (!invite || invite.status !== 'PENDING' || invite.expiresAt < new Date()) throw new NotFoundException('Undangan tidak ditemukan atau sudah kedaluwarsa');
    return {
      personName: invite.person.displayName,
      inviterName: invite.inviter.name,
      message: invite.message,
      alreadyClaimed: !!invite.person.userId || !!invite.person.mergedIntoId,
      email: invite.email,
    };
  }

  /**
   * Accept an invite: link my account to the invited person through the merge
   * flow. The inviter's approval is pre-recorded (they approved by inviting),
   * the invitee approves by accepting; remaining stewards decide as usual.
   */
  async accept(token: string, userId: string) {
    const invite = await this.prisma.personInvite.findUnique({
      where: { token },
      include: { person: { select: { id: true, displayName: true, userId: true, mergedIntoId: true } } },
    });
    if (!invite || invite.status !== 'PENDING') throw new NotFoundException('Undangan tidak ditemukan atau sudah dipakai');
    if (invite.expiresAt < new Date()) {
      await this.prisma.personInvite.update({ where: { id: invite.id }, data: { status: 'EXPIRED' } });
      throw new BadRequestException('Undangan sudah kedaluwarsa');
    }
    const person = invite.person;
    if (person.userId) {
      await this.prisma.personInvite.update({ where: { id: invite.id }, data: { status: 'ACCEPTED' } });
      throw new ConflictException('Orang ini sudah terhubung dengan sebuah akun');
    }
    if (person.mergedIntoId) throw new ConflictException('Profil ini sudah digabung dengan profil lain');

    // Reuse the claim machinery: a merge proposal the invitee pre-approves,
    // with the inviter's steward approval recorded up front.
    const result = await this.merges.claimPerson(userId, person.id);
    if (result.status === 'OPEN') {
      // Record the inviter's approval too — they vouched by sending the invite.
      const approvers = await this.permissions.approvers([person.id]);
      if (approvers.includes(invite.inviterId)) {
        await this.prisma.mergeApproval.upsert({
          where: { candidateId_userId: { candidateId: result.id, userId: invite.inviterId } },
          create: { candidateId: result.id, userId: invite.inviterId, approve: true },
          update: { approve: true },
        });
        // Re-check completion: the inviter may have been the last missing approval.
        await this.merges.decide(invite.inviterId, result.id, true).catch(() => undefined);
      }
    }
    await this.prisma.personInvite.update({ where: { id: invite.id }, data: { status: 'ACCEPTED' } });
    const after = await this.prisma.mergeCandidate.findUnique({ where: { id: result.id }, select: { status: true } });
    return {
      status: after?.status === 'MERGED' ? ('MERGED' as const) : ('OPEN' as const),
      message:
        after?.status === 'MERGED'
          ? `Akun Anda sudah terhubung dengan profil "${person.displayName}".`
          : 'Undangan diterima. Pengelola lain akan diminta menyetujui koneksi Anda.',
    };
  }

  /** Inviter cancels a still-open invite. */
  async cancel(token: string, userId: string) {
    const invite = await this.prisma.personInvite.findUnique({ where: { token } });
    if (!invite || invite.status !== 'PENDING') throw new NotFoundException('Undangan tidak ditemukan');
    if (invite.inviterId !== userId) throw new ForbiddenException('Hanya pengundang yang dapat membatalkan');
    await this.prisma.personInvite.update({ where: { id: invite.id }, data: { status: 'CANCELLED' } });
    return { cancelled: true };
  }
}
