import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/database/prisma.service';
import { AiGatewayService } from '../ai/ai-gateway.service';

@Injectable()
export class AdvertisingAdminService {
  private readonly logger = new Logger(AdvertisingAdminService.name);

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private aiGateway: AiGatewayService,
  ) {}

  // ─── DASHBOARD STATS ───────────────────────────────────────

  async getStats() {
    const [spots, banners, assignments, activeAssignments] = await Promise.all([
      this.prisma.adSpot.count(),
      this.prisma.adBanner.count(),
      this.prisma.adAssignment.count(),
      this.prisma.adAssignment.count({ where: { isActive: true } }),
    ]);

    const totalRevenue = await this.prisma.adAssignment.aggregate({
      _sum: { rate: true },
      where: { rate: { not: null } },
    });

    const spotsWithAssignments = await this.prisma.adSpot.findMany({
      include: {
        assignments: {
          where: { isActive: true },
          include: { banner: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const spotList = spotsWithAssignments.map((s) => ({
      id: s.id,
      key: s.key,
      label: s.label,
      page: s.page,
      position: s.position,
      aspectRatio: s.aspectRatio,
      maxSlots: s.maxSlots,
      isActive: s.isActive,
      deviceMode: s.deviceMode,
      activeBanners: s.assignments.length,
      currentBanner: s.assignments[0]?.banner ?? null,
      assignments: s.assignments.map((a) => ({
        id: a.id,
        startDate: a.startDate,
        endDate: a.endDate,
        rate: a.rate,
        isActive: a.isActive,
        banner: a.banner,
      })),
    }));

    return {
      totals: {
        spots,
        banners,
        assignments,
        activeAssignments,
        totalRevenue: totalRevenue._sum.rate ?? 0,
      },
      spots: spotList,
    };
  }

  // ─── SPOTS CRUD ────────────────────────────────────────────

  async createSpot(data: { key: string; label: string; description?: string; page?: string; position?: string; aspectRatio?: string; maxSlots?: number; deviceMode?: string }) {
    const existing = await this.prisma.adSpot.findUnique({ where: { key: data.key } });
    if (existing) throw new BadRequestException('Spot key already exists');
    return this.prisma.adSpot.create({ data });
  }

  async updateSpot(id: string, data: { label?: string; description?: string; page?: string; position?: string; aspectRatio?: string; maxSlots?: number; deviceMode?: string; isActive?: boolean }) {
    const spot = await this.prisma.adSpot.findUnique({ where: { id } });
    if (!spot) throw new NotFoundException('Spot not found');
    return this.prisma.adSpot.update({ where: { id }, data });
  }

  async deleteSpot(id: string) {
    const spot = await this.prisma.adSpot.findUnique({ where: { id } });
    if (!spot) throw new NotFoundException('Spot not found');
    await this.prisma.adSpot.delete({ where: { id } });
    return { deleted: true };
  }

  async listSpots() {
    return this.prisma.adSpot.findMany({
      include: {
        assignments: {
          where: { isActive: true },
          include: { banner: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  // ─── BANNERS CRUD ──────────────────────────────────────────

  async createBanner(userId: string, data: { title: string; imageUrl: string; linkUrl?: string; aspectRatio?: string; width?: number; height?: number; isAiGenerated?: boolean; aiPrompt?: string }) {
    return this.prisma.adBanner.create({
      data: { ...data, createdById: userId },
    });
  }

  async updateBanner(id: string, data: { title?: string; imageUrl?: string; linkUrl?: string; aspectRatio?: string; width?: number; height?: number }) {
    const banner = await this.prisma.adBanner.findUnique({ where: { id } });
    if (!banner) throw new NotFoundException('Banner not found');
    return this.prisma.adBanner.update({ where: { id }, data });
  }

  async deleteBanner(id: string) {
    const banner = await this.prisma.adBanner.findUnique({ where: { id } });
    if (!banner) throw new NotFoundException('Banner not found');
    await this.prisma.adBanner.delete({ where: { id } });
    return { deleted: true };
  }

  async listBanners() {
    return this.prisma.adBanner.findMany({
      include: { createdBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ─── ASSIGNMENTS CRUD ──────────────────────────────────────

  async assignBanner(userId: string, data: { spotId: string; bannerId: string; startDate?: string; endDate?: string; rate?: number; discountRole?: string }) {
    const [spot, banner] = await Promise.all([
      this.prisma.adSpot.findUnique({ where: { id: data.spotId } }),
      this.prisma.adBanner.findUnique({ where: { id: data.bannerId } }),
    ]);
    if (!spot) throw new NotFoundException('Spot not found');
    if (!banner) throw new NotFoundException('Banner not found');

    return this.prisma.adAssignment.create({
      data: {
        spotId: data.spotId,
        bannerId: data.bannerId,
        assignedById: userId,
        startDate: data.startDate ? new Date(data.startDate) : new Date(),
        endDate: data.endDate ? new Date(data.endDate) : null,
        rate: data.rate ?? null,
        discountRole: data.discountRole ?? null,
        isActive: true,
      },
      include: { spot: true, banner: true },
    });
  }

  async updateAssignment(id: string, data: { startDate?: string; endDate?: string; rate?: number; discountRole?: string; isActive?: boolean }) {
    const assignment = await this.prisma.adAssignment.findUnique({ where: { id } });
    if (!assignment) throw new NotFoundException('Assignment not found');
    return this.prisma.adAssignment.update({
      where: { id },
      data: {
        ...(data.startDate && { startDate: new Date(data.startDate) }),
        ...(data.endDate !== undefined && { endDate: data.endDate ? new Date(data.endDate) : null }),
        ...(data.rate !== undefined && { rate: data.rate }),
        ...(data.discountRole !== undefined && { discountRole: data.discountRole }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
      },
      include: { spot: true, banner: true },
    });
  }

  async deleteAssignment(id: string) {
    const assignment = await this.prisma.adAssignment.findUnique({ where: { id } });
    if (!assignment) throw new NotFoundException('Assignment not found');
    await this.prisma.adAssignment.delete({ where: { id } });
    return { deleted: true };
  }

  async listAssignments() {
    return this.prisma.adAssignment.findMany({
      include: { spot: true, banner: true, assignedBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ─── PUBLIC: Get active banners for a spot key ─────────────

  async getActiveBannersForSpot(spotKey: string) {
    const now = new Date();
    const spot = await this.prisma.adSpot.findUnique({
      where: { key: spotKey },
    });
    if (!spot || !spot.isActive) return { spot: null, banners: [] };

    const assignments = await this.prisma.adAssignment.findMany({
      where: {
        spotId: spot.id,
        isActive: true,
        startDate: { lte: now },
        OR: [{ endDate: null }, { endDate: { gte: now } }],
      },
      include: { banner: true },
      orderBy: { createdAt: 'desc' },
      take: spot.maxSlots,
    });

    return {
      spot: { id: spot.id, key: spot.key, label: spot.label, aspectRatio: spot.aspectRatio, maxSlots: spot.maxSlots, deviceMode: spot.deviceMode },
      banners: assignments.map((a) => ({
        id: a.banner.id,
        title: a.banner.title,
        imageUrl: a.banner.imageUrl,
        linkUrl: a.banner.linkUrl,
        aspectRatio: a.banner.aspectRatio,
      })),
    };
  }

  // ─── PUBLIC: Get all active spots for a page ───────────────

  async getActiveSpotsForPage(page: string) {
    const now = new Date();
    const spots = await this.prisma.adSpot.findMany({
      where: { page, isActive: true },
      include: {
        assignments: {
          where: {
            isActive: true,
            startDate: { lte: now },
            OR: [{ endDate: null }, { endDate: { gte: now } }],
          },
          include: { banner: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    return spots.map((s) => ({
      key: s.key,
      label: s.label,
      aspectRatio: s.aspectRatio,
      maxSlots: s.maxSlots,
      deviceMode: s.deviceMode,
      banners: s.assignments.slice(0, s.maxSlots).map((a) => ({
        id: a.banner.id,
        title: a.banner.title,
        imageUrl: a.banner.imageUrl,
        linkUrl: a.banner.linkUrl,
        aspectRatio: a.banner.aspectRatio,
      })),
    }));
  }

  // ─── AI IMAGE GENERATION (OpenRouter) ──────────────────────

  /**
   * AI banner generation (AI-07) — the endpoint stays compatible, but all
   * provider logic now lives in the centralized gateway: task configuration,
   * fallback models, cost logging, budgets, and media library registration.
   * The prompt construction below is ads-specific and stays here.
   */
  async generateAiImage(userId: string, params: {
    prompt: string;
    includeText?: boolean;
    textContent?: string;
    fontFamily?: string;
    colorScheme?: string;
    aspectRatio?: string;
    style?: string;
    model?: string;
    attachments?: string[];
  }): Promise<{ imageUrl: string; prompt: string }> {
    const { prompt, includeText, textContent, fontFamily, colorScheme, aspectRatio, style, model, attachments } = params;

    const parts: string[] = [prompt];
    if (style) parts.push(`Style: ${style}`);
    if (includeText && textContent) parts.push(`Include text: "${textContent}"`);
    if (fontFamily) parts.push(`Font: ${fontFamily}`);
    if (colorScheme) parts.push(`Color scheme: ${colorScheme}`);
    if (aspectRatio) parts.push(`Aspect ratio: ${aspectRatio}`);
    if (!includeText) parts.push('No text, image only');
    const fullPrompt = parts.join('. ');

    this.logger.log(`AI banner via gateway task ads.banner.image: ${fullPrompt.substring(0, 100)}...`);
    const result = await this.aiGateway.run('ads.banner.image', {
      vars: { prompt: fullPrompt },
      inputReferences: (attachments ?? []).filter(Boolean),
      params: aspectRatio ? { aspect_ratio: aspectRatio } : undefined,
      modelOverride: model,
    }, { userId, isAdmin: true, tier: null });

    if (result.kind !== 'image') {
      throw new BadRequestException('AI image generation returned no image.');
    }
    return { imageUrl: result.url, prompt: fullPrompt };
  }
}
