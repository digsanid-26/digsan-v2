import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';

/**
 * IB-10 — dewan peninjau template ibadah.
 *
 * Pemisahan otoritas yang disengaja dan didokumentasikan jujur:
 *  - ADMIN platform mengangkat/memberhentikan peninjau, tetapi TIDAK dapat
 *    menyetujui template. Kekuasaan operasional tidak sama dengan otoritas
 *    keagamaan — template ibadah bukan konten biasa.
 *  - PENINJAU (board member agama itu) menyetujui. Persetujuan mengunci versi:
 *    template yang sudah disetujui tidak dapat diubah lagi — perubahan materi
 *    menempuh versi baru yang kembali berstatus draf. Pengguna tidak pernah
 *    diam-diam menerima ajaran yang berubah di bawah versi yang sama.
 *  - Bobot bawaan adalah wilayah keputusan peninjau, bukan pengembang
 *    (seed IB-04 memulai seragam 1 persis karena alasan ini).
 */
@Injectable()
export class IbadahBoardService {
  constructor(private readonly prisma: PrismaService) {}

  private async requireBoard(userId: string, religionKey: string) {
    const m = await this.prisma.worshipBoardMember.findFirst({
      where: { userId, religionKey, revokedAt: null },
    });
    if (!m) throw new ForbiddenException('Hanya peninjau agama ini yang berwenang');
    return m;
  }

  // ─── Admin: mengangkat & memberhentikan peninjau ───

