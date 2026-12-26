import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger,
} from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import {
  canCastVote, canVote, nextMeetingStatus, quorum, resolutionOutcome, tallyVotes,
  validateVoteChoice, validateVeto, roleConflict, COOP_ROLES, PENGURUS_ROLES, SINGLE_HOLDER_ROLES,
  type CoopRoleKind, type VoteChoice,
} from './coop-rules.util';

/**
 * KP-06/07 — Tata kelola KSU Digsan: RAT digital, register peran, Majelis Pelindung.
 *
 * Pagar yang dijaga di sini, bukan sekadar di dokumen:
 *  - Satu anggota satu suara — dijamin skema (@@unique resolution+member) dan
 *    tidak ada endpoint untuk mengubah/menghapus suara yang sudah masuk.
 *  - Riwayat peran tidak bisa dihapus — yang ada hanya penambahan periode baru
 *    dan penutupan periode (periodEnd). Tidak ada endpoint DELETE.
 *  - Veto Pelindung tertulis dan permanen — tidak ada endpoint pemutakhiran.
 *    Pelindung tanpa hak ekonomi: tidak ada satu pun nilai uang di sini.
 *  - Berita acara terunggah menjadi dokumen resmi rapat; rapat yang sudah
 *    SELESAI tidak dapat dibuka kembali.
 */
@Injectable()
export class CoopGovernanceService {
  private readonly logger = new Logger(CoopGovernanceService.name);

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

  // ─── KP-06: Rapat anggota ───

  async listMeetings() {
    const meetings = await this.prisma.coopMeeting.findMany({
      orderBy: { scheduledAt: 'desc' },
      include: {
        _count: { select: { attendances: true, resolutions: true } },
      },
      take: 100,
    });
    const totalAnggota = await this.prisma.coopMember.count({ where: { status: 'ANGGOTA' } });
    return meetings.map((m) => ({
      ...m,
      totalAnggota,
      quorum: quorum(totalAnggota, m._count.attendances, m.quorumPercent),
    }));
  }

  async meetingDetail(meetingId: string) {
    const meeting = await this.prisma.coopMeeting.findUnique({
      where: { id: meetingId },
      include: {
        resolutions: {
          orderBy: { createdAt: 'asc' },
          include: { votes: { select: { choice: true, memberId: true } } },
        },
        attendances: {
          orderBy: { at: 'asc' },
          include: { member: { include: { user: { select: { name: true } } } } },
        },
      },
    });
    if (!meeting) throw new NotFoundException('Rapat tidak ditemukan.');
    const totalAnggota = await this.prisma.coopMember.count({ where: { status: 'ANGGOTA' } });
    return {
      ...meeting,
      totalAnggota,
      quorum: quorum(totalAnggota, meeting.attendances.length, meeting.quorumPercent),
      resolutions: meeting.resolutions.map((r) => {
        const tally = tallyVotes(r.votes.map((v) => v.choice as VoteChoice));
        return {
          id: r.id, title: r.title, body: r.body, status: r.status,
          votingClosesAt: r.votingClosesAt, outcome: r.outcome, closedAt: r.closedAt,
          tally, totalVotes: r.votes.length,
        };
      }),
      attendances: meeting.attendances.map((a) => ({
        at: a.at, name: a.member.user.name, memberNo: a.member.memberNo,
      })),
    };
  }

  async createMeeting(actorId: string, input: {
    title: string; kind?: string; scheduledAt: Date; agenda?: string[];
  }) {
    if (!input.title?.trim() || input.title.trim().length < 5) {
      throw new BadRequestException('Judul rapat wajib jelas.');
    }
    if (!(input.scheduledAt instanceof Date) || isNaN(input.scheduledAt.getTime())) {
      throw new BadRequestException('Tanggal rapat tidak valid.');
    }
    const settings = await this.prisma.coopSetting.upsert({
      where: { id: 'main' }, create: { id: 'main' }, update: {},
    });
    const meeting = await this.prisma.coopMeeting.create({
      data: {
        title: input.title.trim(),
        kind: input.kind ?? 'RAT',
        scheduledAt: input.scheduledAt,
        agenda: (input.agenda ?? []) as never,
        quorumPercent: settings.quorumPercent, // snapshot — aturan tidak berubah di tengah rapat
      },
    });
    await this.event(actorId, 'MEETING_CREATE', { meetingId: meeting.id, title: meeting.title });
    return meeting;
  }

  async openMeeting(actorId: string, meetingId: string) {
    const meeting = await this.prisma.coopMeeting.findUnique({ where: { id: meetingId } });
    if (!meeting) throw new NotFoundException('Rapat tidak ditemukan.');
    const tr = nextMeetingStatus(meeting.status as never, 'open');
    if (!tr.ok) throw new BadRequestException(tr.error);
    const updated = await this.prisma.coopMeeting.update({
      where: { id: meetingId }, data: { status: tr.next },
    });
    await this.event(actorId, 'MEETING_OPEN', { meetingId });
    return updated;
  }

