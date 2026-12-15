import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { parseCatalogModels, staleSlugs } from './ai-catalog.util';

/**
 * Model catalog sync (AI-05, rancangan §3.2). Two triggers, no cron needed:
 *  - manual: POST /admin/ai/catalog/sync (button in the panel)
 *  - lazy daily: the first catalog read of a day syncs if the data is older
 *    than 24h — same practical effect as a daily cron on a low-traffic admin.
 *
 * Models are NEVER auto-enabled: the admin enables them deliberately (§3.2).
 * Models that vanish from the catalog are flagged stale; tasks using them keep
 * running through their fallback chain (adapter), and the panel warns.
 */
@Injectable()
export class AiCatalogService {
  private readonly logger = new Logger(AiCatalogService.name);
  private syncing: Promise<{ upserted: number; staled: number }> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async sync(): Promise<{ upserted: number; staled: number }> {
    // Never run two syncs concurrently (lazy + manual could collide).
    if (this.syncing) return this.syncing;
    this.syncing = this.doSync().finally(() => { this.syncing = null; });
    return this.syncing;
  }

  private async doSync(): Promise<{ upserted: number; staled: number }> {
    const apiKey = process.env.OPENROUTER_API_KEY_ADMIN || process.env.OPENROUTER_API_KEY || '';
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    });
    if (!res.ok) throw new Error(`OpenRouter /models returned ${res.status}`);
    const rows = parseCatalogModels(await res.json());
    if (rows.length === 0) throw new Error('Katalog model kosong — sinkron dibatalkan untuk keamanan');

    const provider = await this.prisma.aiProvider.upsert({
      where: { key: 'openrouter' },
      update: {},
      create: {
        key: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1',
        keyEnvAdmin: 'OPENROUTER_API_KEY_ADMIN', keyEnvMember: 'OPENROUTER_API_KEY_MEMBER',
      },
    });

    let upserted = 0;
    const now = new Date();
    for (const row of rows) {
      await this.prisma.aiModel.upsert({
        where: { providerId_slug: { providerId: provider.id, slug: row.slug } },
        update: {
          name: row.name, inputKinds: row.inputKinds, outputKind: row.outputKind,
          pricing: row.pricing as object ?? undefined, contextLength: row.contextLength,
          isStale: false, syncedAt: now,
        },
        create: {
          providerId: provider.id, slug: row.slug, name: row.name,
          inputKinds: row.inputKinds, outputKind: row.outputKind,
          pricing: row.pricing as object ?? undefined, contextLength: row.contextLength,
          isStale: false, syncedAt: now,
        },
      });
      upserted++;
    }

    const existing = await this.prisma.aiModel.findMany({
      where: { providerId: provider.id, isStale: false },
      select: { slug: true },
    });
    const stale = staleSlugs(existing.map((m) => m.slug), rows.map((r) => r.slug));
    if (stale.length > 0) {
      await this.prisma.aiModel.updateMany({
        where: { providerId: provider.id, slug: { in: stale } },
        data: { isStale: true },
      });
      this.logger.warn(`${stale.length} model hilang dari katalog dan ditandai usang`);
    }

    // Warn about tasks whose primary model is stale — they run on fallbacks.
    const staleSet = new Set(stale);
    const affected = await this.prisma.aiTask.findMany({ select: { key: true, primaryModelSlug: true } });
    for (const t of affected) {
      if (staleSet.has(t.primaryModelSlug)) {
        this.logger.warn(`Tugas ${t.key} memakai model usang ${t.primaryModelSlug} — berjalan lewat fallback`);
      }
    }
    return { upserted, staled: stale.length };
  }

  /** Lazy daily sync: syncs when the newest row is older than 24h. Never throws. */
  async syncIfStale(): Promise<void> {
    try {
      const newest = await this.prisma.aiModel.findFirst({
        orderBy: { syncedAt: 'desc' }, select: { syncedAt: true },
      });
      const age = newest?.syncedAt ? Date.now() - newest.syncedAt.getTime() : Infinity;
      if (age > 24 * 3600 * 1000) await this.sync();
    } catch (err) {
      this.logger.warn(`Lazy catalog sync failed: ${(err as Error).message}`);
    }
  }

  async list(filter: { outputKind?: string; enabledOnly?: boolean }) {
    await this.syncIfStale();
    return this.prisma.aiModel.findMany({
      where: {
        ...(filter.outputKind ? { outputKind: filter.outputKind } : {}),
        ...(filter.enabledOnly ? { isEnabled: true } : {}),
      },
      orderBy: [{ isEnabled: 'desc' }, { slug: 'asc' }],
    });
  }

  async setEnabled(id: string, enabled: boolean) {
    return this.prisma.aiModel.update({ where: { id }, data: { isEnabled: enabled } });
  }
}
