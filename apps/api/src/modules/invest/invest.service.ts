import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { castVariables, poolShareForContribution, fundsAllocation, projectYears, bagiHasilForShare, type RawVariable } from './invest-calc.util';

const ADMIN = ['admin', 'super_admin'];
const VARIABLE_KINDS = ['money', 'percent', 'number', 'text', 'date'];
const SECTION_TYPES = ['hero', 'narrative', 'keyvalue', 'stats', 'projection', 'useOfFunds', 'calculator', 'risk', 'swot', 'faq', 'contact'];

/**
 * INV-03/04 — investment pages. Access rules of the design doc:
 * admins see everything; anyone else gets 404 (never 403) for pages they
 * are not allowlisted on — the page's existence is not acknowledged.
 */
@Injectable()
export class InvestService {
  constructor(private readonly prisma: PrismaService) {}

  private isAdmin(roles: string[]) {
    return roles.some((r) => ADMIN.includes(r));
  }

  // ─── Investor side ───────────────────────────────────────

  /** Pages this user may open — slug + title only, nothing else leaks. */
  async myPages(userId: string, roles: string[]) {
    if (this.isAdmin(roles)) {
      const all = await this.prisma.investPage.findMany({ where: { status: { not: 'ARCHIVED' } }, select: { slug: true, title: true } });
      return all;
    }
    const rows = await this.prisma.investAccess.findMany({
      where: { userId, page: { status: 'PUBLISHED' } },
      select: { page: { select: { slug: true, title: true } } },
    });
    return rows.map((r) => r.page);
  }

  /** Full page for an investor. 404 unless allowlisted (or admin). */
  async pageForInvestor(slug: string, userId: string, roles: string[]) {
    const page = await this.prisma.investPage.findUnique({
      where: { slug },
      include: {
        sections: { orderBy: { sortOrder: 'asc' } },
        variables: true,
      },
    });
    if (!page || page.status !== 'PUBLISHED') throw new NotFoundException('Halaman tidak ditemukan');
    if (!this.isAdmin(roles)) {
      const access = await this.prisma.investAccess.findUnique({ where: { pageId_userId: { pageId: page.id, userId } } });
      if (!access) throw new NotFoundException('Halaman tidak ditemukan');
    }
    return this.renderPage(page);
  }

  /** Sections + variables + server-computed statistics in one render payload. */
  private renderPage(page: { sections: { type: string; sortOrder: number; hidden: boolean; config: unknown }[]; variables: RawVariable[]; title: string; slug: string }) {
    const vars = castVariables(page.variables);
    // KP-15 — syirkah: tidak ada valuasi/equity. Kebutuhan modal adalah besarnya
    // pool penyertaan; nisbah menentukan bagian laba untuk penyerta kolektif.
    const amount = typeof vars.get('kebutuhanModal') === 'number' ? (vars.get('kebutuhanModal') as number) : null;
    const nisbah = typeof vars.get('nisbahPenyerta') === 'number' ? (vars.get('nisbahPenyerta') as number) : null;
    const projection = projectYears(vars);
    return {
      slug: page.slug,
      title: page.title,
      sections: page.sections.filter((s) => !s.hidden),
      variables: Object.fromEntries(vars),
      variableKinds: Object.fromEntries(page.variables.map((v) => [v.key, v.kind])),
      stats: {
        kebutuhanModal: amount,
        nisbahPenyerta: nisbah,
        // proyeksi bagi hasil penyerta kolektif bila pool terpenuhi 100%
        bagiHasilPoolTotal: bagiHasilForShare(1, projection).total,
        funds: fundsAllocation(vars, amount),
        projection,
      },
    };
  }

  // ─── Admin side ──────────────────────────────────────────

