import { BadRequestException, Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/database/prisma.service';
import { AiCreditService } from './ai-credit.service';
import { AiGatewayService } from './ai-gateway.service';
import { estimateCostUsd, priceForTask } from './ai-credit.util';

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