  async listMembers() {
    const rows = await this.prisma.worshipBoardMember.findMany({
      where: { revokedAt: null },
      include: { user: { select: { id: true, name: true, email: true } }, religion: { select: { key: true, name: true } } },
      orderBy: [{ religionKey: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      religionKey: r.religionKey,
      religionName: r.religion.name,
      userId: r.userId,
      userName: r.user.name,
      userEmail: r.user.email,
      title: r.title,
      since: r.createdAt,
    }));
  }

  async appoint(adminId: string, input: { religionKey?: string; userId?: string; title?: string }) {
    const religionKey = (input?.religionKey ?? '').trim();
    const userId = (input?.userId ?? '').trim();
    const title = (input?.title ?? '').trim();
    if (!religionKey || !userId || !title) throw new BadRequestException('religionKey, userId, dan title wajib');
    const rel = await this.prisma.religion.findUnique({ where: { key: religionKey } });
    if (!rel) throw new BadRequestException('Agama tidak dikenal');
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('Pengguna tidak ditemukan — peninjau harus memiliki akun');

    // Pengangkatan ulang setelah dicabut: buka kembali baris yang sama.
    const existing = await this.prisma.worshipBoardMember.findUnique({
      where: { religionKey_userId: { religionKey, userId } },
    });
    if (existing) {
      if (!existing.revokedAt) throw new BadRequestException('Sudah menjadi peninjau agama ini');
      await this.prisma.worshipBoardMember.update({
        where: { id: existing.id },
        data: { revokedAt: null, title, appointedById: adminId },
      });
      return { id: existing.id, reinstated: true };
    }
    const row = await this.prisma.worshipBoardMember.create({
      data: { religionKey, userId, title, appointedById: adminId },
    });
    return { id: row.id, reinstated: false };
  }

  async revoke(id: string) {
    const row = await this.prisma.worshipBoardMember.findUnique({ where: { id } });
    if (!row || row.revokedAt) throw new NotFoundException('Peninjau tidak ditemukan');
    await this.prisma.worshipBoardMember.update({ where: { id }, data: { revokedAt: new Date() } });
    return { revoked: true };
  }

  // ─── Peninjau: meja kerja ───

  /** Agama yang saya tinjau — dipakai UI untuk menampilkan/menyembunyikan meja peninjau. */
  async myBoards(userId: string) {
    const rows = await this.prisma.worshipBoardMember.findMany({
      where: { userId, revokedAt: null },
      include: { religion: { select: { key: true, name: true } } },
    });
    return rows.map((r) => ({ religionKey: r.religionKey, religionName: r.religion.name, title: r.title }));
  }

  /** Semua template satu agama dengan statusnya — draf menunggu di atas. */
  async templatesForReview(userId: string, religionKey: string) {
    await this.requireBoard(userId, religionKey);
    const rows = await this.prisma.worshipTemplate.findMany({
      where: { religionKey },
      orderBy: [{ approvedByBoardAt: 'asc' }, { key: 'asc' }, { version: 'desc' }],
    });
    return rows.map((t) => ({
      id: t.id,
      key: t.key,
      name: t.name,
      kind: t.kind,
      defaultWeight: t.defaultWeight,
      unit: t.unit,
      version: t.version,
      approved: !!t.approvedByBoardAt,
      approvedAt: t.approvedByBoardAt,
      locked: !!t.approvedByBoardAt,
    }));
  }

  private validateContent(input: { name?: string; kind?: string; defaultWeight?: number }) {
    if (input.name !== undefined) {
      const n = input.name.trim();
      if (n.length < 3 || n.length > 120) throw new BadRequestException('Nama butir 3–120 karakter');
    }
    if (input.kind !== undefined && !['PLUS', 'MINUS', 'REPENT'].includes(input.kind)) {
      throw new BadRequestException('kind: PLUS, MINUS, atau REPENT');
    }
    if (input.defaultWeight !== undefined) {
      if (typeof input.defaultWeight !== 'number' || !(input.defaultWeight > 0) || input.defaultWeight > 100) {
        throw new BadRequestException('Bobot harus angka 0–100');
      }
    }
  }

  /** Butir baru sebagai draf v1. */
  async createTemplate(userId: string, input: { religionKey?: string; key?: string; name?: string; kind?: string; defaultWeight?: number; unit?: string }) {
    const religionKey = (input?.religionKey ?? '').trim();
    const key = (input?.key ?? '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!religionKey || !key || !input?.name || !input?.kind) throw new BadRequestException('religionKey, key, name, kind wajib');
    await this.requireBoard(userId, religionKey);
    this.validateContent(input);
    const dup = await this.prisma.worshipTemplate.findFirst({ where: { religionKey, key, version: 1 } });
    if (dup) throw new BadRequestException(`Kunci "${key}" sudah dipakai — gunakan revise untuk versi baru`);
    const row = await this.prisma.worshipTemplate.create({
      data: {
        religionKey, key, name: input.name.trim(), kind: input.kind,
        defaultWeight: input.defaultWeight ?? 1, unit: input.unit?.trim() || null,
      },
    });
    return { id: row.id, version: row.version };
  }

  /** Mengubah draf — template terkunci (sudah disetujui) menolak dengan alasan jujur. */
  async editDraft(userId: string, templateId: string, input: { name?: string; kind?: string; defaultWeight?: number; unit?: string }) {
    const t = await this.prisma.worshipTemplate.findUnique({ where: { id: templateId } });
    if (!t) throw new NotFoundException('Template tidak ditemukan');
    await this.requireBoard(userId, t.religionKey);
    if (t.approvedByBoardAt) {
      throw new BadRequestException('Versi ini sudah disetujui dan terkunci — susun versi baru bila materi perlu berubah');
    }
    this.validateContent(input);
    const data: Record<string, unknown> = {};
    if (input.name !== undefined) data.name = input.name.trim();
    if (input.kind !== undefined) data.kind = input.kind;
    if (input.defaultWeight !== undefined) data.defaultWeight = input.defaultWeight;
    if (input.unit !== undefined) data.unit = input.unit?.trim() || null;
    await this.prisma.worshipTemplate.update({ where: { id: templateId }, data });
    return { updated: true };
  }

  /** Versi baru dari template yang sudah ada — versi lama tidak pernah diubah. */
  async revise(userId: string, templateId: string) {
    const t = await this.prisma.worshipTemplate.findUnique({ where: { id: templateId } });
    if (!t) throw new NotFoundException('Template tidak ditemukan');
    await this.requireBoard(userId, t.religionKey);
    if (!t.approvedByBoardAt) throw new BadRequestException('Template ini masih draf — ubah langsung, tidak perlu versi baru');
    const maxV = await this.prisma.worshipTemplate.aggregate({
      where: { religionKey: t.religionKey, key: t.key },
      _max: { version: true },
    });
    const nextVersion = (maxV._max.version ?? 1) + 1;
    const dup = await this.prisma.worshipTemplate.findFirst({
      where: { religionKey: t.religionKey, key: t.key, version: nextVersion },
    });
    if (dup) throw new BadRequestException(`Versi ${nextVersion} sudah ada sebagai draf — ubah draf itu`);
    const row = await this.prisma.worshipTemplate.create({
      data: {
        religionKey: t.religionKey, key: t.key, name: t.name, kind: t.kind,
        defaultWeight: t.defaultWeight, unit: t.unit, version: nextVersion,
      },
    });
    return { id: row.id, version: row.version };
  }

  /**
   * Persetujuan — satu-satunya jalan mengunci versi. Hanya peninjau agama itu;
   * admin platform sengaja tidak bisa (pemisahan otoritas, lihat catatan kelas).
   */
  async approve(userId: string, templateId: string) {
    const t = await this.prisma.worshipTemplate.findUnique({ where: { id: templateId } });
    if (!t) throw new NotFoundException('Template tidak ditemukan');
    await this.requireBoard(userId, t.religionKey);
    if (t.approvedByBoardAt) throw new BadRequestException('Sudah disetujui — versi ini terkunci');
    await this.prisma.worshipTemplate.update({
      where: { id: templateId },
      data: { approvedByBoardAt: new Date(), approvedById: userId },
    });
    return { approved: true, version: t.version };
  }
}