  /** Daftar hadir — anggota menandai dirinya sendiri; satu orang satu catatan. */
  async attend(userId: string, meetingId: string) {
    const member = await this.memberOf(userId);
    if (!member || !canVote(member.status as never)) {
      throw new ForbiddenException('Hanya anggota berstatus ANGGOTA yang tercatat dalam daftar hadir.');
    }
    const meeting = await this.prisma.coopMeeting.findUnique({ where: { id: meetingId } });
    if (!meeting) throw new NotFoundException('Rapat tidak ditemukan.');
    if (meeting.status !== 'BERLANGSUNG') {
      throw new BadRequestException(
        meeting.status === 'DIJADWALKAN' ? 'Rapat belum dibuka pengurus.' : 'Rapat sudah selesai — daftar hadir tidak berubah lagi.',
      );
    }
    const existing = await this.prisma.coopAttendance.findUnique({
      where: { meetingId_memberId: { meetingId, memberId: member.id } },
    });
    if (existing) return existing; // idempoten — bukan kesalahan
    const att = await this.prisma.coopAttendance.create({
      data: { meetingId, memberId: member.id },
    });
    await this.event(userId, 'ATTEND', { meetingId, memberId: member.id });
    return att;
  }

  async concludeMeeting(actorId: string, meetingId: string, minutesUrl?: string | null) {
    const meeting = await this.prisma.coopMeeting.findUnique({
      where: { id: meetingId },
      include: { resolutions: true },
    });
    if (!meeting) throw new NotFoundException('Rapat tidak ditemukan.');
    const tr = nextMeetingStatus(meeting.status as never, 'conclude');
    if (!tr.ok) throw new BadRequestException(tr.error);
    const open = meeting.resolutions.filter((r) => r.status !== 'DITUTUP');
    if (open.length > 0) {
      throw new BadRequestException(
        `Masih ada ${open.length} resolusi yang belum ditutup pemungutannya — tutup atau batalkan lebih dulu. Hasil rapat harus tuntas.`,
      );
    }
    if (!minutesUrl) {
      throw new BadRequestException('Berita acara wajib terunggah — rapat anggota adalah dokumen resmi koperasi.');
    }
    const updated = await this.prisma.coopMeeting.update({
      where: { id: meetingId },
      data: { status: 'SELESAI', minutesUrl, concludedAt: new Date() },
    });
    await this.event(actorId, 'MEETING_CONCLUDE', { meetingId, minutesUrl });
    return updated;
  }

  // ─── Resolusi & pemungutan suara ───

  async addResolution(actorId: string, meetingId: string, input: { title: string; body?: string }) {
    const meeting = await this.prisma.coopMeeting.findUnique({ where: { id: meetingId } });
    if (!meeting) throw new NotFoundException('Rapat tidak ditemukan.');
    if (meeting.status === 'SELESAI') {
      throw new BadRequestException('Rapat sudah selesai — resolusi tidak dapat ditambah lagi.');
    }
    if (!input.title?.trim() || input.title.trim().length < 5) {
      throw new BadRequestException('Judul resolusi wajib jelas.');
    }
    const res = await this.prisma.coopResolution.create({
      data: { meetingId, title: input.title.trim(), body: input.body?.trim() || null },
    });
    await this.event(actorId, 'RESOLUTION_ADD', { meetingId, resolutionId: res.id });
    return res;
  }

  async openResolution(actorId: string, resolutionId: string, votingClosesAt?: Date | null) {
    const res = await this.prisma.coopResolution.findUnique({
      where: { id: resolutionId }, include: { meeting: true },
    });
    if (!res) throw new NotFoundException('Resolusi tidak ditemukan.');
    if (res.status !== 'DRAF') throw new BadRequestException('Pemungutan suara sudah dibuka atau ditutup.');
    if (res.meeting.status === 'SELESAI') throw new BadRequestException('Rapat sudah selesai.');
    if (votingClosesAt && votingClosesAt.getTime() <= Date.now()) {
      throw new BadRequestException('Batas masa pemungutan harus di masa depan.');
    }
    const updated = await this.prisma.coopResolution.update({
      where: { id: resolutionId },
      data: { status: 'DIBUKA', votingClosesAt: votingClosesAt ?? null },
    });
    await this.event(actorId, 'RESOLUTION_OPEN', {
      resolutionId, votingClosesAt: votingClosesAt?.toISOString() ?? null,
    });
    // beritahu semua anggota — resolusi adalah hak mereka
    const members = await this.prisma.coopMember.findMany({
      where: { status: 'ANGGOTA' }, select: { userId: true },
    });
    for (const m of members) {
      await this.notification.create({
        userId: m.userId,
        type: 'SYSTEM' as never,
        title: 'Pemungutan suara dibuka',
        message: `Resolusi "${res.title}" terbuka untuk disuaraakan — satu anggota satu suara.${votingClosesAt ? ` Batas: ${votingClosesAt.toLocaleString('id-ID')}.` : ''}`,
        data: { resolutionId, meetingId: res.meetingId },
      }).catch(() => undefined);
    }
    return updated;
  }

