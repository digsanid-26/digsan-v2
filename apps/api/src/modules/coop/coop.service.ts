import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger,
} from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import {
  checkEligibility, nextMemberStatus, validateSavingEntry, isDuplicateWajib, wajibPeriod,
  formatMemberNo, canVote, ROLE_GROUPS, type SavingKind, type Direction,
} from './coop-rules.util';

/**
 * KP-03/04 — Register anggota & buku simpanan KSU Digsan.
 *
 * Batas keras (dijaga di sini, bukan sekadar di dokumen):
 *  - Aplikasi MENCATAT, tidak mengalirkan dana. Tidak ada integrasi pembayaran,
 *    tidak ada saldo yang bisa "dibelanjakan" di dalam aplikasi.
 *  - Dua mata untuk uang: anggota mengunggah bukti, bendahara mengonfirmasi.
 *    Saldo hanya dihitung dari entri DIKONFIRMASI.
 *  - Bendahara = pemegang CoopRole BENDAHARA aktif; selama pengurus pertama
 *    belum ditetapkan, admin/super_admin bertindak sementara — dicatat jujur
 *    di jejak audit, bukan disamarkan.
 *  - Setiap peristiwa menulis CoopEvent — koperasi harus dapat
 *    dipertanggungjawabkan secara publik maupun hukum.
 */
@Injectable()
export class CoopService {
  private readonly logger = new Logger(CoopService.name);

  constructor(
    private prisma: PrismaService,
    private notification: NotificationService,
  ) {}

  private async event(actorId: string | null, kind: string, data: Record<string, unknown>) {
    await this.prisma.coopEvent.create({ data: { actorId, kind, data: data as never } })
      .catch((e) => this.logger.warn(`event ${kind} gagal dicatat: ${e.message}`));
  }

  async settings() {
    return this.prisma.coopSetting.upsert({
      where: { id: 'main' },
      create: { id: 'main' },
      update: {},
    });
  }

  // ─── Keanggotaan (KP-03) ───

  async myMembership(userId: string) {
    const member = await this.prisma.coopMember.findUnique({ where: { userId } });
    if (!member) return null;
    return { ...member, canVote: canVote(member.status as never) };
  }

  /** Permohonan menjadi anggota — syarat keras: terverifikasi + pernyataan WNI. */
  async apply(userId: string, input: {
    roleGroup?: string; declaredWni?: boolean;
    heirName?: string; heirRelation?: string; heirPhone?: string;
  }) {
    if (input.roleGroup && !ROLE_GROUPS.includes(input.roleGroup as never)) {
      throw new BadRequestException(`Kelompok peran tidak dikenal. Pilih: ${ROLE_GROUPS.join(', ')}.`);
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { identityVerifiedAt: true, birthDate: true },
    });
    const age = user?.birthDate
      ? Math.floor((Date.now() - user.birthDate.getTime()) / (365.25 * 24 * 3600 * 1000))
      : null;
    const elig = checkEligibility({
      identityVerified: !!user?.identityVerifiedAt,
      declaredWni: input.declaredWni === true,
      ageYears: age,
    });
    if (!elig.ok) throw new ForbiddenException(elig.reasons.join(' '));

    const existing = await this.prisma.coopMember.findUnique({ where: { userId } });
    if (existing) {
      if (['CALON', 'ANGGOTA'].includes(existing.status)) {
        throw new BadRequestException(
          existing.status === 'CALON'
            ? 'Permohonan Anda sedang ditinjau pengurus.'
            : 'Anda sudah menjadi anggota koperasi.',
        );
      }
      if (existing.status === 'BERHENTI' || existing.status === 'WAFAT') {
        throw new BadRequestException('Keanggotaan yang sudah berhenti tidak dapat diperbarui lewat jalur ini — hubungi pengurus.');
      }
      // DITOLAK — boleh mengajukan ulang dengan perbaikan
      const tr = nextMemberStatus('DITOLAK', 'reapply');
      if (!tr.ok) throw new BadRequestException(tr.error);
      const renewed = await this.prisma.coopMember.update({
        where: { id: existing.id },
        data: {
          status: 'CALON',
          roleGroup: input.roleGroup ?? existing.roleGroup,
          declaredWni: true,
          heirName: input.heirName ?? existing.heirName,
          heirRelation: input.heirRelation ?? existing.heirRelation,
          heirPhone: input.heirPhone ?? existing.heirPhone,
        },
      });
      await this.event(userId, 'APPLY', { memberId: existing.id, reapply: true });
      return renewed;
    }

