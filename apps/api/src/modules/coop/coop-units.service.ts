import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger,
} from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import {
  canAddNisbah, canTransitionAkadStatus, validateAdendum, validateAkad, PENGURUS_ROLES,
} from './coop-rules.util';

/**
 * KP-08/09 — Register anak usaha & akad penyertaan (syirkah).
 *
 * Pagar yang dijaga di sini, bukan sekadar di dokumen:
 *  - Nisbah bagi hasil bukan kepemilikan saham — jumlah penyerta aktif
 *    satu unit tidak pernah melebihi 100% (dijaga transaksional).
 *  - Akad adalah peristiwa hukum: sekali dicatat tidak disunting dan tidak
 *    dihapus. Perubahan HANYA lewat adendum baru — memperbaiki tanpa
 *    menghapus sejarah. Tidak ada endpoint PATCH/DELETE untuk akad.
 *  - Nilai penyertaan adalah catatan kesepakatan antar pihak — aplikasi
 *    mencatat, tidak mengalirkan dana.
 */
@Injectable()
export class CoopUnitsService {
  private readonly logger = new Logger(CoopUnitsService.name);

  constructor(
    private prisma: PrismaService,
    private notification: NotificationService,
  ) {}

  private async event(actorId: string | null, kind: string, data: Record<string, unknown>) {
    await this.prisma.coopEvent.create({ data: { actorId, kind, data: data as never } })
      .catch((e) => this.logger.warn(`event ${kind} gagal dicatat: ${e.message}`));
  }

  private async memberOf(userId: string) {
    return this.prisma.coopMember.findUnique({ where: { userId } });
  }

  private async assertPengurus(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new ForbiddenException('Akun tidak ditemukan.');
    const userRoles = await this.prisma.userRole.findMany({ where: { userId }, include: { role: true } });
    if (userRoles.some((ur) => ['admin', 'super_admin'].includes(ur.role.name))) return; // interim
    const member = await this.memberOf(userId);
    if (!member || member.status !== 'ANGGOTA') {
      throw new ForbiddenException('Hanya pengurus koperasi yang dapat mengelola unit usaha.');
    }
    const roles = await this.prisma.coopRole.findMany({
      where: { memberId: member.id, periodEnd: null },
    });
    if (!roles.some((r) => PENGURUS_ROLES.includes(r.role as never))) {
      throw new ForbiddenException('Hanya pengurus koperasi yang dapat mengelola unit usaha.');
    }
  }

  // ─── KP-08: Register anak usaha ───

