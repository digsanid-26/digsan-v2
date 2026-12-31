import { GamificationService } from '../gamification/gamification.service';
import { completenessOf } from '../user/account-completeness.util';
import { Injectable, NotFoundException, ForbiddenException, BadRequestException, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { WhatsappService } from '../notification/whatsapp.service';
import { NotificationService } from '../notification/notification.service';
import { AgentService } from '../membership/agent.service';
import {
  nextVerificationStatus, filesMustBePurged, nikLast4, otpValid, REVIEW_EXPIRY_DAYS,
  type VerificationStatus, completenessGate} from './verification-rules.util';
import { encryptFile, decryptFile, loadVerificationKey } from './verification-crypto.util';
import { writeFileSync, mkdirSync, existsSync, unlinkSync, readFileSync } from 'fs';
import { join } from 'path';
import * as sharp from 'sharp';

/**
 * MB-05 — Verifikasi identitas. Prinsip yang dijaga:
 * - berkas KTP/swafoto TERENKRIPSI di luar public/ — tidak ada URL statis
 * - hanya admin peninjau membuka (lewat endpoint yang mendekripsi di memori)
 * - berkas musnah saat DITOLAK/KEDALUWARSA — keputusan, bukan berkas, yang permanen
 * - minimasi: hanya 4 digit terakhir NIK yang disimpan
 */
@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);
  private key: Buffer | null = null;

  constructor(
    private prisma: PrismaService,
    private whatsapp: WhatsappService,
    private notification: NotificationService,
    private gamification: GamificationService,
    @Optional() private readonly agentService?: AgentService
  ) {}

  private masterKey(): Buffer {
    if (!this.key) this.key = loadVerificationKey();
    return this.key;
  }

  private storageDir(): string {
    // DI LUAR public/ — sengaja tidak bisa dilayani server statis apa pun
    const dir = join(process.cwd(), 'private', 'verification');
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  // ─── WA OTP — membuktikan kepemilikan nomor sebelum peninjauan ───

  async requestOtp(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.phone) throw new BadRequestException('Isi nomor WhatsApp di profil Anda lebih dulu.');
    if (user.identityVerifiedAt) throw new BadRequestException('Identitas Anda sudah terverifikasi.');
    // jeda 2 menit antar-permintaan
    const recent = await this.prisma.verificationToken.count({
      where: { userId, type: 'WHATSAPP_VERIF', createdAt: { gte: new Date(Date.now() - 2 * 60_000) } },
    });
    if (recent > 0) throw new BadRequestException('Kode sudah dikirim — tunggu 2 menit sebelum meminta lagi.');

    const otp = this.whatsapp.generateOTP(6);
    await this.prisma.verificationToken.create({
      data: {
        userId, token: otp, type: 'WHATSAPP_VERIF',
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    await this.whatsapp.sendOTP(user.phone, otp, user.name).catch((e) => this.logger.error(`WA OTP gagal: ${e.message}`));
    return { ok: true, sentTo: user.phone.replace(/(\d{4})\d+(\d{2})$/, '$1••••$2') };
  }

  async confirmOtp(userId: string, otp: string) {
    if (!otpValid(otp)) throw new BadRequestException('Kode OTP berupa 6 digit angka.');
    const token = await this.prisma.verificationToken.findFirst({
      where: { userId, type: 'WHATSAPP_VERIF', token: otp, expiresAt: { gte: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!token) throw new BadRequestException('Kode tidak cocok atau sudah kedaluwarsa — minta kode baru.');
    await this.prisma.verificationToken.deleteMany({ where: { userId, type: 'WHATSAPP_VERIF' } }); // sekali pakai
    // tandai pengajuan terbaru yang masih MENUNGGU
    const latest = await this.latestMine(userId);
    if (latest && latest.status === 'MENUNGGU' && !latest.phoneOtpOkAt) {
      await this.prisma.identityVerification.update({
        where: { id: latest.id },
        data: { phoneOtpOkAt: new Date() },
      });
    }
    // nomor terbukti — tandai juga di profil bila belum
    await this.prisma.user.updateMany({
      where: { id: userId, phoneVerified: null },
      data: { phoneVerified: new Date() },
    });
    // AKUN-03 hook — telepon terverifikasi menambah kelengkapan; periksa badge.
    this.gamification.checkAndAwardBadges(userId).catch(() => {});
    return { ok: true };
  }

  // ─── Pengajuan ───

  private async latestMine(userId: string) {
    return this.prisma.identityVerification.findFirst({
      where: { userId },
      orderBy: { submittedAt: 'desc' },
    });
  }

  async status(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { identityVerifiedAt: true, phone: true, phoneVerified: true },
    });
    const latest = await this.latestMine(userId);
    return {
      verified: !!user?.identityVerifiedAt,
      verifiedAt: user?.identityVerifiedAt ?? null,
      hasPhone: !!user?.phone,
      latest: latest
        ? {
            id: latest.id,
            status: latest.status,
            submittedAt: latest.submittedAt,
            reviewNote: latest.reviewNote,
            otpConfirmed: !!latest.phoneOtpOkAt,
            filesPurged: !!latest.filesPurgedAt,
          }
        : null,
    };
  }

  /** Unggah KTP + swafoto. Gambar di-re-encode (EXIF hilang) lalu dienkripsi. */
  async submit(userId: string, input: { fullName: string; nik?: string }, ktpBuf: Buffer, selfieBuf: Buffer) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException();
    if (user.identityVerifiedAt) throw new BadRequestException('Identitas Anda sudah terverifikasi.');
    if (!user.phone) throw new BadRequestException('Isi nomor WhatsApp di profil Anda lebih dulu — OTP dikirim ke sana.');
    // AKUN-03 hook — akun kosong tidak layak memikul janji «orang nyata».
    const graphPerson = await this.prisma.person.findUnique({ where: { userId }, select: { id: true } });
    const comp = completenessOf({ ...user, hasGraphPerson: !!graphPerson });
    const gate = completenessGate(comp.score, comp.missing);
    if (!gate.ok) throw new BadRequestException(gate.error);

    if (!input.fullName?.trim() || input.fullName.trim().length < 3)
      throw new BadRequestException('Nama lengkap sesuai KTP wajib diisi.');

    const latest = await this.latestMine(userId);
    const res = nextVerificationStatus(latest?.status as VerificationStatus ?? null, 'resubmit');
    if (!res.ok) throw new BadRequestException(res.error);

    // re-encode: hanya piksel yang bertahan — EXIF (lokasi/perangkat) hilang
    const ktpJpg = await sharp(ktpBuf).rotate().jpeg({ quality: 88 }).toBuffer();
    const selfieJpg = await sharp(selfieBuf).rotate().jpeg({ quality: 88 }).toBuffer();

    const row = await this.prisma.identityVerification.create({
      data: {
        userId,
        fullName: input.fullName.trim(),
        nikLast4: nikLast4(input.nik),
        expiresAt: new Date(Date.now() + REVIEW_EXPIRY_DAYS * 24 * 3600 * 1000),
      },
    });

    // tulis terenkripsi — nama berkas tidak membawa makna isi
    const dir = this.storageDir();
    const ktpName = `${row.id}-a.enc`;
    const selfieName = `${row.id}-b.enc`;
    writeFileSync(join(dir, ktpName), encryptFile(this.masterKey(), ktpJpg));
    writeFileSync(join(dir, selfieName), encryptFile(this.masterKey(), selfieJpg));

    return this.prisma.identityVerification.update({
      where: { id: row.id },
      data: { ktpPath: ktpName, selfiePath: selfieName },
    });
  }

  // ─── Peninjauan admin ───

  async queue() {
    const rows = await this.prisma.identityVerification.findMany({
      where: { status: 'MENUNGGU', phoneOtpOkAt: { not: null } },
      orderBy: { submittedAt: 'asc' },
      take: 100,
    });
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.userId) } },
      select: { id: true, name: true, email: true, phone: true },
    });
    const umap = new Map(users.map((u) => [u.id, u]));
    return rows.map((r) => ({
      id: r.id,
      fullName: r.fullName,
      nikLast4: r.nikLast4,
      submittedAt: r.submittedAt,
      otpConfirmed: !!r.phoneOtpOkAt,
      user: umap.get(r.userId) ?? null,
    }));
  }

  /** Buka berkas terenkripsi — hanya dipanggil controller admin. Mengembalikan byte gambar. */
  async openFile(id: string, kind: 'ktp' | 'selfie'): Promise<Buffer> {
    const row = await this.prisma.identityVerification.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Pengajuan tidak ditemukan.');
    const name = kind === 'ktp' ? row.ktpPath : row.selfiePath;
    if (!name) throw new NotFoundException('Berkas sudah dimusnahkan sesuai janji privasi.');
    const path = join(this.storageDir(), name);
    if (!existsSync(path)) throw new NotFoundException('Berkas sudah dimusnahkan sesuai janji privasi.');
    const plain = decryptFile(this.masterKey(), readFileSync(path, 'utf8'));
    if (!plain) throw new NotFoundException('Berkas tidak dapat dibaca.');
    return plain;
  }

  async review(reviewerId: string, id: string, action: 'approve' | 'reject', note?: string) {
    const row = await this.prisma.identityVerification.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Pengajuan tidak ditemukan.');
    const res = nextVerificationStatus(row.status as VerificationStatus, action);
    if (!res.ok) throw new BadRequestException(res.error);
    if (action === 'reject' && !note?.trim())
      throw new BadRequestException('Catatan penolakan wajib — pemohon berhak tahu apa yang diperbaiki.');

    const updated = await this.prisma.identityVerification.update({
      where: { id },
      data: {
        status: res.next,
        reviewerId,
        reviewNote: note?.trim() || null,
        reviewedAt: new Date(),
      },
    });

    if (action === 'approve') {
      await this.prisma.user.update({
        where: { id: row.userId },
        data: { identityVerifiedAt: new Date() },
      });
    }
    // MB-06: pengajuan agen yang menunggu verifikasi → aktifkan otomatis
    if (action === 'approve' && this.agentService) {
      this.agentService.tryActivate(row.userId).catch(() => undefined);
    }
    // janji privasi: berkas musnah begitu ditolak — bukan nanti
    if (filesMustBePurged(res.next)) await this.purgeFiles(updated);

    await this.notification.create({
      userId: row.userId,
      type: 'SYSTEM' as never,
      title: action === 'approve' ? 'Identitas Anda terverifikasi' : 'Verifikasi identitas perlu diperbaiki',
      message: action === 'approve'
        ? 'Selamat — identitas Anda telah terverifikasi. Lencana terverifikasi kini melekat pada akun Anda.'
        : `Pengajuan verifikasi Anda belum dapat diterima: ${note?.trim()}. Berkas Anda telah dimusnahkan — silakan ajukan ulang dengan perbaikan.`,
      data: { verificationId: id },
    }).catch(() => undefined);
    return updated;
  }

  // ─── Pemusnahan ───

  private async purgeFiles(row: { id: string; ktpPath: string | null; selfiePath: string | null; filesPurgedAt: Date | null }) {
    if (row.filesPurgedAt) return;
    const dir = this.storageDir();
    for (const name of [row.ktpPath, row.selfiePath]) {
      if (!name) continue;
      try {
        const path = join(dir, name);
        if (existsSync(path)) unlinkSync(path);
      } catch (e) {
        this.logger.error(`gagal memusnahkan ${name}: ${(e as Error).message}`);
      }
    }
    await this.prisma.identityVerification.update({
      where: { id: row.id },
      data: { filesPurgedAt: new Date(), ktpPath: null, selfiePath: null },
    });
  }

  /** Job harian: kedaluwarsakan antrean yang lewat tempo + musnahkan berkasnya. */
  async purgeExpired() {
    const expired = await this.prisma.identityVerification.findMany({
      where: { status: 'MENUNGGU', expiresAt: { lt: new Date() } },
    });
    let count = 0;
    for (const row of expired) {
      const res = nextVerificationStatus(row.status as VerificationStatus, 'expire');
      if (!res.ok) continue;
      const updated = await this.prisma.identityVerification.update({
        where: { id: row.id },
        data: { status: 'KEDALUWARSA', reviewNote: 'Antrean kedaluwarsa — silakan ajukan ulang.' },
      });
      await this.purgeFiles(updated);
      await this.notification.create({
        userId: row.userId,
        type: 'SYSTEM' as never,
        title: 'Pengajuan verifikasi kedaluwarsa',
        message: 'Pengajuan verifikasi identitas Anda kedaluwarsa sebelum sempat ditinjau. Berkas Anda telah dimusnahkan — silakan ajukan ulang, mohon maaf atas ketidaknyamanannya.',
        data: {},
      }).catch(() => undefined);
      count++;
    }
    // jaring pengaman: musnahkan berkas DITOLAK yang belum termusnahkan
    const unpurged = await this.prisma.identityVerification.findMany({
      where: { status: 'DITOLAK', filesPurgedAt: null },
    });
    for (const row of unpurged) await this.purgeFiles(row);
    return { expired: count, purged: unpurged.length };
  }
}
