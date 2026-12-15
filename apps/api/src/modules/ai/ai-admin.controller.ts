import { Controller, Get, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/database/prisma.service';
import { AiGatewayService, AiRunInput } from './ai-gateway.service';

/**
 * Admin AI panel endpoints. This first slice covers what AI-04 verification
 * needs (run a task, inspect the cost log, manage budgets, kill switch);
 * AI-08 builds the full panel (models, prompts, brand kit, assets) on top.
 */
@ApiTags('admin/ai')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/ai')
export class AiAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: AiGatewayService,
  ) {}

  @Post('run')
  @ApiOperation({ summary: 'Run an AI task (playground + production admin flows)' })
  async run(
    @CurrentUser('id') userId: string,
    @Body() body: { taskKey: string; vars?: Record<string, unknown>; instruction?: string; inputReferences?: string[] },
  ) {
    const input: AiRunInput = {
      vars: body.vars ?? {},
      instruction: body.instruction,
      inputReferences: body.inputReferences,
    };
    return this.gateway.run(body.taskKey, input, { userId, isAdmin: true, tier: null });
  }

  @Get('tasks')
  @ApiOperation({ summary: 'List AI tasks' })
  async tasks() {
    return this.prisma.aiTask.findMany({
      orderBy: { key: 'asc' },
      include: { activePrompt: { select: { id: true, version: true } } },
    });
  }

  @Get('generations')
  @ApiOperation({ summary: 'Cost log: recent generations' })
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
      return { ok: false, error: 'scope harus global | task | audience' };
    }
    const scopeKey = body.scopeKey ?? '';
    const row = await this.prisma.aiBudget.upsert({
      where: { scope_scopeKey: { scope: body.scope, scopeKey } },
      update: { monthlyLimitUsd: body.monthlyLimitUsd, warnNotifiedAt: null },
      create: { scope: body.scope, scopeKey, monthlyLimitUsd: body.monthlyLimitUsd },
    });
    return { ok: true, budget: row };
  }

  @Post('kill-switch')
  async killSwitch(@Body() body: { killed: boolean }) {
    await this.gateway.setMemberAiKilled(!!body.killed);
    return { ok: true, memberAiKilled: !!body.killed };
  }
}