  listPages() {
    return this.prisma.investPage.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { access: true, sections: true } } },
    });
  }

  async getPage(id: string) {
    const page = await this.prisma.investPage.findUnique({
      where: { id },
      include: {
        sections: { orderBy: { sortOrder: 'asc' } },
        variables: true,
        access: { include: { user: { select: { id: true, name: true, email: true } } } },
      },
    });
    if (!page) throw new NotFoundException('Halaman tidak ditemukan');
    return page;
  }

  async createPage(adminId: string, data: { slug: string; title: string; copyFrom?: string }) {
    if (!data.slug?.trim() || !/^[a-z0-9-]+$/.test(data.slug.trim())) throw new BadRequestException('Slug hanya huruf kecil, angka, dan strip');
    if (!data.title?.trim()) throw new BadRequestException('Judul wajib diisi');
    const clash = await this.prisma.investPage.findUnique({ where: { slug: data.slug.trim() } });
    if (clash) throw new BadRequestException('Slug sudah dipakai');

    let sections: { type: string; sortOrder: number; hidden: boolean; config: unknown }[] = [];
    let variables: { key: string; kind: string; value: string }[] = [];
    if (data.copyFrom) {
      const src = await this.prisma.investPage.findUnique({ where: { id: data.copyFrom }, include: { sections: true, variables: true } });
      if (!src) throw new NotFoundException('Halaman sumber tidak ditemukan');
      sections = src.sections.map((s) => ({ type: s.type, sortOrder: s.sortOrder, hidden: s.hidden, config: s.config as object }));
      variables = src.variables.map((v) => ({ key: v.key, kind: v.kind, value: v.value }));
    }

    return this.prisma.investPage.create({
      data: {
        slug: data.slug.trim(), title: data.title.trim(), createdById: adminId,
        sections: { create: sections as never[] },
        variables: { create: variables },
      },
    });
  }

  async updatePage(id: string, data: { title?: string; status?: string }) {
    if (!(await this.prisma.investPage.findUnique({ where: { id } }))) throw new NotFoundException('Halaman tidak ditemukan');
    if (data.status && !['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(data.status)) throw new BadRequestException('Status tidak dikenal');
    return this.prisma.investPage.update({ where: { id }, data });
  }

  async deletePage(id: string) {
    if (!(await this.prisma.investPage.findUnique({ where: { id } }))) throw new NotFoundException('Halaman tidak ditemukan');
    await this.prisma.investPage.delete({ where: { id } });
    return { removed: true };
  }

  /** Replace the whole section list (the editor saves its full arrangement). */
  async putSections(pageId: string, sections: { type: string; sortOrder: number; hidden?: boolean; config: object }[]) {
    if (!(await this.prisma.investPage.findUnique({ where: { id: pageId } }))) throw new NotFoundException('Halaman tidak ditemukan');
    for (const s of sections) {
      if (!SECTION_TYPES.includes(s.type)) throw new BadRequestException(`Jenis section tidak dikenal: ${s.type}`);
      if (typeof s.config !== 'object' || s.config == null) throw new BadRequestException('Config section wajib objek');
    }
    await this.prisma.$transaction([
      this.prisma.investSection.deleteMany({ where: { pageId } }),
      this.prisma.investSection.createMany({
        data: sections.map((s, i) => ({ pageId, type: s.type, sortOrder: s.sortOrder ?? i, hidden: !!s.hidden, config: s.config as object })),
      }),
    ]);
    return { saved: sections.length };
  }

  /** Replace the variable set, validating kinds. */
  async putVariables(pageId: string, variables: { key: string; kind: string; value: string }[]) {
    if (!(await this.prisma.investPage.findUnique({ where: { id: pageId } }))) throw new NotFoundException('Halaman tidak ditemukan');
    const seen = new Set<string>();
    for (const v of variables) {
      if (!/^[a-zA-Z][a-zA-Z0-9.]*$/.test(v.key)) throw new BadRequestException(`Kunci variabel tidak valid: ${v.key}`);
      if (!VARIABLE_KINDS.includes(v.kind)) throw new BadRequestException(`Jenis variabel tidak dikenal: ${v.kind}`);
      if (['money', 'percent', 'number'].includes(v.kind) && v.value.trim() && !Number.isFinite(Number(v.value))) {
        throw new BadRequestException(`Nilai ${v.key} harus angka`);
      }
      if (seen.has(v.key)) throw new BadRequestException(`Kunci variabel ganda: ${v.key}`);
      seen.add(v.key);
    }
    await this.prisma.$transaction([
      this.prisma.investVariable.deleteMany({ where: { pageId } }),
      this.prisma.investVariable.createMany({ data: variables.map((v) => ({ pageId, key: v.key, kind: v.kind, value: v.value })) }),
    ]);
    return { saved: variables.length };
  }

  // ─── Access management (INV-05) ──────────────────────────

  async listAccess(pageId: string) {
    return this.prisma.investAccess.findMany({
      where: { pageId },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
  }

  /**
   * Grant access: attach an existing account by email, or create a new one.
   * Returns the initial password ONCE for a created account — it is never
   * retrievable again.
   */
  async grantAccess(pageId: string, input: { email: string; name?: string; password?: string }) {
    const page = await this.prisma.investPage.findUnique({ where: { id: pageId } });
    if (!page) throw new NotFoundException('Halaman tidak ditemukan');
    const email = input.email?.trim().toLowerCase();
    if (!email || !email.includes('@')) throw new BadRequestException('Email tidak valid');

    let user = await this.prisma.user.findUnique({ where: { email } });
    let initialPassword: string | null = null;
    let created = false;
    if (!user) {
      if (!input.name?.trim()) throw new BadRequestException('Akun belum ada — nama wajib diisi untuk membuatnya');
      const bcrypt = await import('bcryptjs');
      initialPassword = input.password?.trim() || Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6).toUpperCase();
      const baseUsername = email.split('@')[0].replace(/[^a-z0-9_]/gi, '').toLowerCase() || 'investor';
      let username = baseUsername;
      for (let i = 1; await this.prisma.user.findUnique({ where: { username } }); i++) username = `${baseUsername}${i}`;
      user = await this.prisma.user.create({
        data: {
          email, username, name: input.name.trim(),
          passwordHash: bcrypt.hashSync(initialPassword, 10),
          status: 'ACTIVE', emailVerified: new Date(),
        },
      });
      created = true;
    }

    await this.prisma.investAccess.upsert({
      where: { pageId_userId: { pageId, userId: user.id } },
      create: { pageId, userId: user.id },
      update: {},
    });
    return { userId: user.id, email: user.email, name: user.name, created, ...(initialPassword ? { initialPassword } : {}) };
  }

  async revokeAccess(accessId: string) {
    const row = await this.prisma.investAccess.findUnique({ where: { id: accessId } });
    if (!row) throw new NotFoundException('Akses tidak ditemukan');
    await this.prisma.investAccess.delete({ where: { id: accessId } });
    return { removed: true };
  }

  /** Admin preview renders exactly what an investor sees. */
  async renderForAdmin(id: string) {
    const page = await this.prisma.investPage.findUnique({
      where: { id },
      include: { sections: { orderBy: { sortOrder: 'asc' } }, variables: true },
    });
    if (!page) throw new NotFoundException('Halaman tidak ditemukan');
    return this.renderPage(page);
  }
}
