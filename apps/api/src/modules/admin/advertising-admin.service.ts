import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/database/prisma.service';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { AiOverlayService } from '../ai/ai-overlay.service';
import {
  ASPECT_RATIOS, FIELD_TIPS, LIGHTING_SUGGESTIONS, MOOD_SUGGESTIONS, PURPOSES, STYLE_SUGGESTIONS, TEXT_SPACES,
  brandFont, compileAdPrompt, effectivePalette, hasBlocker, lintAdBrief, type AdBrief, type AdOverlayText, type BrandKitLite, type TextSpace,
} from '../ai/ai-prompt-builder.util';

/**
 * Zona bebas iklan (rancangan ibadah §6): halaman/fitur ibadah tidak pernah
 * menampilkan iklan — ditegakkan di server saat pembuatan spot MAUPUN
 * penayangan, supaya tidak bergantung pada disiplin admin.
 */
export function isAdFreePage(page?: string | null): boolean {
  return !!page && page.toLowerCase().includes('ibadah');
}

@Injectable()
export class AdvertisingAdminService {
  private readonly logger = new Logger(AdvertisingAdminService.name);

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private aiGateway: AiGatewayService,
    private aiOverlay: AiOverlayService,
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
    if (isAdFreePage(data.page) || isAdFreePage(data.key)) {
      throw new BadRequestException('Halaman ibadah adalah zona bebas iklan — spot tidak dapat dibuat untuknya');
    }
    return this.prisma.adSpot.create({ data });
  }

  async updateSpot(id: string, data: { key?: string; label?: string; description?: string; page?: string; position?: string; aspectRatio?: string; maxSlots?: number; deviceMode?: string; isActive?: boolean }) {
    const spot = await this.prisma.adSpot.findUnique({ where: { id } });
    if (!spot) throw new NotFoundException('Spot not found');
    if (isAdFreePage(data.page) || (data.key !== undefined && isAdFreePage(data.key))) {
      throw new BadRequestException('Halaman ibadah adalah zona bebas iklan — spot tidak dapat diarahkan ke sana');
    }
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
    // Zona bebas iklan (IB-05): spot apa pun yang dikaitkan ke ibadah tidak tayang.
    if (isAdFreePage(spotKey)) return { spot: null, banners: [] };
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
    // Zona bebas iklan (IB-05): tidak ada iklan yang boleh tayang di halaman
    // ibadah, apa pun yang tersimpan di basis data.
    if (isAdFreePage(page)) return [];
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
  // ─── PROMPT BUILDER (AI-27/29/31) ─────────────────────────

  private async brandKit(): Promise<BrandKitLite> {
    const kit = await this.prisma.aiBrandKit.findUnique({ where: { key: 'default' } });
    return {
      palette: (kit?.palette as BrandKitLite['palette']) ?? null,
      fonts: (kit?.fonts as BrandKitLite['fonts']) ?? null,
      avoidWords: Array.isArray(kit?.avoidWords) ? (kit!.avoidWords as string[]) : [],
    };
  }

  private async spotRatio(spotId?: string): Promise<string | null> {
    if (!spotId) return null;
    const spot = await this.prisma.adSpot.findUnique({ where: { id: spotId }, select: { aspectRatio: true } });
    return spot?.aspectRatio ?? null;
  }

  /** Pilihan form + tips + spot aktif + palet merek — satu sumber untuk UI. */
  async builderOptions() {
    const [kit, spots, presets] = await Promise.all([
      this.brandKit(),
      this.prisma.adSpot.findMany({ where: { isActive: true }, select: { id: true, label: true, aspectRatio: true, page: true }, orderBy: { label: 'asc' } }),
      // AI-28: pilihan gaya/suasana/cahaya/templat dari pustaka preset admin;
      // bila kategori kosong di DB, pakai bawaan util.
      this.prisma.aiPromptPreset.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }] }),
    ]);
    const pick = (cat: string, fallback: string[]) => {
      const vals = presets.filter((p) => p.category === cat).map((p) => p.fragment || p.label);
      return vals.length ? vals : fallback;
    };
    return {
      purposes: PURPOSES.map(({ value, label, hint }) => ({ value, label, hint })),
      textSpaces: TEXT_SPACES.map(({ value, label }) => ({ value, label })),
      styles: pick('style', STYLE_SUGGESTIONS), moods: pick('mood', MOOD_SUGGESTIONS), lightings: pick('lighting', LIGHTING_SUGGESTIONS),
      occasions: presets.filter((p) => p.category === 'occasion').map((p) => ({ key: p.key, label: p.label, patch: p.briefPatch })),
      aspectRatios: ASPECT_RATIOS,
      spots,
      brand: { palette: effectivePalette({}, kit), font: brandFont(kit) },
      tips: FIELD_TIPS,
    };
  }

  // ─── AI-30: sempurnakan brief + variasi ────────────────────

  /**
   * Ubah ide singkat ("banner reuni di Jogja") atau perintah perbaikan
   * ("buat lebih hangat") menjadi brief terstruktur. Admin selalu meninjau
   * hasil di form sebelum generate — tidak ada generate otomatis.
   */
  async enhanceBrief(userId: string, body: { idea: string; currentBrief?: AdBrief }) {
    const idea = (body.idea ?? '').trim();
    if (!idea) throw new BadRequestException('idea wajib diisi');
    if (idea.length > 500) throw new BadRequestException('ide maksimal 500 karakter');
    const result = await this.aiGateway.run('ads.prompt.enhance', {
      vars: { ide: idea, brief: body.currentBrief ? JSON.stringify(body.currentBrief) : '{}' },
    }, { userId, isAdmin: true, tier: null });
    if (result.kind !== 'text') throw new BadRequestException('AI tidak mengembalikan teks');
    const raw = result.text.replace(/```json|```/g, '').trim();
    let parsed: Record<string, unknown>;
    try { parsed = JSON.parse(raw); } catch { throw new BadRequestException('AI mengembalikan jawaban yang tidak bisa dibaca — coba ulangi'); }
    // Validasi longgar: hanya kunci brief yang dikenal yang diteruskan.
    const allowed = ['purpose', 'subject', 'action', 'setting', 'mood', 'style', 'lighting', 'textSpace'] as const;
    const brief: Record<string, unknown> = {};
    for (const k of allowed) {
      if (typeof parsed[k] === 'string' && (parsed[k] as string).trim()) brief[k] = (parsed[k] as string).substring(0, 300);
    }
    if (parsed.overlay && typeof parsed.overlay === 'object') {
      const ov = parsed.overlay as Record<string, unknown>;
      brief.overlay = {
        headline: typeof ov.headline === 'string' ? ov.headline.substring(0, 80) : undefined,
        subline: typeof ov.subline === 'string' ? ov.subline.substring(0, 120) : undefined,
        cta: typeof ov.cta === 'string' ? ov.cta.substring(0, 30) : undefined,
      };
    }
    return { brief, modelUsed: result.modelUsed, costUsd: result.costUsd };
  }

  /** Variasi sekali klik: beberapa gambar dari brief yang sama dengan kenob gaya berbeda. */
  async generateVariations(userId: string, params: Parameters<AdvertisingAdminService['generateAiImage']>[1] & { count?: number }) {
    const count = Math.min(Math.max(params.count ?? 3, 2), 3);
    if (!params.brief) throw new BadRequestException('variasi memerlukan brief');
    // Kenob variasi deterministik: ubah suasana cahaya & sedikit gaya agar
    // benar-benar terlihat berbeda, bukan sekadar reroll seed.
    const knobs = [
      { lighting: 'cahaya alami siang', extra: '' },
      { lighting: 'golden hour sore', extra: '' },
      { lighting: 'cahaya studio lembut', extra: '' },
    ].slice(0, count);
    const results: { imageUrl: string; baseImageUrl: string; prompt: string; knob: string }[] = [];
    const failures: string[] = [];
    for (const knob of knobs) {
      try {
        const varied: AdBrief = { ...params.brief, lighting: params.brief.lighting || knob.lighting };
        if (!params.brief.lighting) varied.lighting = knob.lighting;
        const r = await this.generateAiImage(userId, { ...params, brief: varied });
        results.push({ imageUrl: r.imageUrl, baseImageUrl: r.baseImageUrl, prompt: r.prompt, knob: varied.lighting ?? '' });
      } catch (e: any) {
        failures.push(e?.message ?? 'gagal');
      }
    }
    if (!results.length) throw new BadRequestException(`Semua variasi gagal: ${failures[0] ?? ''}`);
    return { variations: results, failures };
  }

  // ─── AI-28: CRUD preset Prompt Builder ─────────────────────

  async listPresets() {
    return this.prisma.aiPromptPreset.findMany({ orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { label: 'asc' }] });
  }

  async upsertPreset(body: { id?: string; key?: string; category: string; label: string; fragment?: string; briefPatch?: Record<string, unknown>; exampleUrl?: string | null; sortOrder?: number; isActive?: boolean }) {
    if (!body.label?.trim()) throw new BadRequestException('label wajib diisi');
    if (!['style', 'mood', 'lighting', 'composition', 'occasion', 'recipe'].includes(body.category)) throw new BadRequestException('category tidak dikenal');
    const key = (body.key ?? `${body.category}.${body.label}`).trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').substring(0, 80);
    if (!key || key === `${body.category}`) throw new BadRequestException('key tidak valid');
    if (body.id) {
      const existing = await this.prisma.aiPromptPreset.findUnique({ where: { id: body.id } });
      if (!existing) throw new NotFoundException('Preset tidak ditemukan');
      return this.prisma.aiPromptPreset.update({
        where: { id: body.id },
        data: {
          label: body.label.trim(),
          fragment: body.fragment ?? undefined,
          briefPatch: body.briefPatch === undefined ? undefined : (body.briefPatch as never),
          exampleUrl: body.exampleUrl ?? undefined,
          sortOrder: body.sortOrder ?? undefined,
          isActive: body.isActive ?? undefined,
        },
      });
    }
    return this.prisma.aiPromptPreset.upsert({
      where: { key },
      update: { label: body.label.trim(), fragment: body.fragment ?? '', briefPatch: (body.briefPatch ?? undefined) as never, exampleUrl: body.exampleUrl ?? undefined, sortOrder: body.sortOrder ?? 0 },
      create: { key, category: body.category, label: body.label.trim(), fragment: body.fragment ?? '', briefPatch: (body.briefPatch ?? undefined) as never, exampleUrl: body.exampleUrl ?? null, sortOrder: body.sortOrder ?? 0 },
    });
  }

  // ─── AI-32: resep tersimpan + feedback galeri ─────────────

  /** Simpan brief + gambar hasil sebagai resep (preset kategori 'recipe'). */
  async saveRecipe(userId: string, body: { name: string; brief: AdBrief; imageUrl: string; model?: string }) {
    if (!body.name?.trim()) throw new BadRequestException('nama resep wajib diisi');
    if (!body.brief?.subject?.trim()) throw new BadRequestException('brief tidak lengkap');
    return this.upsertPreset({
      category: 'recipe',
      label: body.name.trim().substring(0, 80),
      briefPatch: { ...(body.brief as object), savedModel: body.model } as never,
      exampleUrl: body.imageUrl,
    });
  }

  /** Resep ikut tampil di opsi builder (di bawah templat kesempatan). */
  async listRecipes() {
    return this.prisma.aiPromptPreset.findMany({
      where: { category: 'recipe', isActive: true },
      orderBy: [{ sortOrder: 'desc' }, { updatedAt: 'desc' }],
      take: 50,
    });
  }

  /** Feedback 👍/👎 pada sebuah generasi — memengaruhi urutan resep. */
  async setGenerationFeedback(generationId: string, feedback: number) {
    if (![1, -1, 0].includes(feedback)) throw new BadRequestException('feedback harus 1 | -1 | 0');
    const gen = await this.prisma.aiGeneration.findUnique({ where: { id: generationId } });
    if (!gen) throw new NotFoundException('Generasi tidak ditemukan');
    return this.prisma.aiGeneration.update({ where: { id: generationId }, data: { feedback: feedback || null } });
  }

  /** Galeri hasil generate iklan + feedback, untuk memilih yang jadi resep. */
  async gallery() {
    const assets = await this.prisma.aiAsset.findMany({
      where: { taskKey: 'ads.banner.image', kind: 'image' },
      orderBy: { createdAt: 'desc' },
      take: 60,
      include: { createdBy: { select: { name: true } } },
    });
    // feedback generasi terdekat per prompt (AiAsset tidak menaut generationId)
    return assets;
  }

  async deletePreset(id: string) {
    const existing = await this.prisma.aiPromptPreset.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Preset tidak ditemukan');
    await this.prisma.aiPromptPreset.delete({ where: { id } });
    return { ok: true };
  }

  /** Pratinjau: prompt final + hasil pemeriksa. Yang dipratinjau = yang dikirim. */
  async compileBrief(brief: AdBrief, spotId?: string) {
    if (!brief || typeof brief !== 'object') throw new BadRequestException('brief wajib diisi');
    const kit = await this.brandKit();
    const ratio = await this.spotRatio(spotId);
    const effective: AdBrief = { ...brief, aspectRatio: brief.aspectRatio || ratio || undefined };
    const compiled = compileAdPrompt(effective, kit);
    return { prompt: compiled.prompt, segments: compiled.segments, palette: compiled.palette, issues: lintAdBrief(effective, kit, ratio) };
  }

  async generateAiImage(userId: string, params: {
    prompt?: string;
    includeText?: boolean;
    textContent?: string;
    fontFamily?: string;
    colorScheme?: string;
    aspectRatio?: string;
    style?: string;
    model?: string;
    attachments?: string[];
    brief?: AdBrief;
    spotId?: string;
    /** Mode Lanjutan: admin menyunting prompt hasil susunan. Pemeriksa tetap dijalankan atas brief. */
    promptOverride?: string;
  }): Promise<{ imageUrl: string; baseImageUrl: string; prompt: string; issues?: unknown[]; generationId?: string }> {
    const { brief, model, attachments } = params;
    let fullPrompt: string;
    let aspectRatio = params.aspectRatio;
    let issues: ReturnType<typeof lintAdBrief> | undefined;
    let kit: BrandKitLite | null = null;

    if (brief) {
      // ── Prompt Builder: susun dari brief, blokir pelanggaran aturan ──
      kit = await this.brandKit();
      const ratio = await this.spotRatio(params.spotId);
      aspectRatio = brief.aspectRatio || ratio || aspectRatio || '1:1';
      const effective: AdBrief = { ...brief, aspectRatio };
      issues = lintAdBrief(effective, kit, ratio);
      if (hasBlocker(issues)) {
        throw new BadRequestException(issues.filter((i) => i.level === 'block').map((i) => i.message).join(' '));
      }
      const override = (params.promptOverride ?? '').trim();
      fullPrompt = override ? override.substring(0, 2000) : compileAdPrompt(effective, kit).prompt;
    } else {
      // ── Jalur lama (kompatibel) ──
      const { prompt, includeText, textContent, fontFamily, colorScheme, style } = params;
      if (!prompt?.trim()) throw new BadRequestException('prompt wajib diisi');
      const parts: string[] = [prompt];
      if (style) parts.push(`Style: ${style}`);
      if (includeText && textContent) parts.push(`Include text: "${textContent}"`);
      if (fontFamily) parts.push(`Font: ${fontFamily}`);
      if (colorScheme) parts.push(`Color scheme: ${colorScheme}`);
      if (aspectRatio) parts.push(`Aspect ratio: ${aspectRatio}`);
      if (!includeText) parts.push('No text, image only');
      fullPrompt = parts.join('. ');
    }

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

    // ── AI-31: teks ditempel terpisah (keputusan AI-00) ──
    let imageUrl = result.url;
    if (brief && (brief.textMode ?? 'overlay') === 'overlay') {
      const composed = await this.aiOverlay.compose(result.url, {
        textSpace: brief.textSpace ?? 'right',
        text: brief.overlay ?? {},
        palette: effectivePalette(brief, kit),
        font: brandFont(kit),
      }, userId);
      imageUrl = composed.url;
    }
    return { imageUrl, baseImageUrl: result.url, prompt: fullPrompt, issues, generationId: result.generationId };
  }

  /** Sunting ulang teks di atas gambar dasar yang sama — tanpa generate ulang, tanpa biaya AI. */
  async reOverlay(userId: string, body: { baseImageUrl: string; textSpace?: TextSpace; overlay?: AdOverlayText; palette?: string[] }) {
    if (!body.baseImageUrl) throw new BadRequestException('baseImageUrl wajib diisi');
    const kit = await this.brandKit();
    const issues = lintAdBrief({ subject: 'tempel ulang teks pada gambar', textMode: 'overlay', overlay: body.overlay, textSpace: body.textSpace }, kit)
      .filter((i) => i.level === 'block');
    if (issues.length) throw new BadRequestException(issues.map((i) => i.message).join(' '));
    const r = await this.aiOverlay.compose(body.baseImageUrl, {
      textSpace: body.textSpace ?? 'right',
      text: body.overlay ?? {},
      palette: effectivePalette({ palette: body.palette }, kit),
      font: brandFont(kit),
    }, userId);
    return { imageUrl: r.url, baseImageUrl: body.baseImageUrl };
  }
}
