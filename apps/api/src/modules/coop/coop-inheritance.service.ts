import {
  BadRequestException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import {
  computeInheritanceSavings, canContinueInheritance, validateDeceaseNote,
} from './coop-rules.util';

/**
 * KP-12 — Pewarisan. Ketika anggota wafat, hak ekonominya (simpanan + penyertaan
 * akad aktif) TIDAK hilang: dibekukan dalam snapshot warisan yang tercatat
 * permanen, lalu dilanjutkan ke keanggotaan ahli waris atau dicairkan — keduanya
 * hanya oleh pengurus, bercatatan, dan tidak dapat dibuka kembali.
 *
 * Prinsip KP-09 dipegang: penyertaan pewaris tidak pernah "disunting" — ia
 * diterminasi DIWARISKAN (status satu arah, terdokumentasi adendum), dan hak
 * ahli waris berdiri sebagai penyertaan BARU dengan nilai/nisbah yang sama.
 * Aplikasi mencatat; uang tidak pernah mengalir lewat aplikasi.
 */
@Injectable()
export class CoopInheritanceService {
  constructor(private prisma: PrismaService) {}

  /** Pencatatan wafat: status berubah permanen + snapshot hak dibekukan. */
  async declareDeceased(actorUserId: string, memberId: string, note: string, heirOverride?: { name?: string; relation?: string; phone?: string }) {
    const v = validateDeceaseNote(note || '');
    if (!v.ok) throw new BadRequestException(v.error);

    const member = await this.prisma.coopMember.findUnique({
      where: { id: memberId },
      include: { user: { select: { name: true } } },
    });
    if (!member) throw new NotFoundException('Anggota tidak ditemukan.');
    if (member.status !== 'ANGGOTA') {
      throw new BadRequestException('Hanya anggota aktif yang dapat dicatat wafat — status lain diselesaikan lewat jalurnya masing-masing.');
    }

    return this.prisma.$transaction(async (tx) => {
      // Snapshot simpanan: hanya entri terkonfirmasi — dua mata berlaku sampai akhir
      const entries = await tx.coopSavingEntry.findMany({
        where: { memberId, status: 'DIKONFIRMASI' },
        select: { kind: true, direction: true, amount: true },
      });
      const savings = computeInheritanceSavings(
        entries.map((e) => ({ kind: e.kind, direction: e.direction, amount: Number(e.amount) })),
      );
      const totalSavings = savings.POKOK + savings.WAJIB + savings.SUKARELA;

      // Snapshot penyertaan aktif
      const participations = await tx.coopParticipation.findMany({
        where: { memberId, status: 'AKTIF' },
        include: { unit: { select: { name: true } } },
      });
      const akadSnapshot = participations.map((p) => ({
        participationId: p.id,
        unitId: p.unitId,
        unitName: p.unit.name,
        amount: Number(p.amount),
        nisbahPercent: Number(p.nisbahPercent),
      }));
      const totalAkad = akadSnapshot.reduce((s, a) => s + a.amount, 0);

      const inheritance = await tx.coopInheritance.create({
        data: {
          memberId,
          heirName: heirOverride?.name?.trim() || member.heirName || null,
          heirRelation: heirOverride?.relation?.trim() || member.heirRelation || null,
          heirPhone: heirOverride?.phone?.trim() || member.heirPhone || null,
          savingsSnapshot: savings,
          akadSnapshot,
          totalSavings,
          totalAkad,
          note: note.trim(),
          createdById: actorUserId,
        },
      });

      await tx.coopMember.update({ where: { id: memberId }, data: { status: 'WAFAT' } });

      await tx.coopEvent.create({
        data: {
          kind: 'WARIS',
          actorId: actorUserId,
          data: {
            event: 'MEMBER_DECEASED',
            memberId, memberNo: member.memberNo, note: note.trim(),
            totalSavings, totalAkad, inheritanceId: inheritance.id,
          },
        },
      });

      return inheritance;
    });
  }

  async listInheritances() {
    const rows = await this.prisma.coopInheritance.findMany({
      include: {
        member: { select: { memberNo: true, user: { select: { name: true } } } },
        heirMember: { select: { memberNo: true, user: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id, status: r.status,
      deceasedName: r.member.user.name, deceasedNumber: r.member.memberNo,
      heirName: r.heirName, heirRelation: r.heirRelation, heirPhone: r.heirPhone,
      heirMemberNumber: r.heirMember?.memberNo ?? null, heirMemberName: r.heirMember?.user.name ?? null,
      savings: r.savingsSnapshot, akad: r.akadSnapshot,
      totalSavings: Number(r.totalSavings), totalAkad: Number(r.totalAkad),
      note: r.note, resolutionNote: r.resolutionNote,
      createdAt: r.createdAt, resolvedAt: r.resolvedAt,
    }));
  }

  /**
   * Melanjutkan hak waris ke keanggotaan ahli waris:
   * — saldo simpanan dipindahkan bergaya jurnal (perpindahan internal, bukan
   *   setoran baru; aplikasi mencatat, uang tidak mengalir lewat aplikasi);
   * — setiap penyertaan aktif pewaris diterminasi DIWARISKAN lewat adendum
   *   bercatatan, lalu penyertaan BARU diterbitkan untuk ahli waris dengan
   *   nilai dan nisbah yang sama di unit yang sama.
   */
  async continueToHeir(actorUserId: string, inheritanceId: string, heirMemberId: string, note: string) {
    if (!note?.trim() || note.trim().length < 15) {
      throw new BadRequestException('Keputusan waris wajib bercatatan memadai (minimal 15 huruf).');
    }
    const inh = await this.prisma.coopInheritance.findUnique({
      where: { id: inheritanceId },
      include: { member: true },
    });
    if (!inh) throw new NotFoundException('Alur waris tidak ditemukan.');
    if (inh.member.userId === actorUserId) {
      throw new ForbiddenException('Pengurus tidak dapat memutuskan waris yang melibatkan dirinya sendiri.');
    }

    const heir = await this.prisma.coopMember.findUnique({
      where: { id: heirMemberId },
      include: { user: { select: { name: true } } },
    });
    const gate = canContinueInheritance({
      deceasedStatus: inh.member.status,
      heirMemberStatus: heir?.status ?? null,
      sameMember: heir?.id === inh.memberId,
      alreadyResolved: inh.status !== 'TERCATAT',
    });
    if (!gate.ok) throw new BadRequestException(gate.error);
    if (!heir) throw new NotFoundException('Anggota ahli waris tidak ditemukan.');

    return this.prisma.$transaction(async (tx) => {
      const savings = inh.savingsSnapshot as Record<string, number>;
      const akadSnap = inh.akadSnapshot as Array<{ participationId: string; unitId: string; unitName: string; amount: number; nisbahPercent: number }>;

      // 1) Pindahkan saldo simpanan: nolkan buku pewaris, terbitkan di buku ahli waris.
      for (const kind of ['POKOK', 'WAJIB', 'SUKARELA'] as const) {
        const amt = savings[kind] || 0;
        if (amt <= 0) continue;
        const ref = `warisan-${inh.member.memberNo}`;
        await tx.coopSavingEntry.create({
          data: {
            memberId: inh.memberId, kind, direction: 'TARIK', amount: amt,
            status: 'DIKONFIRMASI', confirmedAt: new Date(), confirmedById: actorUserId,
            note: `Perpindahan hak waris ke ${heir.memberNo} (${ref}). Aplikasi mencatat, tidak mengalirkan dana.`,
          },
        });
        await tx.coopSavingEntry.create({
          data: {
            memberId: heirMemberId, kind, direction: 'SETOR', amount: amt,
            status: 'DIKONFIRMASI', confirmedAt: new Date(), confirmedById: actorUserId,
            note: `Hak waris dari alm. ${inh.member.memberNo} (${ref}). Aplikasi mencatat, tidak mengalirkan dana.`,
          },
        });
      }

      // 2) Wariskan penyertaan: terminasi lama (DIWARISKAN + adendum), terbitkan baru.
      let movedAkad = 0;
      for (const a of akadSnap) {
        const participation = await tx.coopParticipation.findUnique({ where: { id: a.participationId } });
        if (!participation || participation.status !== 'AKTIF' || participation.memberId !== inh.memberId) continue;

        // Penyerta aktif lain di unit yang sama — ahli waris tidak boleh menabrak pagar nisbah.
        const aktifLain = await tx.coopParticipation.findMany({
          where: { unitId: a.unitId, status: 'AKTIF', id: { not: participation.id } },
        });
        const totalLain = aktifLain
          .filter((p) => p.memberId !== heirMemberId)
          .reduce((s, p) => s + Number(p.nisbahPercent), 0);
        const existingHeir = aktifLain.find((p) => p.memberId === heirMemberId);
        const nisbahBaru = Number(participation.nisbahPercent) + (existingHeir ? Number(existingHeir.nisbahPercent) : 0);
        if (totalLain + nisbahBaru > 100.0001) {
          throw new BadRequestException(
            `Nisbah waris di unit ${a.unitName} akan menembus 100% bila digabung penyertaan ahli waris — selesaikan lewat adendum nisbah terlebih dahulu.`,
          );
        }

        // Terminasi penyertaan pewaris — status satu arah, terdokumentasi.
        await tx.coopParticipation.update({
          where: { id: participation.id }, data: { status: 'DIWARISKAN' },
        });
        await tx.coopAkadAdendum.create({
          data: {
            participationId: participation.id, kind: 'STATUS',
            data: { from: 'AKTIF', to: 'DIWARISKAN', heirMemberId, heirNo: heir.memberNo },
            note: `Diwariskan kepada ${heir.user.name} (${heir.memberNo}) — hak berpindah, riwayat tidak dihapus.`,
            createdById: actorUserId,
          },
        });

        if (existingHeir) {
          // Ahli waris sudah penyerta: nilai & nisbah bergabung lewat adendum — tidak disunting diam-diam.
          await tx.coopParticipation.update({
            where: { id: existingHeir.id },
            data: {
              amount: Number(existingHeir.amount) + Number(participation.amount),
              nisbahPercent: nisbahBaru,
            },
          });
          await tx.coopAkadAdendum.create({
            data: {
              participationId: existingHeir.id, kind: 'NISBAH',
              data: {
                from: Number(existingHeir.nisbahPercent), to: nisbahBaru,
                amountFrom: Number(existingHeir.amount),
                amountTo: Number(existingHeir.amount) + Number(participation.amount),
              },
              note: `Bergabung dengan penyertaan warisan alm. ${inh.member.memberNo}.`,
              createdById: actorUserId,
            },
          });
        } else {
          await tx.coopParticipation.create({
            data: {
              unitId: a.unitId, memberId: heirMemberId,
              amount: participation.amount, nisbahPercent: participation.nisbahPercent,
              akadDate: participation.akadDate,
              status: 'AKTIF',
            },
          });
        }
        movedAkad += 1;
      }

      const updated = await tx.coopInheritance.update({
        where: { id: inheritanceId },
        data: {
          status: 'DILANJUTKAN', heirMemberId,
          resolutionNote: note.trim(), resolvedAt: new Date(),
        },
      });

      await tx.coopEvent.create({
        data: {
          kind: 'WARIS',
          actorId: actorUserId,
          data: {
            event: 'INHERITANCE_CONTINUED',
            inheritanceId, deceasedMemberId: inh.memberId,
            heirMemberId, heirNo: heir.memberNo,
            savings, movedAkad, note: note.trim(),
          },
        },
      });

      return updated;
    });
  }

  /** Hak dicairkan di luar aplikasi — aplikasi mencatat keputusan dan mengosongkan buku pewaris. */
  async settlePayout(actorUserId: string, inheritanceId: string, note: string) {
    if (!note?.trim() || note.trim().length < 20) {
      throw new BadRequestException('Pencairan waris wajib bercatatan lengkap (minimal 20 huruf) — kepada siapa dan bagaimana diserahkan.');
    }
    const inh = await this.prisma.coopInheritance.findUnique({
      where: { id: inheritanceId }, include: { member: true },
    });
    if (!inh) throw new NotFoundException('Alur waris tidak ditemukan.');
    if (inh.status !== 'TERCATAT') {
      throw new BadRequestException('Alur waris ini sudah terselesaikan — riwayat tidak dibuka kembali.');
    }

    return this.prisma.$transaction(async (tx) => {
      const savings = inh.savingsSnapshot as Record<string, number>;
      for (const kind of ['POKOK', 'WAJIB', 'SUKARELA'] as const) {
        const amt = savings[kind] || 0;
        if (amt <= 0) continue;
        await tx.coopSavingEntry.create({
          data: {
            memberId: inh.memberId, kind, direction: 'TARIK', amount: amt,
            status: 'DIKONFIRMASI', confirmedAt: new Date(), confirmedById: actorUserId,
            note: `Pencairan hak waris kepada ahli waris di luar aplikasi: ${note.trim()}`,
          },
        });
      }
      const updated = await tx.coopInheritance.update({
        where: { id: inheritanceId },
        data: { status: 'DICAIRKAN', resolutionNote: note.trim(), resolvedAt: new Date() },
      });
      await tx.coopEvent.create({
        data: {
          kind: 'WARIS',
          actorId: actorUserId,
          data: {
            event: 'INHERITANCE_SETTLED',
            inheritanceId, deceasedMemberId: inh.memberId, savings, note: note.trim(),
          },
        },
      });
      return updated;
    });
  }
}