    const member = await this.prisma.coopMember.create({
      data: {
        userId,
        roleGroup: input.roleGroup ?? 'KONSUMEN',
        declaredWni: true,
        heirName: input.heirName?.trim() || null,
        heirRelation: input.heirRelation?.trim() || null,
        heirPhone: input.heirPhone?.trim() || null,
      },
    });
    await this.event(userId, 'APPLY', { memberId: member.id, reapply: false });
    return member;
  }

  // ─── Pengurus: persetujuan anggota ───

  async pendingMembers() {
    const rows = await this.prisma.coopMember.findMany({
      where: { status: 'CALON' },
      orderBy: { createdAt: 'asc' },
    });
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.userId) } },
      select: { id: true, name: true, email: true, phone: true, identityVerifiedAt: true },
    });
    const umap = new Map(users.map((u) => [u.id, u]));
    return rows.map((r) => ({ ...r, user: umap.get(r.userId) ?? null }));
  }

  async decideMember(approverId: string, memberId: string, action: 'approve' | 'reject', note?: string) {
    const member = await this.prisma.coopMember.findUnique({ where: { id: memberId } });
    if (!member) throw new NotFoundException('Permohonan tidak ditemukan.');
    const tr = nextMemberStatus(member.status as never, action);
    if (!tr.ok) throw new BadRequestException(tr.error);
    if (action === 'reject' && !note?.trim()) {
      throw new BadRequestException('Catatan penolakan wajib — pemohon berhak tahu perbaikannya.');
    }

    let memberNo: string | undefined;
    if (action === 'approve') {
      // nomor urut per tahun — balapan dua persetujuan dijaga transaksi unik memberNo
      const year = new Date().getFullYear();
      const count = await this.prisma.coopMember.count({ where: { memberNo: { startsWith: `KSD-${year}-` } } });
      memberNo = formatMemberNo(year, count + 1);
    }

    const updated = await this.prisma.coopMember.update({
      where: { id: memberId },
      data: {
        status: tr.next,
        ...(memberNo ? { memberNo, joinedAt: new Date(), approvedById: approverId } : {}),
      },
    });
    await this.event(approverId, action === 'approve' ? 'APPROVE' : 'REJECT', {
      memberId, memberNo: memberNo ?? null, note: note ?? null,
    });
    await this.notification.create({
      userId: member.userId,
      type: 'SYSTEM' as never,
      title: action === 'approve' ? 'Selamat — Anda anggota KSU Digsan' : 'Permohonan koperasi perlu diperbaiki',
      message: action === 'approve'
        ? `Nomor anggota Anda ${memberNo}. Langkah pertama: catat simpanan pokok — bukti kesungguhan sekali seumur keanggotaan.`
        : `Permohonan Anda belum dapat diterima: ${note?.trim()}. Silakan mengajukan ulang setelah diperbaiki.`,
      data: { memberId },
    }).catch(() => undefined);
    return updated;
  }

  // ─── Buku simpanan (KP-04) ───

  private async requireMember(userId: string) {
    const member = await this.prisma.coopMember.findUnique({ where: { userId } });
    if (!member) throw new NotFoundException('Anda belum terdaftar sebagai anggota koperasi.');
    return member;
  }

  /** Saldo per jenis — hanya entri DIKONFIRMASI yang berhitung (dua mata). */
  async balances(memberId: string) {
    const rows = await this.prisma.coopSavingEntry.findMany({
      where: { memberId, status: 'DIKONFIRMASI' },
      select: { kind: true, direction: true, amount: true },
    });
    const acc = { POKOK: 0, WAJIB: 0, SUKARELA: 0 };
    for (const r of rows) {
      const sign = r.direction === 'SETOR' ? 1 : -1;
      acc[r.kind as SavingKind] = (acc[r.kind as SavingKind] ?? 0) + sign * Number(r.amount);
    }
    return acc;
  }

  /** Beranda koperasi — anggota maupun calon/belum mendaftar, tanpa melempar 404. */
  async home(userId: string) {
    const member = await this.prisma.coopMember.findUnique({ where: { userId } });
    const settings = await this.settings();
    if (!member) return { member: null, entries: [], balance: null, settings };
    const entries = await this.prisma.coopSavingEntry.findMany({
      where: { memberId: member.id },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const balance = await this.balances(member.id);
    return {
      member: { ...member, canVote: canVote(member.status as never) },
      entries, balance, settings,
    };
  }

  async myBook(userId: string) {
    const member = await this.requireMember(userId);
    const entries = await this.prisma.coopSavingEntry.findMany({
      where: { memberId: member.id },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const balance = await this.balances(member.id);
    return { member, entries, balance };
  }

  /** Catat setoran/penarikan — status MENUNGGU sampai bendahara mengonfirmasi. */
  async createEntry(userId: string, input: {
    kind: SavingKind; direction: Direction; amount: number; note?: string; proofUrl?: string | null;
  }) {
    const member = await this.requireMember(userId);
    const existingPokok = input.kind === 'POKOK'
      ? await this.prisma.coopSavingEntry.count({
          where: { memberId: member.id, kind: 'POKOK', status: { in: ['MENUNGGU', 'DIKONFIRMASI'] } },
        })
      : 0;
    const bal = await this.balances(member.id);
    const check = validateSavingEntry({
      kind: input.kind,
      direction: input.direction,
      amount: input.amount,
      memberStatus: member.status as never,
      hasPokok: existingPokok > 0,
      sukarelaBalance: bal.SUKARELA,
    });
    if (!check.ok) throw new BadRequestException(check.error);

    // wajib: satu per bulan
    let period: string | null = null;
    if (input.kind === 'WAJIB' && input.direction === 'SETOR') {
      period = wajibPeriod(new Date());
      const periods = await this.prisma.coopSavingEntry.findMany({
        where: { memberId: member.id, kind: 'WAJIB', status: { not: 'DITOLAK' }, period: { not: null } },
        select: { period: true },
      });
      if (isDuplicateWajib(periods.map((x) => x.period as string), period)) {
        throw new BadRequestException(`Simpanan wajib periode ${period} sudah tercatat — satu per bulan.`);
      }
    }

    const entry = await this.prisma.coopSavingEntry.create({
      data: {
        memberId: member.id,
        kind: input.kind,
        direction: input.direction,
        amount: input.amount,
        note: input.note?.trim().slice(0, 500) || null,
        proofUrl: input.proofUrl ?? null,
        period,
      },
    });
    await this.event(userId, input.direction, {
      entryId: entry.id, kind: input.kind, amount: input.amount, direction: input.direction,
    });
    return entry;
  }

  // ─── Bendahara: konfirmasi dua-mata ───

  async pendingEntries() {
    const rows = await this.prisma.coopSavingEntry.findMany({
      where: { status: 'MENUNGGU' },
      orderBy: { createdAt: 'asc' },
      take: 200,
      include: { member: { include: { user: { select: { id: true, name: true } } } } },
    });
    return rows;
  }

  async confirmEntry(treasurerId: string, entryId: string, action: 'confirm' | 'reject', note?: string) {
    const entry = await this.prisma.coopSavingEntry.findUnique({
      where: { id: entryId },
      include: { member: true },
    });
    if (!entry) throw new NotFoundException('Entri tidak ditemukan.');
    if (entry.status !== 'MENUNGGU') throw new BadRequestException('Entri ini sudah diproses.');
    if (action === 'reject' && !note?.trim()) {
      throw new BadRequestException('Catatan penolakan wajib — anggota berhak tahu mengapa buktinya belum diterima.');
    }
    // bendahara tidak mengonfirmasi entri miliknya sendiri — dua mata berarti dua orang
    if (entry.member.userId === treasurerId) {
      throw new ForbiddenException('Anda tidak dapat mengonfirmasi entri milik sendiri — minta bendahara/pengurus lain. Dua mata berarti dua orang.');
    }
    const updated = await this.prisma.coopSavingEntry.update({
      where: { id: entryId },
      data: {
        status: action === 'confirm' ? 'DIKONFIRMASI' : 'DITOLAK',
        confirmedById: treasurerId,
        confirmedAt: new Date(),
        rejectNote: action === 'reject' ? note?.trim() : null,
      },
    });
    await this.event(treasurerId, 'KONFIRMASI', { entryId, action, amount: Number(entry.amount) });
    await this.notification.create({
      userId: entry.member.userId,
      type: 'SYSTEM' as never,
      title: action === 'confirm' ? 'Simpanan Anda terkonfirmasi' : 'Bukti simpanan perlu diperbaiki',
      message: action === 'confirm'
        ? `${entry.direction === 'SETOR' ? 'Setoran' : 'Penarikan'} ${entry.kind.toLowerCase()} Rp ${Number(entry.amount).toLocaleString('id-ID')} telah dikonfirmasi bendahara.`
        : `Bukti ${entry.direction === 'SETOR' ? 'setoran' : 'penarikan'} Anda belum dapat diterima: ${note?.trim()}. Silakan unggah ulang.`,
      data: { entryId },
    }).catch(() => undefined);
    return updated;
  }
}
