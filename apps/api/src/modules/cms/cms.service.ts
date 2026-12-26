import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { resolveCounter, slugify, compareEvents, type CounterSource } from './cms.util';

@Injectable()
export class CmsService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Hero slides ─────────────────────────────────────────
  listSlides() {
    return this.prisma.cmsHeroSlide.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }
  createSlide(data: { imageUrl: string; title?: string; subtitle?: string; ctaLabel?: string; ctaUrl?: string; sortOrder?: number; isActive?: boolean; focusX?: number; focusY?: number }) {
    if (!data.imageUrl?.trim()) throw new BadRequestException('Slide wajib memiliki gambar');
    this.clampFocus(data);
    return this.prisma.cmsHeroSlide.create({ data });
  }
  async updateSlide(id: string, data: Partial<{ imageUrl: string; title: string; subtitle: string; ctaLabel: string; ctaUrl: string; sortOrder: number; isActive: boolean; focusX: number; focusY: number }>) {
    await this.mustSlide(id);
    this.clampFocus(data);
    return this.prisma.cmsHeroSlide.update({ where: { id }, data });
  }
  async deleteSlide(id: string) {
    await this.mustSlide(id);
    await this.prisma.cmsHeroSlide.delete({ where: { id } });
    return { removed: true };
  }
  private async mustSlide(id: string) {
    if (!(await this.prisma.cmsHeroSlide.findUnique({ where: { id } }))) throw new NotFoundException('Slide tidak ditemukan');
  }

  /** Titik fokus selalu persen 0-100 — nilai di luar itu tidak masuk akal secara visual. */
  private clampFocus(data: { focusX?: number; focusY?: number }) {
    const clamp = (v: number | undefined) =>
      v === undefined || v === null || !Number.isFinite(Number(v)) ? undefined
        : Math.min(100, Math.max(0, Math.round(Number(v))));
    if ('focusX' in data) {
      const c = clamp(data.focusX);
      if (c === undefined) delete data.focusX; else data.focusX = c;
    }
    if ('focusY' in data) {
      const c = clamp(data.focusY);
      if (c === undefined) delete data.focusY; else data.focusY = c;
    }
  }

  // ─── Counters ────────────────────────────────────────────
  listCounters() {
    return this.prisma.cmsCounter.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }
  createCounter(data: { label: string; mode: string; staticValue?: string; dynamicSource?: string; suffix?: string; sortOrder?: number; isActive?: boolean }) {
    this.validateCounter(data);
    return this.prisma.cmsCounter.create({ data });
  }
  async updateCounter(id: string, data: Partial<{ label: string; mode: string; staticValue: string; dynamicSource: string; suffix: string; sortOrder: number; isActive: boolean }>) {
    const existing = await this.prisma.cmsCounter.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Counter tidak ditemukan');
    this.validateCounter({ ...existing, ...data });
    return this.prisma.cmsCounter.update({ where: { id }, data });
  }
  async deleteCounter(id: string) {
    if (!(await this.prisma.cmsCounter.findUnique({ where: { id } }))) throw new NotFoundException('Counter tidak ditemukan');
    await this.prisma.cmsCounter.delete({ where: { id } });
    return { removed: true };
  }
  private validateCounter(c: { label?: string; mode?: string; staticValue?: string | null; dynamicSource?: string | null }) {
    if (c.label !== undefined && !c.label.trim()) throw new BadRequestException('Label wajib diisi');
    if (c.mode && !['STATIC', 'DYNAMIC'].includes(c.mode)) throw new BadRequestException('Mode harus STATIC atau DYNAMIC');
    if (c.mode === 'DYNAMIC' && !c.dynamicSource) throw new BadRequestException('Counter dinamis wajib memilih sumber');
  }

  // ─── Testimonials ────────────────────────────────────────
  listTestimonials() {
    return this.prisma.cmsTestimonial.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }
  createTestimonial(data: { name: string; role?: string; text: string; rating?: number; photoUrl?: string; sortOrder?: number; isActive?: boolean }) {
    this.validateTestimonial(data);
    return this.prisma.cmsTestimonial.create({ data });
  }
  async updateTestimonial(id: string, data: Partial<{ name: string; role: string; text: string; rating: number; photoUrl: string; sortOrder: number; isActive: boolean }>) {
    const existing = await this.prisma.cmsTestimonial.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Testimoni tidak ditemukan');
    this.validateTestimonial({ ...existing, ...data });
    return this.prisma.cmsTestimonial.update({ where: { id }, data });
  }
  async deleteTestimonial(id: string) {
    if (!(await this.prisma.cmsTestimonial.findUnique({ where: { id } }))) throw new NotFoundException('Testimoni tidak ditemukan');
    await this.prisma.cmsTestimonial.delete({ where: { id } });
    return { removed: true };
  }
  private validateTestimonial(t: { name?: string; text?: string; rating?: number }) {
    if (t.name !== undefined && !t.name.trim()) throw new BadRequestException('Nama wajib diisi');
    if (t.text !== undefined && !t.text.trim()) throw new BadRequestException('Isi testimoni wajib diisi');
    if (t.rating !== undefined && (t.rating < 1 || t.rating > 5)) throw new BadRequestException('Rating harus 1 sampai 5');
  }

  // ─── Articles ────────────────────────────────────────────
  listArticles(filter: { type?: string; status?: string }) {
    return this.prisma.cmsArticle.findMany({
      where: { ...(filter.type ? { type: filter.type } : {}), ...(filter.status ? { status: filter.status } : {}) },
      orderBy: { createdAt: 'desc' },
      include: { author: { select: { name: true } } },
    });
  }

  async createArticle(authorId: string, data: {
    type: string; title: string; slug?: string; excerpt?: string; body: string; coverUrl?: string;
    eventStartAt?: string; eventEndAt?: string; eventLocation?: string; eventUrl?: string;
  }) {
    if (!['NEWS', 'INFO', 'ANNOUNCEMENT', 'EVENT'].includes(data.type)) throw new BadRequestException('Jenis artikel tidak dikenal');
    if (!data.title?.trim()) throw new BadRequestException('Judul wajib diisi');
    if (!data.body?.trim()) throw new BadRequestException('Isi wajib diisi');
    if (data.type === 'EVENT' && !data.eventStartAt) throw new BadRequestException('Kegiatan wajib memiliki tanggal mulai');
    const slug = await this.uniqueSlug(data.slug?.trim() || slugify(data.title));
    return this.prisma.cmsArticle.create({
      data: {
        type: data.type, title: data.title.trim(), slug,
        excerpt: data.excerpt?.trim() || null, body: data.body, coverUrl: data.coverUrl || null,
        eventStartAt: data.eventStartAt ? new Date(data.eventStartAt) : null,
        eventEndAt: data.eventEndAt ? new Date(data.eventEndAt) : null,
        eventLocation: data.eventLocation?.trim() || null, eventUrl: data.eventUrl?.trim() || null,
        authorId,
      },
    });
  }

  async updateArticle(id: string, data: Partial<{
    type: string; title: string; slug: string; excerpt: string; body: string; coverUrl: string;
    eventStartAt: string; eventEndAt: string; eventLocation: string; eventUrl: string;
  }>) {
    const existing = await this.prisma.cmsArticle.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Artikel tidak ditemukan');
    if (data.slug && data.slug !== existing.slug) {
      if (existing.status === 'PUBLISHED') throw new BadRequestException('Slug terkunci setelah artikel terbit');
      data.slug = await this.uniqueSlug(data.slug, id);
    }
    const type = data.type ?? existing.type;
    if (type === 'EVENT' && !data.eventStartAt && !existing.eventStartAt) throw new BadRequestException('Kegiatan wajib memiliki tanggal mulai');
    return this.prisma.cmsArticle.update({
      where: { id },
      data: {
        ...(data.type ? { type: data.type } : {}),
        ...(data.title ? { title: data.title.trim() } : {}),
        ...(data.slug ? { slug: data.slug } : {}),
        ...(data.excerpt !== undefined ? { excerpt: data.excerpt?.trim() || null } : {}),
        ...(data.body ? { body: data.body } : {}),
        ...(data.coverUrl !== undefined ? { coverUrl: data.coverUrl || null } : {}),
        ...(data.eventStartAt !== undefined ? { eventStartAt: data.eventStartAt ? new Date(data.eventStartAt) : null } : {}),
        ...(data.eventEndAt !== undefined ? { eventEndAt: data.eventEndAt ? new Date(data.eventEndAt) : null } : {}),
        ...(data.eventLocation !== undefined ? { eventLocation: data.eventLocation?.trim() || null } : {}),
        ...(data.eventUrl !== undefined ? { eventUrl: data.eventUrl?.trim() || null } : {}),
      },
    });
  }

  async setArticleStatus(id: string, action: 'publish' | 'unpublish' | 'archive') {
    const existing = await this.prisma.cmsArticle.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Artikel tidak ditemukan');
    if (action === 'publish') {
      return this.prisma.cmsArticle.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt: existing.publishedAt ?? new Date() } });
    }
    if (action === 'unpublish') {
      return this.prisma.cmsArticle.update({ where: { id }, data: { status: 'DRAFT' } });
    }
    return this.prisma.cmsArticle.update({ where: { id }, data: { status: 'ARCHIVED' } });
  }

  async deleteArticle(id: string) {
    if (!(await this.prisma.cmsArticle.findUnique({ where: { id } }))) throw new NotFoundException('Artikel tidak ditemukan');
    await this.prisma.cmsArticle.delete({ where: { id } });
    return { removed: true };
  }

  private async uniqueSlug(base: string, exceptId?: string): Promise<string> {
    const root = base || 'artikel';
    for (let i = 0; i < 50; i++) {
      const candidate = i === 0 ? root : `${root}-${i + 1}`;
      const clash = await this.prisma.cmsArticle.findUnique({ where: { slug: candidate } });
      if (!clash || clash.id === exceptId) return candidate;
    }
    throw new BadRequestException('Tidak menemukan slug unik');
  }

  // ─── Public bundles ──────────────────────────────────────

  /** Live counts for dynamic counters — light COUNT(*) queries only. */
  private async dynamicCounts(): Promise<Record<string, number>> {
    const [users, persons, units, unions, trees, workers] = await Promise.all([
      this.prisma.user.count({ where: { status: 'ACTIVE' } }),
      this.prisma.person.count({ where: { mergedIntoId: null } }),
      this.prisma.familyUnit.count(),
      this.prisma.union.count(),
      this.prisma.familyTree.count(),
      this.prisma.jobWorkerProfile.count(),
    ]);
    return { REGISTERED_USERS: users, PERSONS: persons, FAMILY_UNITS: units, UNIONS: unions, TREES: trees, WORKERS: workers };
  }

  /** One cached bundle everything public reads from (CMS-06). */
  async homeBundle() {
    const [slides, counters, testimonials, articles, counts] = await Promise.all([
      this.prisma.cmsHeroSlide.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.cmsCounter.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.cmsTestimonial.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.cmsArticle.findMany({
        where: { status: 'PUBLISHED' },
        orderBy: { publishedAt: 'desc' },
        select: { id: true, type: true, title: true, slug: true, excerpt: true, coverUrl: true, publishedAt: true, eventStartAt: true, eventEndAt: true, eventLocation: true, status: true },
      }),
      this.dynamicCounts(),
    ]);
    const now = new Date();
    const events = articles.filter((a) => a.type === 'EVENT').sort((a, b) => compareEvents(a, b, now)).slice(0, 6);
    const news = articles.filter((a) => a.type !== 'EVENT').slice(0, 6);
    return {
      slides,
      counters: counters.map((c) => resolveCounter(c, counts)).filter((c): c is NonNullable<typeof c> => !!c),
      testimonials,
      news,
      events,
    };
  }

  async publicArticles(type: string | undefined, page: number) {
    const take = 12;
    const where = { status: 'PUBLISHED', ...(type ? { type, NOT: { type: 'EVENT' } } : { NOT: { type: 'EVENT' } }) };
    const [items, total] = await Promise.all([
      this.prisma.cmsArticle.findMany({
        where, orderBy: { publishedAt: 'desc' }, skip: (page - 1) * take, take,
        select: { id: true, type: true, title: true, slug: true, excerpt: true, coverUrl: true, publishedAt: true },
      }),
      this.prisma.cmsArticle.count({ where }),
    ]);
    return { items, total, page, pages: Math.ceil(total / take) };
  }

  async publicEvents(when: 'upcoming' | 'past' | undefined, page: number) {
    const take = 12;
    const all = await this.prisma.cmsArticle.findMany({
      where: { status: 'PUBLISHED', type: 'EVENT' },
      select: { id: true, type: true, title: true, slug: true, excerpt: true, coverUrl: true, publishedAt: true, eventStartAt: true, eventEndAt: true, eventLocation: true, eventUrl: true, status: true },
    });
    const now = new Date();
    const sorted = all.sort((a, b) => compareEvents(a, b, now));
    const filtered = when === 'upcoming'
      ? sorted.filter((e) => (e.eventEndAt ?? e.eventStartAt)!.getTime() >= now.getTime())
      : when === 'past'
        ? sorted.filter((e) => (e.eventEndAt ?? e.eventStartAt)!.getTime() < now.getTime())
        : sorted;
    return { items: filtered.slice((page - 1) * take, page * take), total: filtered.length, page, pages: Math.ceil(filtered.length / take) };
  }

  async publicArticle(slug: string) {
    const a = await this.prisma.cmsArticle.findUnique({
      where: { slug },
      include: { author: { select: { name: true } } },
    });
    if (!a || a.status !== 'PUBLISHED') throw new NotFoundException('Artikel tidak ditemukan');
    return a;
  }
}
