import { GamificationService } from '../gamification/gamification.service';
import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { anonymizedUserData, BLOCKER_MESSAGES, BLOCKING_ORDER_STATUSES, deletionBlockers } from './account-deletion.util';
import { completenessOf } from './account-completeness.util';
import { normalizePhone } from '../auth/phone.util';
import { canDisable, isKnownApp, mergePreferences } from './app-preference.util';

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationService,
    private gamification: GamificationService,
  ) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        username: true,
        avatar: true,
        bio: true,
        phone: true,
        isWhatsapp: true,
        emailVerified: true,
        phoneVerified: true,
        status: true,
        provider: true,
        lastLoginAt: true,
        createdAt: true,
        birthDate: true,
        birthPlace: true,
        education: true,
        occupation: true,
        hobbies: true,
        religion: true,
        religionVisibility: true,
        profileVisibility: true,
        userRoles: {
          select: { role: { select: { name: true } } },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User tidak ditemukan');
    }

    // AKUN-03 — skor kelengkapan: apakah akun terhubung ke Person dalam graf.
    const graphPerson = await this.prisma.person.findUnique({ where: { userId }, select: { id: true } });

    return {
      ...user,
      roles: user.userRoles.map((ur: any) => ur.role.name),
      userRoles: undefined,
      completeness: completenessOf({ ...user, hasGraphPerson: !!graphPerson }),
    };
  }

  async getPublicProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        avatar: true,
        bio: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User tidak ditemukan');
    }

    return user;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    // If changing phone, check uniqueness. Verifikasi hanya direset bila nomornya
    // benar-benar berubah — janji «terverifikasi» tidak boleh berpindah ke nomor lain,
    // tapi mengirim ulang nomor yang sama tidak boleh menghukum pengguna.
    let phoneChanged = false;
    if (dto.phone) {
      const canon = normalizePhone(dto.phone);
      if (!canon) {
        throw new BadRequestException('Format nomor telepon tidak dikenali — gunakan nomor seluler Indonesia (mis. 0812…)');
      }
      dto.phone = canon;
      const [existing, self] = await Promise.all([
        this.prisma.user.findFirst({ where: { phone: canon, id: { not: userId } } }),
        this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true } }),
      ]);
      if (existing) {
        throw new BadRequestException('Nomor telepon sudah digunakan');
      }
      phoneChanged = self?.phone !== canon;
    }

    // Agama — kunci harus dikenal (daftar canonical sama dengan modul ibadah,
    // tetapi sengaja tidak saling membaca: ini data profil yang berdiri sendiri).
    let religionValue: string | null | undefined;
    if (dto.religion !== undefined) {
      if (!dto.religion || !dto.religion.trim()) {
        religionValue = null;
      } else {
        const key = dto.religion.trim().toUpperCase();
        const known = await this.prisma.religion.findUnique({ where: { key }, select: { key: true } });
        if (!known) {
          throw new BadRequestException('Kunci agama tidak dikenal');
        }
        religionValue = key;
      }
    }

    // Visibilitas per-bidang profil — hanya kunci & nilai yang dikenal.
    let visibilityValue: Record<string, 'PUBLIC' | 'FAMILY'> | undefined;
    if (dto.profileVisibility !== undefined) {
      const KNOWN = ['bio', 'birthPlace', 'birthDate', 'occupation', 'education', 'hobbies'];
      const out: Record<string, 'PUBLIC' | 'FAMILY'> = {};
      for (const [k, v] of Object.entries(dto.profileVisibility ?? {})) {
        if (!KNOWN.includes(k)) throw new BadRequestException(`Bidang visibilitas tidak dikenal: ${k}`);
        if (v !== 'PUBLIC' && v !== 'FAMILY') throw new BadRequestException('Nilai visibilitas harus PUBLIC atau FAMILY');
        out[k] = v;
      }
      visibilityValue = out;
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.bio !== undefined && { bio: dto.bio }),
        ...(dto.avatar !== undefined && { avatar: dto.avatar }),
        ...(dto.phone !== undefined && { phone: dto.phone, ...(phoneChanged && { phoneVerified: null }) }),
        ...(dto.isWhatsapp !== undefined && { isWhatsapp: dto.isWhatsapp }),
        ...(dto.birthDate !== undefined && { birthDate: dto.birthDate ? new Date(dto.birthDate) : null }),
        ...(dto.birthPlace !== undefined && { birthPlace: dto.birthPlace }),
        ...(dto.education !== undefined && { education: dto.education }),
        ...(dto.occupation !== undefined && { occupation: dto.occupation }),
        ...(dto.hobbies !== undefined && { hobbies: dto.hobbies }),
        ...(religionValue !== undefined && { religion: religionValue }),
        ...(dto.religionVisibility !== undefined && { religionVisibility: dto.religionVisibility }),
        ...(visibilityValue !== undefined && { profileVisibility: visibilityValue }),
      },
      select: {
        id: true,
        email: true,
        name: true,
        avatar: true,
        bio: true,
        phone: true,
        isWhatsapp: true,
        birthDate: true,
        birthPlace: true,
        education: true,
        occupation: true,
        hobbies: true,
        religion: true,
        religionVisibility: true,
        profileVisibility: true,
      },
    });

    // AKUN-03 hook — kelengkapan mungkin berubah; periksa badge (fire-and-forget,
    // kegagalan gamifikasi tidak boleh menggagalkan penyimpanan profil).
    this.gamification.checkAndAwardBadges(userId).catch(() => {});
    return updated;
  }

  /**
   * MA-04 — delete the caller's account (anonymise, see account-deletion.util).
   * The Person keeps existing as a non-account profile in other people's trees;
   * stewardships are dropped so remaining approvers are not blocked by a
   * ghost; every session/device token is revoked.
   */
  async deleteAccount(userId: string, body: { password?: string; confirmText?: string }) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { status: true, passwordHash: true },
    });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    const passwordValid = user.passwordHash && body.password
      ? await bcrypt.compare(body.password, user.passwordHash)
      : null;
    const activeOrderCount = await this.prisma.jobOrder.count({
      where: {
        OR: [{ customerId: userId }, { providerId: userId }],
        status: { in: [...BLOCKING_ORDER_STATUSES] },
      },
    });
    const blockers = deletionBlockers({
      status: user.status,
      hasPassword: !!user.passwordHash,
      passwordValid,
      confirmText: body.confirmText,
      activeOrderCount,
    });
    if (blockers.length) {
      throw new BadRequestException({ message: blockers.map((b) => BLOCKER_MESSAGES[b]).join(' '), blockers });
    }

    await this.prisma.$transaction([
      this.prisma.person.updateMany({ where: { userId }, data: { userId: null } }),
      this.prisma.personSteward.deleteMany({ where: { userId } }),
      this.prisma.session.deleteMany({ where: { userId } }),
      this.prisma.refreshToken.deleteMany({ where: { userId } }),
      this.prisma.verificationToken.deleteMany({ where: { userId } }),
      this.prisma.deviceToken.deleteMany({ where: { userId } }),
      this.prisma.investAccess.deleteMany({ where: { userId } }),
      this.prisma.user.update({ where: { id: userId }, data: anonymizedUserData(userId) }),
    ]);
    this.logger.log(`Account ${userId} deleted (anonymised) by its owner`);
    return { deleted: true };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, provider: true },
    });

    if (!user) {
      throw new NotFoundException('User tidak ditemukan');
    }

    if (!user.passwordHash) {
      throw new BadRequestException(
        'Akun ini menggunakan login Google. Set password melalui forgot-password.',
      );
    }

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) {
      throw new BadRequestException('Password saat ini salah');
    }

    if (newPassword.length < 6) {
      throw new BadRequestException('Password baru minimal 6 karakter');
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    return { message: 'Password berhasil diubah' };
  }

  /**
   * User requests upgrade to super_user role.
   * Sends notification + email to all super_admins.
   */
  async requestSuperUserUpgrade(userId: string, reason: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, avatar: true },
    });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    // Check if already super_user
    const existingRole = await this.prisma.userRole.findFirst({
      where: {
        userId,
        role: { name: 'super_user' },
      },
    });
    if (existingRole) {
      throw new BadRequestException('Anda sudah memiliki role super_user');
    }

    // Find all super_admin users to notify
    const superAdmins = await this.prisma.userRole.findMany({
      where: { role: { name: 'super_admin' } },
      include: { user: { select: { id: true, email: true, name: true } } },
    });

    // Create notification for each super_admin
    for (const admin of superAdmins) {
      await this.notifications.create({
        userId: admin.user.id,
        type: 'SYSTEM' as any,
        title: 'Permintaan Upgrade Super User',
        message: `${user.name} (${user.email}) meminta untuk menjadi super_user. Alasan: ${reason}`,
        data: { requestingUserId: user.id, requestingUserName: user.name, requestingUserEmail: user.email, reason },
      }).catch((err) => this.logger.error(`Failed to notify admin ${admin.user.id}: ${err.message}`));

      this.notifications.sendPushSafe(
        admin.user.id,
        'Permintaan Upgrade Super User',
        `${user.name} meminta menjadi super_user`,
      ).catch(() => {});
    }

    return {
      message: 'Permintaan upgrade super_user telah dikirim ke admin',
      requestedBy: { id: user.id, name: user.name, email: user.email },
      notifiedAdmins: superAdmins.length,
    };
  }

  async searchUsers(query: string, limit: number = 20) {
    const q = query.trim();
    if (!q) return { users: [] };

    const users = await this.prisma.user.findMany({
      where: {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { username: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
        avatar: true,
      },
      take: limit,
    });

    return { users };
  }

    /** AKUN-05 — preferensi aplikasi digabung default: tidak ada baris = aktif. */
  async getAppPreferences(userId: string) {
    const stored = await this.prisma.userAppPreference.findMany({ where: { userId } });
    return mergePreferences(stored.map((p) => ({ appKey: p.appKey, enabled: p.enabled })));
  }

  /**
   * AKUN-05 — nyalakan/matikan aplikasi. Pagar dijaga server:
   * tree tidak dapat dimatikan bahkan lewat API langsung; kunci tak dikenal ditolak.
   * Menyalakan kembali menghapus baris — default aktif, tidak ada sisa.
   */
  async setAppPreference(userId: string, appKey: string, enabled: boolean) {
    if (!isKnownApp(appKey)) throw new BadRequestException('Aplikasi tidak dikenal');
    if (!canDisable(appKey) && enabled === false) {
      throw new BadRequestException('Pohon silsilah adalah identitas keluarga — tidak dapat dimatikan');
    }
    if (enabled) {
      await this.prisma.userAppPreference.deleteMany({ where: { userId, appKey } });
    } else {
      await this.prisma.userAppPreference.upsert({
        where: { userId_appKey: { userId, appKey } },
        create: { userId, appKey, enabled: false },
        update: { enabled: false },
      });
    }
    return this.getAppPreferences(userId);
  }

async submitFeedback(userId: string, category: string, message: string) {
    if (!message?.trim()) throw new BadRequestException('Pesan tidak boleh kosong');
    const valid = ['saran', 'bug', 'pertanyaan'];
    if (!valid.includes(category)) throw new BadRequestException('Kategori tidak valid');

    const feedback = await this.prisma.feedback.create({
      data: { userId, category, message: message.trim() },
    });

    this.logger.log(`Feedback from ${userId}: [${category}] ${message.slice(0, 60)}...`);
    return { id: feedback.id, success: true };
  }
}
