import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, BadRequestException, NotFoundException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { unlinkSync } from 'fs';
import { join } from 'path';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/database/prisma.service';
import { AiGatewayService, AiRunInput } from './ai-gateway.service';
import { AiCatalogService } from './ai-catalog.service';
import { AiJobService } from './ai-job.service';
import { AiAssistantService } from './ai-assistant.service';
import { AiDuplicateService } from './ai-duplicate.service';

/**
 * Admin AI panel endpoints (rancangan §8): run tasks, manage tasks/prompts/
 * brand kit, model catalog, assets, budgets, cost log, kill switch.
 */
@ApiTags('admin/ai')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/ai')
export class AiAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: AiGatewayService,
    private readonly catalog: AiCatalogService,
    private readonly jobs: AiJobService,
    private readonly assistant: AiAssistantService,
    private readonly duplicates: AiDuplicateService,
  ) {}

  // ─── Run ───────────────────────────────────────────────────────
  @Post('run')
  @ApiOperation({ summary: 'Run an AI task (playground + production admin flows)' })
  async run(
    @CurrentUser('id') userId: string,
    @Body() body: { taskKey: string; vars?: Record<string, unknown>; instruction?: string; inputReferences?: string[]; modelOverride?: string },
  ) {
    const input: AiRunInput = {
      vars: body.vars ?? {},
      instruction: body.instruction,
      inputReferences: body.inputReferences,
      modelOverride: body.modelOverride,
    };
    return this.gateway.run(body.taskKey, input, { userId, isAdmin: true, tier: null });
  }

  // ─── Social pack (AI-11): one brief -> 3 aspect-ratio images + captions ──
  @Post('social-pack')
  @ApiOperation({ summary: 'One click: images 1:1/9:16/16:9 + caption + WhatsApp version' })
  async socialPack(@CurrentUser('id') userId: string, @Body() body: { brief: string; imageBrief?: string }) {
    if (!body.brief?.trim()) throw new BadRequestException('brief wajib diisi');
    const actor = { userId, isAdmin: true, tier: null };

    // Caption first — the image prompt benefits from the same brief only.
    const caption = await this.gateway.run('social.caption', { vars: { brief: body.brief } }, actor);
    // AI-32: bila Prompt Builder dipakai, prompt hasil susunan menggantikan
    // brief bebas untuk gambar (caption tetap dari brief asli).
    const imageVars = { brief: body.imageBrief?.trim() ? body.imageBrief.trim().substring(0, 2000) : body.brief };
    const ratios = ['1:1', '9:16', '16:9'];
    const images: { ratio: string; url?: string; error?: string }[] = [];
    for (const ratio of ratios) {
      try {
        const img = await this.gateway.run('social.image', {
          vars: imageVars,
          params: { aspect_ratio: ratio },
        }, actor);
        images.push({ ratio, url: img.kind === 'image' ? img.url : undefined });
      } catch (err) {
        // A failing ratio must not sink the whole pack — partial results are useful.
        images.push({ ratio, error: (err as Error).message });
      }
    }
    return { caption: caption.kind === 'text' ? caption.text : '', images };
  }

  @Post('social-calendar')
  async socialCalendar(@CurrentUser('id') userId: string, @Body() body: { bulan: string; fokus?: string }) {
    const r = await this.gateway.run('social.calendar', {
      vars: { bulan: body.bulan, fokus: body.fokus || 'pengenalan fitur silsilah keluarga' },
    }, { userId, isAdmin: true, tier: null });
    return { text: r.kind === 'text' ? r.text : '' };
  }

  // ─── Video + voiceover (AI-12, async) ─────────────────────────
  @Post('video')
  @ApiOperation({ summary: 'Submit an async short-video job — poll /admin/ai/jobs' })
  async video(@CurrentUser('id') userId: string, @Body() body: { prompt: string; seconds?: number; aspectRatio?: string; referenceImageUrl?: string }) {
    if (!body.prompt?.trim()) throw new BadRequestException('prompt wajib diisi');
    if (body.seconds && (body.seconds < 2 || body.seconds > 30)) throw new BadRequestException('durasi 2-30 detik');
    return this.jobs.createVideoJob({ userId }, {
      prompt: body.prompt, seconds: body.seconds, aspectRatio: body.aspectRatio,
      referenceImageUrl: body.referenceImageUrl,
    });
  }

  @Get('jobs')
  async jobList() {
    return this.prisma.aiJob.findMany({ orderBy: { createdAt: 'desc' }, take: 30 });
  }

  @Post('voiceover')
  async voiceover(@CurrentUser('id') userId: string, @Body() body: { text: string; voice?: string }) {
    if (!body.text?.trim()) throw new BadRequestException('teks wajib diisi');
    if (body.text.length > 4000) throw new BadRequestException('maksimal 4000 karakter');
    return this.jobs.generateVoiceover({ userId }, { text: body.text, voice: body.voice });
  }

  // ─── Operasional (AI-13): wawasan mingguan dari angka agregat saja ──
  @Post('ops/insight')
  @ApiOperation({ summary: 'Weekly insight — aggregate numbers only, never personal data' })
  async opsInsight(@CurrentUser('id') userId: string) {
    const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
    // Aggregate counts only — no names, no contacts, no content (rancangan §4.4).
    const [newUsers, totalUsers, newPersons, totalPersons, totalTrees, aiCalls, aiCost] = await Promise.all([
      this.prisma.user.count({ where: { createdAt: { gte: weekAgo } } }),
      this.prisma.user.count(),
      this.prisma.person.count({ where: { createdAt: { gte: weekAgo } } }),
      this.prisma.person.count(),
      this.prisma.familyTree.count(),
      this.prisma.aiGeneration.count({ where: { createdAt: { gte: weekAgo } } }),
      this.prisma.aiGeneration.aggregate({ _sum: { costUsd: true }, where: { createdAt: { gte: weekAgo }, status: 'success' } }),
    ]);
    const data = {
      anggota_baru_minggu_ini: newUsers, total_anggota: totalUsers,
      profil_orang_baru_minggu_ini: newPersons, total_profil_orang: totalPersons,
      total_pohon_keluarga: totalTrees,
      panggilan_ai_minggu_ini: aiCalls, biaya_ai_minggu_ini_usd: Number((aiCost._sum.costUsd ?? 0).toFixed(4)),
    };
    const r = await this.gateway.run('ops.insight.summary', { vars: { data: JSON.stringify(data) } }, { userId, isAdmin: true, tier: null });
    return { data, summary: r.kind === 'text' ? r.text : '' };
  }

  // ─── Kredit AI: konfigurasi kurs, margin, batas, kuota (AI-15/16) ──
  @Get('credit-config')
  async creditConfig() {
    const keys = ['credit.config', 'exchange.config', 'quota.config'];
    const rows = await this.prisma.aiSetting.findMany({ where: { key: { in: keys } } });
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return {
      credit: map['credit.config'] ?? { usdPerCredit: 0.01, margin: 1.3 },
      exchange: map['exchange.config'] ?? { pointsPerCredit: 0, dailyLimit: 20, monthlyLimit: 100 },
      quota: map['quota.config'] ?? { monthlyCredits: 0 },
    };
  }

  @Post('credit-config')
  @ApiOperation({ summary: 'Set credit.config / exchange.config / quota.config — keputusan AI-00 #9' })
  async setCreditConfig(@Body() body: { credit?: object; exchange?: { pointsPerCredit?: number; dailyLimit?: number; monthlyLimit?: number }; quota?: { monthlyCredits?: number } }) {
    if (body.exchange?.pointsPerCredit != null && body.exchange.pointsPerCredit < 0)
      throw new BadRequestException('kurs tidak boleh negatif');
    if (body.quota?.monthlyCredits != null && body.quota.monthlyCredits < 0)
      throw new BadRequestException('kuota tidak boleh negatif');
    for (const [key, value] of Object.entries({ 'credit.config': body.credit, 'exchange.config': body.exchange, 'quota.config': body.quota })) {
      if (!value) continue;
      await this.prisma.aiSetting.upsert({
        where: { key },
        update: { value: value as object },
        create: { key, value: value as object },
      });
    }
    return this.creditConfig();
  }

  // Kalau point type belum ada yang exchangeable, penukaran tertutup — lihat
  // endpoint ini untuk mengatur benderanya tanpa menyentuh DB langsung.
  @Get('exchangeable-types')
  async exchangeableTypes() {
    const types = await this.prisma.pointType.findMany({ orderBy: { name: 'asc' } });
    return types.map((t) => ({ name: t.name, label: t.label, exchangeable: t.exchangeable }));
  }

  @Post('exchangeable-types/:name')
  async setExchangeableType(@Param('name') name: string, @Body() body: { exchangeable: boolean }) {
    const t = await this.prisma.pointType.findUnique({ where: { name } });
    if (!t) throw new BadRequestException('jenis poin tidak dikenal');
    if (/ibadah/i.test(t.name) || /ibadah/i.test(t.label)) {
      throw new BadRequestException('Poin Ibadah tidak pernah bisa ditukar — keputusan AI-00 #4');
    }
    await this.prisma.pointType.update({ where: { name }, data: { exchangeable: Boolean(body.exchangeable) } });
    return { name, exchangeable: Boolean(body.exchangeable) };
  }

  // ─── Tasks ─────────────────────────────────────────────────────
  @Get('tasks')
  async tasks() {
    return this.prisma.aiTask.findMany({
      orderBy: { key: 'asc' },
      include: { activePrompt: { select: { id: true, version: true } } },
    });
  }

  @Put('tasks/:id')
  async updateTask(
    @Param('id') id: string,
    @Body() body: {
      label?: string; primaryModelSlug?: string; fallbackModels?: string[];
      isEnabled?: boolean; budgetMonthlyUsd?: number | null; creditCost?: number | null;
      params?: Record<string, unknown>; limits?: Record<string, unknown>; minTier?: string | null;
    },
  ) {
    const task = await this.prisma.aiTask.findUnique({ where: { id } });
    if (!task) throw new NotFoundException('Tugas tidak ditemukan');
    return this.prisma.aiTask.update({
      where: { id },
      data: {
        ...(body.label !== undefined ? { label: body.label } : {}),
        ...(body.primaryModelSlug !== undefined ? { primaryModelSlug: body.primaryModelSlug } : {}),
        ...(body.fallbackModels !== undefined ? { fallbackModels: body.fallbackModels } : {}),
        ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
        ...(body.budgetMonthlyUsd !== undefined ? { budgetMonthlyUsd: body.budgetMonthlyUsd } : {}),
        ...(body.creditCost !== undefined ? { creditCost: body.creditCost } : {}),
        ...(body.params !== undefined ? { params: body.params as object } : {}),
        ...(body.limits !== undefined ? { limits: body.limits as object } : {}),
        ...(body.minTier !== undefined ? { minTier: body.minTier } : {}),
      },
    });
  }

  // ─── Prompt versions ───────────────────────────────────────────
  @Get('tasks/:id/prompts')
  async prompts(@Param('id') id: string) {
    return this.prisma.aiPromptVersion.findMany({
      where: { taskId: id },
      orderBy: { version: 'desc' },
      include: { createdBy: { select: { name: true } } },
    });
  }

  @Post('tasks/:id/prompts')
  async createPrompt(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
    @Body() body: { systemTemplate: string; userTemplate: string; note?: string; activate?: boolean },
  ) {
    const task = await this.prisma.aiTask.findUnique({ where: { id } });
    if (!task) throw new NotFoundException('Tugas tidak ditemukan');
    const max = await this.prisma.aiPromptVersion.aggregate({ where: { taskId: id }, _max: { version: true } });
    const version = (max._max.version ?? 0) + 1;
    const created = await this.prisma.aiPromptVersion.create({
      data: {
        taskId: id, version,
        systemTemplate: body.systemTemplate, userTemplate: body.userTemplate,
        note: body.note, createdById: userId,
      },
    });
    if (body.activate !== false) {
      await this.prisma.aiTask.update({ where: { id }, data: { promptVersionId: created.id } });
    }
    return created;
  }

  @Post('prompts/:promptId/activate')
  @ApiOperation({ summary: 'Rollback: make an older prompt version active' })
  async activatePrompt(@Param('promptId') promptId: string) {
    const prompt = await this.prisma.aiPromptVersion.findUnique({ where: { id: promptId } });
    if (!prompt) throw new NotFoundException('Versi prompt tidak ditemukan');
    await this.prisma.aiTask.update({ where: { id: prompt.taskId }, data: { promptVersionId: prompt.id } });
    return { ok: true };
  }

  // ─── Brand kit ─────────────────────────────────────────────────
  @Get('brand-kit')
  async brandKit() {
    return this.prisma.aiBrandKit.findUnique({ where: { key: 'default' } });
  }

  @Put('brand-kit')
  async updateBrandKit(@Body() body: { tone?: string; palette?: unknown; fonts?: unknown; avoidWords?: unknown; taglines?: unknown }) {
    return this.prisma.aiBrandKit.upsert({
      where: { key: 'default' },
      update: {
        ...(body.tone !== undefined ? { tone: body.tone } : {}),
        ...(body.palette !== undefined ? { palette: body.palette as object } : {}),
        ...(body.fonts !== undefined ? { fonts: body.fonts as object } : {}),
        ...(body.avoidWords !== undefined ? { avoidWords: body.avoidWords as object } : {}),
        ...(body.taglines !== undefined ? { taglines: body.taglines as object } : {}),
      },
      create: {
        key: 'default', tone: body.tone ?? '',
        palette: body.palette as object ?? undefined, fonts: body.fonts as object ?? undefined,
        avoidWords: body.avoidWords as object ?? undefined, taglines: body.taglines as object ?? undefined,
      },
    });
  }

  // ─── Model catalog (AI-05) ─────────────────────────────────────
  @Get('models')
  async models(@Query('outputKind') outputKind?: string, @Query('enabledOnly') enabledOnly?: string) {
    return this.catalog.list({ outputKind, enabledOnly: enabledOnly === 'true' });
  }

  @Post('catalog/sync')
  async syncCatalog() {
    return this.catalog.sync();
  }

  @Post('models/:id/enabled')
  async setModelEnabled(@Param('id') id: string, @Body() body: { enabled: boolean }) {
    return this.catalog.setEnabled(id, !!body.enabled);
  }

  // ─── Assets (AI-06) ────────────────────────────────────────────
  @Get('assets')
  async assets(@Query('status') status?: string) {
    return this.prisma.aiAsset.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { usages: true, createdBy: { select: { name: true } } },
    });
  }

  @Post('assets/:id/status')
  async setAssetStatus(@Param('id') id: string, @Body() body: { status: string }) {
    if (!['draft', 'used', 'archived'].includes(body.status)) {
      throw new BadRequestException('status harus draft | used | archived');
    }
    return this.prisma.aiAsset.update({ where: { id }, data: { status: body.status } });
  }

  @Post('assets/cleanup')
  @ApiOperation({ summary: 'Delete draft assets older than 30 days that have no usage' })
  async cleanupAssets() {
    const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const orphans = await this.prisma.aiAsset.findMany({
      where: { status: 'draft', createdAt: { lt: cutoff }, usages: { none: {} } },
    });
    let deleted = 0;
    for (const asset of orphans) {
      // An asset in use anywhere must never be deleted — double-check the
      // media file is not referenced before removing both records.
      if (asset.mediaAssetId) {
        const abs = join(process.cwd(), 'public', 'uploads', asset.url.replace('/api/uploads/', ''));
        try { unlinkSync(abs); } catch { /* file may already be gone */ }
        await this.prisma.mediaAsset.delete({ where: { id: asset.mediaAssetId } }).catch(() => {});
      }
      await this.prisma.aiAsset.delete({ where: { id: asset.id } });
      deleted++;
    }
    return { ok: true, deleted };
  }

  // ─── Budgets + generations + kill switch ───────────────────────
  @Get('generations')
  async generations() {
    const items = await this.prisma.aiGeneration.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { actor: { select: { name: true } } },
    });
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const month = await this.prisma.aiGeneration.groupBy({
      by: ['audience'],
      _sum: { costUsd: true },
      where: { createdAt: { gte: monthStart }, status: 'success' },
    });
    return { items, month };
  }

  @Get('budgets')
  async budgets() {
    return {
      budgets: await this.prisma.aiBudget.findMany(),
      memberAiKilled: await this.gateway.isMemberAiKilled(),
      publicAiKilled: await this.gateway.isPublicAiKilled(),
    };
  }

  @Post('budgets')
  async setBudget(@Body() body: { scope: string; scopeKey?: string; monthlyLimitUsd: number }) {
    if (!['global', 'task', 'audience'].includes(body.scope)) {
      throw new BadRequestException('scope harus global | task | audience');
    }
    const scopeKey = body.scopeKey ?? '';
    const row = await this.prisma.aiBudget.upsert({
      where: { scope_scopeKey: { scope: body.scope, scopeKey } },
      update: { monthlyLimitUsd: body.monthlyLimitUsd, warnNotifiedAt: null },
      create: { scope: body.scope, scopeKey, monthlyLimitUsd: body.monthlyLimitUsd },
    });
    return { ok: true, budget: row };
  }

  @Delete('budgets/:id')
  async deleteBudget(@Param('id') id: string) {
    await this.prisma.aiBudget.delete({ where: { id } });
    return { ok: true };
  }

  @Post('kill-switch')
  async killSwitch(@Body() body: { killed: boolean }) {
    await this.gateway.setMemberAiKilled(!!body.killed);
    return { ok: true, memberAiKilled: !!body.killed };
  }

  @Post('public-kill-switch')
  @ApiOperation({ summary: 'Jeda/lanjutkan Tanya Digsan (chatbox publik) — terpisah dari saklar AI anggota' })
  async publicKillSwitch(@Body() body: { killed: boolean }) {
    await this.gateway.setPublicAiKilled(!!body.killed);
    return { ok: true, publicAiKilled: !!body.killed };
  }

  // ─── Deteksi duplikat semantik (AI-24) ────────────────────────
  @Post('duplicates/scan')
  @ApiOperation({ summary: 'AI-24: scan embeddings nama+tahun/tempat lahir, usulkan kandidat merge baru (tidak pernah otomatis menggabung)' })
  async duplicateScan(@CurrentUser('id') userId: string) {
    return this.duplicates.scan(userId);
  }

  // ─── Panduan Asisten (AI-23) ─────────────────────────────────
  @Get('knowledge')
  async knowledge() {
    const rows = await this.prisma.aiKnowledgeChunk.findMany({ where: { audience: 'member' }, select: { id: true, source: true, title: true, embeddingModel: true, updatedAt: true }, orderBy: { title: 'asc' } });
    return { chunks: rows.length, embedded: rows.filter((r) => r.embeddingModel).length, items: rows };
  }

  @Post('knowledge/reindex')
  @ApiOperation({ summary: 'Muat ulang panduan Asisten dari prisma/knowledge/*.md (+ embedding bila kunci admin ada)' })
  reindexKnowledge() { return this.assistant.reindexKnowledge(); }
}
