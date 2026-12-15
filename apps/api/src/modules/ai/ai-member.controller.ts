import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { join, extname } from 'path';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/database/prisma.service';
import { AiCreditService } from './ai-credit.service';
import { AiGatewayService } from './ai-gateway.service';
import { estimateCostUsd, priceForTask } from './ai-credit.util';
import { isFaceManipulation, mayProcessPhoto } from './ai-policy.util';

/**
 * Endpoint Kredit AI untuk ANGGOTA (AI-14..17). Terpisah dari /admin/ai:
 * tidak ada isAdmin di sini — aktor selalu anggota biasa, sehingga kredit
 * selalu dicadangkan/dipotong sesuai aturan.
 */
@ApiTags('AI Member')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('ai')
export class AiMemberController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credits: AiCreditService,
    private readonly gateway: AiGatewayService,
  ) {}

  // ─── Dompet ──────────────────────────────────────────────────
  @Get('wallet')
  @ApiOperation({ summary: 'Saldo + riwayat Kredit AI + kurs tukar yang berlaku' })
  async wallet(@CurrentUser('id') userId: string) {
    await this.credits.ensureQuota(userId); // pengisian kuota malas — tanpa cron
    const [balance, history, exchange, quota] = await Promise.all([
      this.credits.balance(userId),
      this.credits.history(userId),
      this.credits.exchangeConfig(),
      this.credits.quotaConfig(),
    ]);
    return {
      balance,
      history: history.map((h) => ({
        id: h.id, amount: h.amount, kind: h.kind, taskKey: h.taskKey,
        expiresAt: h.expiresAt, createdAt: h.createdAt, meta: h.meta,
      })),
      exchange: { pointsPerCredit: exchange.pointsPerCredit, dailyLimit: exchange.dailyLimit, monthlyLimit: exchange.monthlyLimit },
      quota,
    };
  }

  @Post('wallet/exchange')
  @ApiOperation({ summary: 'Tukar poin menjadi Kredit AI — satu arah, tidak bisa kembali' })
  async exchange(@CurrentUser('id') userId: string, @Body() body: { points: number }) {
    if (!body.points || typeof body.points !== 'number') throw new BadRequestException('points wajib diisi');
    return this.credits.exchangePoints(userId, body.points);
  }

  // ─── Estimasi biaya SEBELUM tombol ditekan (DoD AI-17) ──────
  @Get('estimate/:taskKey')
  @ApiOperation({ summary: 'Perkiraan kredit untuk satu tugas + saldo + status persetujuan' })
  async estimate(@CurrentUser('id') userId: string, @Param('taskKey') taskKey: string) {
    const task = await this.prisma.aiTask.findUnique({ where: { key: taskKey } });
    if (!task || !task.isEnabled) throw new BadRequestException('Tugas tidak tersedia');
    const [modelRow, cfg, balance, memberRow] = await Promise.all([
      this.prisma.aiModel.findFirst({ where: { slug: task.primaryModelSlug }, select: { pricing: true } }),
      this.credits.creditConfig(),
      this.credits.balance(userId),
      this.prisma.user.findUnique({ where: { id: userId }, select: { aiConsents: true } }),
    ]);
    const estimated = estimateCostUsd(task.modality, modelRow?.pricing);
    const creditsNeeded = priceForTask(task, estimated, cfg);
    const consents = (memberRow?.aiConsents as Record<string, string> | null) ?? {};
    return {
      taskKey, creditsNeeded, balance,
      sufficient: balance >= creditsNeeded,
      consented: Boolean(consents[taskKey]),
      audience: task.audience,
      modality: task.modality,
    };
  }

  // ─── Persetujuan pemrosesan AI pihak ketiga (UU PDP) ────────
  @Post('consent')
  @ApiOperation({ summary: 'Beri persetujuan pemrosesan AI pihak ketiga untuk satu tugas' })
  async consent(@CurrentUser('id') userId: string, @Body() body: { taskKey: string }) {
    const task = await this.prisma.aiTask.findUnique({ where: { key: body.taskKey } });
    if (!task) throw new BadRequestException('Tugas tidak dikenal');
    const row = await this.prisma.user.findUnique({ where: { id: userId }, select: { aiConsents: true } });
    const consents = { ...((row?.aiConsents as Record<string, string> | null) ?? {}) };
    consents[task.key] = new Date().toISOString();
    await this.prisma.user.update({ where: { id: userId }, data: { aiConsents: consents } });
    return { consented: true, taskKey: task.key };
  }

  @Delete('consent/:taskKey')
  @ApiOperation({ summary: 'Cabut persetujuan — fitur terkait berhenti memproses data Anda' })
  async revokeConsent(@CurrentUser('id') userId: string, @Param('taskKey') taskKey: string) {
    const row = await this.prisma.user.findUnique({ where: { id: userId }, select: { aiConsents: true } });
    const consents = { ...((row?.aiConsents as Record<string, string> | null) ?? {}) };
    delete consents[taskKey];
    await this.prisma.user.update({ where: { id: userId }, data: { aiConsents: consents } });
    return { consented: false, taskKey };
  }

  // ─── Pemulihan foto (AI-19) ──────────────────────────────────
  @Post('photo/upload')
  @ApiOperation({ summary: 'Unggah foto untuk dipulihkan — hanya gambar, maks 5MB' })
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: (() => {
        const dir = join(process.cwd(), 'public', 'uploads', 'media');
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        return dir;
      })(),
      filename: (_req, file, cb) => cb(null, `member-${Date.now()}-${Math.round(Math.random() * 1e9)}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ok = file.mimetype.startsWith('image/');
      cb(ok ? null : new BadRequestException('Hanya gambar') as never, ok);
    },
  }))
  async photoUpload(@CurrentUser('id') userId: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Berkas tidak diterima');
    return this.prisma.mediaAsset.create({
      data: {
        fileName: file.filename,
        originalName: Buffer.from(file.originalname, 'latin1').toString('utf8'),
        url: `/api/uploads/media/${file.filename}`,
        mimeType: file.mimetype, size: file.size, uploadedById: userId,
      },
    });
  }

  @Post('photo/restore')
  @ApiOperation({ summary: 'Pulihkan foto lama — asli tidak pernah diubah, hasil berlabel AI' })
  async photoRestore(@CurrentUser('id') userId: string, @Body() body: {
    mediaAssetId: string;
    subject: 'self' | 'child_in_custody' | 'managed_person' | 'other_person';
    personId?: string;
    instruction?: string;
  }) {
    // ── kebijakan foto: hanya diri/anak walian/Person yang dikelola ──
    if (!body.subject) throw new BadRequestException('subjek foto wajib diisi');
    if (body.subject !== 'self' && !body.personId) throw new BadRequestException('personId wajib untuk subjek selain diri');
    // Stewardship: pengelola Person = userId akun, dibuat oleh guardian-nya, atau steward tercatat.
    const manages = (personId: string): boolean => {
      // diverifikasi async di bawah — closure sinkron untuk fungsi murni diisi setelah query
      return managedIds.has(personId);
    };
    const managedIds = new Set<string>();
    if (body.personId) {
      const person = await this.prisma.person.findUnique({ where: { id: body.personId }, select: { userId: true, stewards: { select: { userId: true } } } });
      if (person && (person.userId === userId || person.stewards.some((st) => st.userId === userId))) managedIds.add(body.personId);
    }
    const verdict = mayProcessPhoto(
      body.subject === 'self' ? { kind: 'self' } : { kind: body.subject, personId: body.personId! } as never,
      { managesPerson: manages },
    );
    if (!verdict.ok) throw new ForbiddenException(verdict.message);

    // ── tukar wajah/deepfake ditolak kata per kata ──
    if (body.instruction && isFaceManipulation(body.instruction)) {
      throw new BadRequestException('Tukar wajah atau manipulasi identitas tidak tersedia — fitur ini hanya memulihkan foto');
    }

    // ── berkas milik sendiri ──
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: body.mediaAssetId } });
    if (!asset || asset.uploadedById !== userId) throw new ForbiddenException('Berkas tidak dikenal');

    const abs = join(process.cwd(), 'public', 'uploads', asset.url.replace('/api/uploads/', ''));
    if (!existsSync(abs)) throw new BadRequestException('Berkas tidak ada di server');
    const dataUrl = `data:${asset.mimeType};base64,${readFileSync(abs).toString('base64')}`;

    const promptExtra = body.instruction ? ` Additional member request: ${body.instruction.substring(0, 300)}` : '';
    const r = await this.gateway.run('member.photo.restore', {
      vars: { prompt: '' },
      inputReferences: [dataUrl],
      instruction: promptExtra,
    }, { userId, isAdmin: false, tier: null });

    if (r.kind !== 'image') throw new BadRequestException('Keluaran bukan gambar');
    // label "dipulihkan dengan AI" pada aset hasil — asli tidak pernah disentuh
    await this.prisma.aiAsset.updateMany({
      where: { url: r.url },
      data: { meta: { restoredWithAi: true, sourceMediaAssetId: asset.id, label: 'Dipulihkan dengan AI' } },
    });
    return { url: r.url, originalUrl: asset.url, label: 'Dipulihkan dengan AI' };
  }

  // ─── Menjalankan tugas anggota ───────────────────────────────
  @Post('run')
  @ApiOperation({ summary: 'Jalankan tugas audience member — memotong Kredit AI sesuai biaya nyata' })
  async run(@CurrentUser('id') userId: string, @Body() body: { taskKey: string; vars?: Record<string, unknown>; instruction?: string }) {
    if (!body.taskKey) throw new BadRequestException('taskKey wajib diisi');
    const task = await this.prisma.aiTask.findUnique({ where: { key: body.taskKey } });
    if (!task) throw new BadRequestException('Tugas tidak dikenal');
    if (task.audience !== 'member') throw new BadRequestException('Tugas ini bukan untuk anggota');
    return this.gateway.run(body.taskKey, { vars: body.vars, instruction: body.instruction }, {
      userId, isAdmin: false, tier: null,
    });
  }
}