  /** Satu anggota satu suara — unik secara skema; suara tidak pernah dapat diubah. */
  async vote(userId: string, resolutionId: string, choice: string) {
    if (!validateVoteChoice(choice)) {
      throw new BadRequestException('Pilihan suara tidak valid. Pilih: SETUJU, TOLAK, atau ABSTAIN.');
    }
    const member = await this.memberOf(userId);
    if (!member) throw new ForbiddenException('Anda bukan anggota koperasi.');
    const res = await this.prisma.coopResolution.findUnique({ where: { id: resolutionId } });
    if (!res) throw new NotFoundException('Resolusi tidak ditemukan.');
    const gate = canCastVote({
      resolutionStatus: res.status as never,
      memberStatus: member.status as never,
      votingClosesAt: res.votingClosesAt,
      now: new Date(),
    });
    if (!gate.ok) throw new ForbiddenException(gate.error);

    try {
      const v = await this.prisma.coopVote.create({
        data: { resolutionId, memberId: member.id, choice },
      });
      await this.event(userId, 'VOTE', { resolutionId, memberId: member.id });
      return v;
    } catch (e) {
      // balapan dua klik — kendala unik skema yang menang
      if ((e as { code?: string }).code === 'P2002') {
        throw new BadRequestException('Suara Anda sudah tercatat — satu anggota satu suara, dan suara tidak dapat diubah.');
      }
      throw e;
    }
  }

  async closeResolution(actorId: string, resolutionId: string) {
    const res = await this.prisma.coopResolution.findUnique({
      where: { id: resolutionId },
      include: { votes: { select: { choice: true } } },
    });
    if (!res) throw new NotFoundException('Resolusi tidak ditemukan.');
    if (res.status !== 'DIBUKA') throw new BadRequestException('Resolusi tidak sedang dibuka.');
    const tally = tallyVotes(res.votes.map((v) => v.choice as VoteChoice));
    const { outcome, summary } = resolutionOutcome(tally);
    const updated = await this.prisma.coopResolution.update({
      where: { id: resolutionId },
      data: { status: 'DITUTUP', outcome, closedAt: new Date() },
    });
    await this.event(actorId, 'RESOLUTION_CLOSE', { resolutionId, outcome, summary });
    return { ...updated, tally, summary };
  }

  // ─── KP-07: Register peran ───

  /** Register lengkap semua periode — transparan bagi anggota. */
  async listRoles() {
    const roles = await this.prisma.coopRole.findMany({
      orderBy: [{ role: 'asc' }, { periodStart: 'desc' }],
      include: { member: { include: { user: { select: { id: true, name: true } } } } },
    });
    return roles.map((r) => ({
      id: r.id, role: r.role, periodStart: r.periodStart, periodEnd: r.periodEnd,
      skUrl: r.skUrl, createdAt: r.createdAt,
      memberId: r.memberId, memberNo: r.member.memberNo, name: r.member.user.name,
      active: r.periodEnd === null,
    }));
  }