  async listUnits(userId: string) {
    const member = await this.memberOf(userId);
    const units = await this.prisma.coopUnit.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        managers: {
          where: { active: true },
          include: { member: { include: { user: { select: { name: true } } } } },
        },
        participations: {
          where: { status: 'AKTIF' },
          select: { nisbahPercent: true, amount: true, memberId: true },
        },
      },
      take: 100,
    });
    return units.map((u) => ({
      id: u.id,
      name: u.name,
      slug: u.slug,
      description: u.description,
      status: u.status,
      legalDocUrl: u.legalDocUrl,
      createdAt: u.createdAt,
      managers: u.managers.map((m) => ({
        id: m.id,
        memberId: m.memberId,
        name: m.member.user.name,
        memberNo: m.member.memberNo,
        roleNote: m.roleNote,
      })),
      nisbahTerpakai: u.participations.reduce((s, p) => s + Number(p.nisbahPercent), 0),
      jumlahPenyerta: new Set(u.participations.map((p) => p.memberId)).size,
      sayaPenyerta: member ? u.participations.some((p) => p.memberId === member.id) : false,
    }));
  }

  async unitDetail(userId: string, unitId: string) {
    const unit = await this.prisma.coopUnit.findUnique({
      where: { id: unitId },
      include: {
        managers: {
          include: { member: { include: { user: { select: { name: true } } } } },
          orderBy: { createdAt: 'asc' },
        },
        participations: {
          include: {
            member: { include: { user: { select: { name: true } } } },
            adendums: { orderBy: { createdAt: 'asc' } },
          },
          orderBy: { akadDate: 'asc' },
        },
      },
    });
    if (!unit) throw new NotFoundException('Unit usaha tidak ditemukan.');
    const member = await this.memberOf(userId);
    const nisbahAktif = unit.participations
      .filter((p) => p.status === 'AKTIF')
      .reduce((s, p) => s + Number(p.nisbahPercent), 0);
    return {
      id: unit.id,
      name: unit.name,
      slug: unit.slug,
      description: unit.description,
      status: unit.status,
      legalDocUrl: unit.legalDocUrl,
      createdAt: unit.createdAt,
      managers: unit.managers.map((m) => ({
        id: m.id, memberId: m.memberId, name: m.member.user.name,
        memberNo: m.member.memberNo, roleNote: m.roleNote, active: m.active,
      })),
      nisbahTerpakai: nisbahAktif,
      participations: unit.participations.map((p) => ({
        id: p.id,
        memberId: p.memberId,
        memberName: p.member.user.name,
        memberNo: p.member.memberNo,
        amount: Number(p.amount),
        nisbahPercent: Number(p.nisbahPercent),
        akadDate: p.akadDate,
        akadDocUrl: p.akadDocUrl,
        status: p.status,
        saya: member ? p.memberId === member.id : false,
        adendums: p.adendums.map((a) => ({
          id: a.id, kind: a.kind, note: a.note, data: a.data, docUrl: a.docUrl, createdAt: a.createdAt,
        })),
      })),
    };
  }

  async createUnit(actorId: string, input: { name: string; description?: string }) {
    await this.assertPengurus(actorId);
    const name = (input.name ?? '').trim();
    if (name.length < 3) throw new BadRequestException('Nama unit usaha wajib jelas (minimal 3 huruf).');
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    let slug = base;
    for (let i = 2; await this.prisma.coopUnit.findUnique({ where: { slug } }); i++) {
      slug = `${base}-${i}`;
    }
    const unit = await this.prisma.coopUnit.create({
      data: { name, slug, description: input.description?.trim() || null },
    });
    await this.event(actorId, 'UNIT', { action: 'CREATE', unitId: unit.id, name });
    return { id: unit.id, slug: unit.slug };
  }

  async updateUnit(actorId: string, unitId: string, input: { description?: string; legalDocUrl?: string; status?: string }) {
    await this.assertPengurus(actorId);
    const unit = await this.prisma.coopUnit.findUnique({ where: { id: unitId } });
    if (!unit) throw new NotFoundException('Unit usaha tidak ditemukan.');
    if (input.status && !['AKTIF', 'TUTUP'].includes(input.status)) {
      throw new BadRequestException('Status unit hanya AKTIF atau TUTUP.');
    }
    await this.prisma.coopUnit.update({
      where: { id: unitId },
      data: {
        ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
        ...(input.legalDocUrl !== undefined ? { legalDocUrl: input.legalDocUrl || null } : {}),
        ...(input.status ? { status: input.status } : {}),
      },
    });
    await this.event(actorId, 'UNIT', { action: 'UPDATE', unitId, fields: Object.keys(input) });
    return { ok: true };
  }

  async addManager(actorId: string, unitId: string, input: { memberId: string; roleNote?: string }) {
    await this.assertPengurus(actorId);
    const unit = await this.prisma.coopUnit.findUnique({ where: { id: unitId } });
    if (!unit) throw new NotFoundException('Unit usaha tidak ditemukan.');
    const member = await this.prisma.coopMember.findUnique({ where: { id: input.memberId } });
    if (!member || member.status !== 'ANGGOTA') {
      throw new BadRequestException('Pengelola unit usaha harus anggota koperasi yang aktif.');
    }
    const existing = await this.prisma.coopUnitManager.findUnique({
      where: { unitId_memberId: { unitId, memberId: member.id } },
    });
    if (existing?.active) throw new BadRequestException('Anggota ini sudah tercatat sebagai pengelola unit.');
    if (existing) {
      await this.prisma.coopUnitManager.update({
        where: { id: existing.id },
        data: { active: true, roleNote: input.roleNote?.trim() || existing.roleNote },
      });
    } else {
      await this.prisma.coopUnitManager.create({
        data: { unitId, memberId: member.id, roleNote: input.roleNote?.trim() || null },
      });
    }
    await this.event(actorId, 'UNIT', { action: 'MANAGER_ADD', unitId, memberId: member.id });
    await this.notification.create({
      userId: member.userId, type: 'SYSTEM' as never, title: 'Pengelolaan unit usaha',
      message: `Anda ditetapkan sebagai pengelola unit usaha «${unit.name}». Amanah ini tercatat di register koperasi.`,
      data: { link: '/koperasi' },
    }).catch(() => undefined);
    return { ok: true };
  }

  async removeManager(actorId: string, unitId: string, managerId: string, note?: string) {
    await this.assertPengurus(actorId);
    const manager = await this.prisma.coopUnitManager.findFirst({ where: { id: managerId, unitId } });
    if (!manager || !manager.active) throw new NotFoundException('Pengelola tidak ditemukan.');
    if (!note?.trim() || note.trim().length < 15) {
      throw new BadRequestException('Pemberhentian pengelola wajib beralasan tertulis (minimal 15 huruf).');
    }
    await this.prisma.coopUnitManager.update({ where: { id: manager.id }, data: { active: false } });
    await this.event(actorId, 'UNIT', { action: 'MANAGER_REMOVE', unitId, memberId: manager.memberId, note: note.trim() });
    return { ok: true };
  }

  // ─── KP-09: Akad penyertaan (syirkah) ───

  async createAkad(actorId: string, unitId: string, input: {
    memberId: string; amount: number; nisbahPercent: number; akadDate: string; akadDocUrl?: string;
  }) {
    await this.assertPengurus(actorId);
    const unit = await this.prisma.coopUnit.findUnique({ where: { id: unitId } });
    if (!unit) throw new NotFoundException('Unit usaha tidak ditemukan.');
    if (unit.status !== 'AKTIF') throw new BadRequestException('Akad baru tidak dapat dicatat pada unit yang sudah tutup.');
    const member = await this.prisma.coopMember.findUnique({ where: { id: input.memberId } });
    if (!member || member.status !== 'ANGGOTA') {
      throw new BadRequestException('Penyerta harus anggota koperasi yang aktif.');
    }

    const v = validateAkad({
      amount: Number(input.amount),
      nisbahPercent: Number(input.nisbahPercent),
      akadDate: input.akadDate,
    });
    if (!v.ok) throw new BadRequestException(v.error);
    const akadDate = new Date(input.akadDate);
    if (isNaN(akadDate.getTime())) throw new BadRequestException('Tanggal akad tidak valid.');

    // Jumlah nisbah aktif dihitung ulang di dalam transaksi agar dua akad
    // serentak tidak bisa bersama-sama melampaui 100%.
    const created = await this.prisma.$transaction(async (tx) => {
      const aktif = await tx.coopParticipation.findMany({
        where: { unitId, status: 'AKTIF' },
        select: { nisbahPercent: true },
      });
      const sum = aktif.reduce((s, p) => s + Number(p.nisbahPercent), 0);
      const cek = canAddNisbah(sum, Number(input.nisbahPercent));
      if (!cek.ok) throw new BadRequestException(cek.error);
      return tx.coopParticipation.create({
        data: {
          unitId,
          memberId: member.id,
          amount: input.amount,
          nisbahPercent: input.nisbahPercent,
          akadDate,
          akadDocUrl: input.akadDocUrl || null,
        },
      });
    });
    await this.event(actorId, 'AKAD', {
      action: 'CREATE', unitId, participationId: created.id,
      memberId: member.id, amount: input.amount, nisbahPercent: input.nisbahPercent,
    });
    await this.notification.create({
      userId: member.userId, type: 'SYSTEM' as never, title: 'Akad penyertaan tercatat',
      message: `Akad syirkah Anda pada unit «${unit.name}» telah tercatat: nilai penyertaan Rp ${Number(input.amount).toLocaleString('id-ID')}, nisbah bagi hasil ${input.nisbahPercent}%. Aplikasi mencatat — dana berpindah langsung antar pihak.`,
      data: { link: '/koperasi' },
    }).catch(() => undefined);
    return { id: created.id };
  }

  async addAdendum(actorId: string, participationId: string, input: {
    kind: string; note: string; data?: Record<string, unknown>; docUrl?: string;
  }) {
    await this.assertPengurus(actorId);
    const akad = await this.prisma.coopParticipation.findUnique({ where: { id: participationId } });
    if (!akad) throw new NotFoundException('Akad tidak ditemukan.');
    const v = validateAdendum(input.kind, input.note ?? '');
    if (!v.ok) throw new BadRequestException(v.error);

    // Adendum mengubah nilai berlaku — riwayat asli tidak pernah disentuh,
    // perubahannya sendiri menjadi catatan baru.
    await this.prisma.$transaction(async (tx) => {
      await tx.coopAkadAdendum.create({
        data: {
          participationId,
          kind: input.kind,
          note: input.note.trim(),
          data: (input.data ?? {}) as never,
          docUrl: input.docUrl || null,
          createdById: actorId,
        },
      });

      if (input.kind === 'NISBAH') {
        const baru = Number((input.data as { nisbahPercent?: number } | undefined)?.nisbahPercent);
        if (!(baru > 0)) throw new BadRequestException('Adendum nisbah wajib menyebut nisbah baru.');
        const aktif = await tx.coopParticipation.findMany({
          where: { unitId: akad.unitId, status: 'AKTIF', id: { not: participationId } },
          select: { nisbahPercent: true },
        });
        const sum = aktif.reduce((s, p) => s + Number(p.nisbahPercent), 0);
        const cek = canAddNisbah(sum, baru);
        if (!cek.ok) throw new BadRequestException(cek.error);
        await tx.coopParticipation.update({ where: { id: participationId }, data: { nisbahPercent: baru } });
      }
      if (input.kind === 'NILAI') {
        const baru = Number((input.data as { amount?: number } | undefined)?.amount);
        if (!(baru > 0)) throw new BadRequestException('Adendum nilai wajib menyebut nilai penyertaan baru.');
        await tx.coopParticipation.update({ where: { id: participationId }, data: { amount: baru } });
      }
      if (input.kind === 'STATUS') {
        const to = String((input.data as { status?: string } | undefined)?.status ?? '');
        const t = canTransitionAkadStatus(akad.status, to);
        if (!t.ok) throw new BadRequestException(t.error);
        await tx.coopParticipation.update({ where: { id: participationId }, data: { status: to } });
      }
    });

    await this.event(actorId, 'AKAD', {
      action: 'ADENDUM', participationId, kind: input.kind, note: input.note.trim(),
    });
    const member = await this.prisma.coopMember.findUnique({ where: { id: akad.memberId } });
    if (member) {
      await this.notification.create({
        userId: member.userId, type: 'SYSTEM' as never, title: 'Adendum akad tercatat',
        message: `Akad penyertaan Anda menerima adendum ${input.kind}: ${input.note.trim().slice(0, 200)}`,
        data: { link: '/koperasi' },
      }).catch(() => undefined);
    }
    return { ok: true };
  }
}
