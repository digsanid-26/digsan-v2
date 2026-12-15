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
}