  async appoint(actorId: string, input: {
    memberId: string; role: string; periodStart?: Date; skUrl?: string | null;
  }) {
    if (!COOP_ROLES.includes(input.role as never)) {
      throw new BadRequestException(`Peran tidak dikenal. Pilih: ${COOP_ROLES.join(', ')}.`);
    }
    const role = input.role as CoopRoleKind;
    const member = await this.prisma.coopMember.findUnique({ where: { id: input.memberId } });
    if (!member) throw new NotFoundException('Anggota tidak ditemukan.');
    if (member.status !== 'ANGGOTA') {
      throw new BadRequestException('Hanya anggota berstatus ANGGOTA yang dapat memegang peran.');
    }
    // rangkap jabatan terlarang — independensi
    const mine = await this.prisma.coopRole.findMany({
      where: { memberId: member.id, periodEnd: null }, select: { role: true },
    });
    const conflict = roleConflict(mine.map((r) => r.role as CoopRoleKind), role);
    if (conflict) throw new BadRequestException(conflict);
    // jabatan tunggal: KETUA/SEKRETARIS/BENDAHARA hanya satu pemegang aktif
    if (SINGLE_HOLDER_ROLES.includes(role)) {
      const holder = await this.prisma.coopRole.findFirst({
        where: { role, periodEnd: null },
      });
      if (holder) {
        throw new BadRequestException(
          `Peran ${role} masih dipegang orang lain — akhiri periode yang sedang menjabat lebih dulu. Koperasi tidak mengenal jabatan ganda.`,
        );
      }
    }
    const rec = await this.prisma.coopRole.create({
      data: {
        memberId: member.id,
        role,
        periodStart: input.periodStart ?? new Date(),
        skUrl: input.skUrl ?? null,
      },
    });
    await this.event(actorId, 'ROLE_APPOINT', { roleId: rec.id, role, memberId: member.id });
    await this.notification.create({
      userId: member.userId,
      type: 'SYSTEM' as never,
      title: `Anda ditetapkan sebagai ${role.toLowerCase()} koperasi`,
      message: 'Amanah ini tercatat di register peran yang transparan bagi seluruh anggota. Semoga dilaksanakan dengan jujur.',
      data: { roleId: rec.id },
    }).catch(() => undefined);
    return rec;
  }

  /** Mengakhiri periode — riwayat tidak pernah dihapus, hanya ditutup. */
  async endRole(actorId: string, roleId: string, note?: string) {
    const role = await this.prisma.coopRole.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundException('Peran tidak ditemukan.');
    if (role.periodEnd) throw new BadRequestException('Periode ini sudah berakhir — riwayat tidak dapat diubah.');
    const updated = await this.prisma.coopRole.update({
      where: { id: roleId }, data: { periodEnd: new Date() },
    });
    await this.event(actorId, 'ROLE_END', { roleId, role: role.role, note: note?.trim() || null });
    return updated;
  }

  // ─── KP-07: Veto Majelis Pelindung ───

  async listVetoes() {
    const rows = await this.prisma.coopVeto.findMany({
      orderBy: { createdAt: 'desc' },
      include: { member: { include: { user: { select: { name: true } } } } },
      take: 200,
    });
    return rows.map((v) => ({
      id: v.id, subjectKind: v.subjectKind, subjectLabel: v.subjectLabel,
      reason: v.reason, createdAt: v.createdAt,
      by: v.member.user.name, memberNo: v.member.memberNo,
    }));
  }

  /** Veto tertulis — hanya pemegang CoopRole PELINDUNG aktif. Permanen: tanpa edit/hapus. */
  async veto(userId: string, input: {
    subjectKind: string; subjectId?: string; subjectLabel: string; reason: string;
  }) {
    const member = await this.memberOf(userId);
    if (!member) throw new ForbiddenException('Anda bukan anggota koperasi.');
    const pelindung = await this.prisma.coopRole.findFirst({
      where: { memberId: member.id, role: 'PELINDUNG', periodEnd: null },
    });
    if (!pelindung) {
      throw new ForbiddenException('Veto adalah hak Majelis Pelindung — Anda tidak memegang peran itu saat ini.');
    }
    const check = validateVeto(input.reason ?? '', input.subjectLabel ?? '');
    if (!check.ok) throw new BadRequestException(check.error);
    const kinds = ['RESOLUTION', 'DISTRIBUSI', 'AKAD', 'PERAN', 'LAINNYA'];
    if (!kinds.includes(input.subjectKind)) {
      throw new BadRequestException(`Jenis subjek tidak dikenal. Pilih: ${kinds.join(', ')}.`);
    }
    const rec = await this.prisma.coopVeto.create({
      data: {
        memberId: member.id,
        roleId: pelindung.id,
        subjectKind: input.subjectKind,
        subjectId: input.subjectId?.trim() || null,
        subjectLabel: input.subjectLabel.trim(),
        reason: input.reason.trim(),
      },
    });
    await this.event(userId, 'VETO', {
      vetoId: rec.id, subjectKind: input.subjectKind, subjectLabel: input.subjectLabel.trim(),
    });
    // seluruh pengurus wajib tahu — veto bukan bisikan
    const pengurus = await this.prisma.coopRole.findMany({
      where: { role: { in: PENGURUS_ROLES as string[] }, periodEnd: null },
      include: { member: true },
    });
    for (const p of pengurus) {
      await this.notification.create({
        userId: p.member.userId,
        type: 'SYSTEM' as never,
        title: 'Majelis Pelindung mengajukan veto',
        message: `"${input.subjectLabel.trim()}" — ${input.reason.trim().slice(0, 200)}. Tercatat permanen di register veto.`,
        data: { vetoId: rec.id },
      }).catch(() => undefined);
    }
    return rec;
  }
}
