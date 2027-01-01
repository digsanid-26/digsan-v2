import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { PermissionService } from './permission.service';
import type { Actor } from './permissions.util';

/**
 * PS-19 — buku kenangan/doa di halaman persemayaman publik.
 *
 * Prinsip yang dijaga di sini:
 *  - Siapa pun boleh mengirim (tanpa akun — peziarah pemindai QR tidak punya akun),
 *    tetapi TIDAK ADA satu pun pesan yang tampil publik sebelum disetujui keluarga
 *    terdekat. Penegakan di server: endpoint publik hanya pernah membaca status APPROVED.
 *  - Moderasi bukan hak admin semata — ia milik lingkaran terdekat almarhum/ah
 *    (izin burial.moderate, matriks yang sama dengan pengelolaan QR).
 *  - Nama pengirim boleh kosong (anonim jujur) — lebih baik menampilkan "anonim"
 *    daripada memaksa nama palsu.
 */
@Injectable()
export class MemorialMessageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
  ) {}

  private async burialByCode(code: string) {
    const burial = await this.prisma.burial.findUnique({
      where: { publicCode: code },
      include: { person: { select: { id: true, vitalStatus: true, mergedIntoId: true } } },
    });
    if (!burial || burial.person.mergedIntoId || burial.person.vitalStatus !== 'DECEASED') {
      throw new NotFoundException('Halaman persemayaman tidak ditemukan');
    }
    return burial;
  }

  /** Pengiriman publik — tanpa login. Selalu berakhir PENDING, tidak pernah langsung tampil. */
  async submit(code: string, input: { authorName?: string; body?: string }) {
    const text = (input?.body ?? '').trim();
    if (text.length < 4) throw new BadRequestException('Pesan terlalu pendek — tuliskan doa atau kenangan Anda');
    if (text.length > 1000) throw new BadRequestException('Pesan maksimal 1000 karakter');
    const authorName = (input?.authorName ?? '').trim().slice(0, 60) || null;

    const burial = await this.burialByCode(code);
    await this.prisma.memorialMessage.create({
      data: { burialId: burial.id, authorName, body: text },
    });
    // Jawaban jujur: pesan BELUM tampil — ia menunggu persetujuan keluarga.
    return { status: 'PENDING', message: 'Pesan Anda tersimpan dan akan tampil setelah disetujui keluarga' };
  }

  /** Daftar publik — HANYA yang sudah disetujui. Tidak ada jalur lain. */
  async listApproved(code: string) {
    const burial = await this.burialByCode(code);
    const rows = await this.prisma.memorialMessage.findMany({
      where: { burialId: burial.id, status: 'APPROVED' },
      orderBy: { moderatedAt: 'desc' },
      take: 50,
      select: { id: true, authorName: true, body: true, createdAt: true },
    });
    return rows;
  }

  /** Kotak masuk moderasi keluarga — pola yang sama dengan usulan persemayaman (PS-03). */
  async inbox(actor: Actor) {
    const managed = await this.permissions.managedPersonIds(actor.userId);
    const rows = await this.prisma.memorialMessage.findMany({
      where: { status: 'PENDING', burial: { personId: { in: managed } } },
      orderBy: { createdAt: 'asc' },
      take: 50,
      include: { burial: { include: { person: { select: { id: true, displayName: true } } } } },
    });
    // Kerabat terdekat yang bukan pengelola pun berhak memoderasi — saring tepat per pesan.
    const out = [];
    for (const r of rows) {
      const d = await this.permissions.can(actor, 'burial.moderate', r.burial.personId);
      if (d.decision === 'DIRECT') out.push(r);
    }
    return out;
  }

  async decide(actor: Actor, id: string, approve: boolean) {
    const row = await this.prisma.memorialMessage.findUnique({
      where: { id },
      include: { burial: { include: { person: { select: { id: true } } } } },
    });
    if (!row || row.status !== 'PENDING') throw new NotFoundException('Pesan tidak ditemukan atau sudah diputuskan');
    const decision = await this.permissions.can(actor, 'burial.moderate', row.burial.personId);
    if (decision.decision !== 'DIRECT') throw new ForbiddenException(decision.reason);

    await this.prisma.memorialMessage.update({
      where: { id },
      data: {
        status: approve ? 'APPROVED' : 'REJECTED',
        moderatedById: actor.userId,
        moderatedAt: new Date(),
      },
    });
    return { status: approve ? 'APPROVED' : 'REJECTED' };
  }
}
