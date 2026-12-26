import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger,
} from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import {
  computeShu, computeProfitDistribution, validateProfitReport, validateShuParams,
  DEFAULT_SHU_PARAMS, type ShuParams,
} from './coop-shu.util';
import { PENGURUS_ROLES } from './coop-rules.util';

/**
 * KP-10/11 — Pembagian SHU tahunan & distribusi bagi hasil anak usaha.
 *
 * Pagar yang dijaga di sini, bukan sekadar di dokumen:
 *  - Satu pembagian SHU per tahun buku (unique year) — diputuskan RAT,
 *    bukan diulang-ulang sampai hasilnya disukai.
 *  - Perhitungan murni dari snapshot yang dibekukan dalam catatan run —
 *    siapa pun dapat menghitung ulang dan memperoleh angka yang sama persis.
 *  - Total yang dibagikan tidak pernah melebihi SHU yang diputuskan.
 *  - Distribusi adalah pencatatan: uang berpindah di rekening resmi koperasi
 *    di luar aplikasi; baru dianggap tuntas setelah penerima mengonfirmasi
 *    (dua pihak: pengurus mencatat, anggota membenarkan).
 */
@Injectable()
export class CoopShuService {
  private readonly logger = new Logger(CoopShuService.name);

  constructor(
    private prisma: PrismaService,
    private notification: NotificationService,
  ) {}

  private async event(actorId: string | null, kind: string, data: Record<string, unknown>) {
    await this.prisma.coopEvent.create({ data: { actorId, kind, data: data as never } })
      .catch((e) => this.logger.warn(`event ${kind} gagal dicatat: ${e.message}`));
  }

  private async assertPengurus(userId: string) {
    const userRoles = await this.prisma.userRole.findMany({ where: { userId }, include: { role: true } });
    if (userRoles.some((ur) => ['admin', 'super_admin'].includes(ur.role.name))) return; // interim
    const member = await this.prisma.coopMember.findUnique({ where: { userId } });
    if (!member || member.status !== 'ANGGOTA') {
      throw new ForbiddenException('Hanya pengurus koperasi yang dapat melakukan tindakan ini.');
    }
    const roles = await this.prisma.coopRole.findMany({ where: { memberId: member.id, periodEnd: null } });
    if (!roles.some((r) => PENGURUS_ROLES.includes(r.role as never))) {
      throw new ForbiddenException('Hanya pengurus koperasi yang dapat melakukan tindakan ini.');
    }
  }

  private async shuParams(): Promise<ShuParams> {
    const s = await this.prisma.coopSetting.findUnique({ where: { id: 'main' } });
    const stored = (s?.shuParams ?? null) as Partial<ShuParams> | null;
    const v = validateShuParams(stored ?? {});
    return v.params ?? DEFAULT_SHU_PARAMS;
  }

  /** Masukan per anggota dari pembukuan — inilah yang dibekukan dalam snapshot. */
  private async gatherShuInputs(year: number) {
    const members = await this.prisma.coopMember.findMany({
      where: { status: { in: ['ANGGOTA', 'WAFAT'] } }, // wafat dalam tahun buku tetap berhak — hak tidak hilang diam-diam
      select: { id: true, memberNo: true },
    });
    const start = new Date(Date.UTC(year, 0, 1));
    const end = new Date(Date.UTC(year + 1, 0, 1));
    const entries = await this.prisma.coopSavingEntry.findMany({
      where: { status: 'DIKONFIRMASI', memberId: { in: members.map((m) => m.id) } },
      select: { memberId: true, kind: true, direction: true, amount: true, confirmedAt: true, createdAt: true },
    });
    return members.map((m) => {
      const mine = entries.filter((e) => e.memberId === m.id);
      // Jasa modal: saldo pokok + wajib (setor - tarik, walau tarik pokok/wajib mustahil bagi anggota)
      const modal = mine
        .filter((e) => e.kind !== 'SUKARELA')
        .reduce((s, e) => s + (e.direction === 'SETOR' ? Number(e.amount) : -Number(e.amount)), 0);
      // Jasa anggota: aktivitas ekonomi anggota dalam tahun buku — total setoran
      // terkonfirmasi tahun itu (ukuran partisipasi yang tercatat; rumus AD dapat
      // menggantinya kelak tanpa mengubah mesin).
      const usaha = mine
        .filter((e) => {
          const at = e.confirmedAt ?? e.createdAt;
          return e.direction === 'SETOR' && at >= start && at < end;
        })
        .reduce((s, e) => s + Number(e.amount), 0);
      return { memberId: m.id, memberNo: m.memberNo, modal: Math.max(0, modal), usaha };
    });
  }

  /** Pratinjau pembagian — tanpa menulis apa pun. */
  async previewShu(actorId: string, year: number, totalShu: number) {
    await this.assertPengurus(actorId);
    if (!(totalShu > 0)) throw new BadRequestException('SHU yang dibagikan harus lebih dari nol.');
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new BadRequestException('Tahun buku tidak valid.');
    const params = await this.shuParams();
    const inputs = await this.gatherShuInputs(year);
    const result = computeShu(totalShu, params, inputs);
    return {
      year, totalShu, params,
      inputs: inputs.map((i) => ({ ...i })),
      ...result,
      sudahAda: !!(await this.prisma.coopShuRun.findUnique({ where: { year } })),
    };
  }

  /** Bagikan SHU — satu kali per tahun buku; snapshot dibekukan untuk audit ulang. */
  async distributeShu(actorId: string, year: number, totalShu: number, note?: string) {
    await this.assertPengurus(actorId);
    if (!note?.trim() || note.trim().length < 20) {
      throw new BadRequestException('Pembagian SHU wajib merujuk keputusan RAT-nya secara tertulis (minimal 20 huruf) — ini uang anggota.');
    }
    if (!(totalShu > 0)) throw new BadRequestException('SHU yang dibagikan harus lebih dari nol.');
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new BadRequestException('Tahun buku tidak valid.');

    const params = await this.shuParams();
    const inputs = await this.gatherShuInputs(year);
    const result = computeShu(totalShu, params, inputs);
    if (result.distribusi.length === 0) {
      throw new BadRequestException('Tidak ada anggota berjasa tahun buku ini — periksa pembukuan sebelum membagikan.');
    }

    const run = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.coopShuRun.findUnique({ where: { year } });
      if (existing) {
        throw new BadRequestException(
          `SHU tahun buku ${year} sudah dibagikan — satu pembagian per tahun. Kekeliruan diselesaikan lewat koreksi tercatat, bukan pembagian ulang diam-diam.`,
        );
      }
      const created = await tx.coopShuRun.create({
        data: {
          year,
          totalShu,
          params: params as never,
          snapshot: inputs as never,
          distributed: result.totalDibagikan,
          note: note.trim(),
          createdById: actorId,
        },
      });
      for (const d of result.distribusi) {
        await tx.coopDistribution.create({
          data: {
            memberId: d.memberId,
            unitId: null,
            kind: 'SHU',
            period: String(year),
            amount: d.total,
            shuRunId: created.id,
            note: `Jasa modal Rp ${d.jasaModal.toLocaleString('id-ID')} + jasa anggota Rp ${d.jasaAnggota.toLocaleString('id-ID')}`,
          },
        });
      }
      return created;
    });

    await this.event(actorId, 'SHU', { action: 'DISTRIBUTE', year, totalShu, distributed: result.totalDibagikan, runId: run.id });
    const memberRows = await this.prisma.coopMember.findMany({
      where: { id: { in: result.distribusi.map((d) => d.memberId) } },
      select: { userId: true },
    });
    for (const m of memberRows) {
      const d = result.distribusi[memberRows.indexOf(m)];
      await this.notification.create({
        userId: m.userId, type: 'SYSTEM' as never, title: `SHU tahun buku ${year}`,
        message: `Bagian SHU Anda tahun buku ${year} tercatat: Rp ${d.total.toLocaleString('id-ID')}. Mohon konfirmasi setelah dana benar-benar Anda terima di luar aplikasi.`,
        data: { link: '/koperasi' },
      }).catch(() => undefined);
    }
    return { runId: run.id, distributed: result.totalDibagikan, recipients: result.distribusi.length };
  }

  /** Parameter rumus SHU — dapat diatur pengurus, bukan hardcode; perubahan tercatat. */
  async updateShuParams(actorId: string, patch: Partial<ShuParams>) {
    await this.assertPengurus(actorId);
    const current = await this.shuParams();
    const v = validateShuParams({ ...current, ...patch });
    if (!v.ok) throw new BadRequestException(v.error);
    await this.prisma.coopSetting.upsert({
      where: { id: 'main' },
      create: { id: 'main', shuParams: v.params as never },
      update: { shuParams: v.params as never },
    });
    await this.event(actorId, 'SHU', { action: 'PARAMS', params: v.params });
    return { ok: true, params: v.params };
  }

  async listShu(userId: string) {
    const member = await this.prisma.coopMember.findUnique({ where: { userId } });
    const runs = await this.prisma.coopShuRun.findMany({
      orderBy: { year: 'desc' },
      include: {
        distributions: {
          select: { id: true, memberId: true, amount: true, confirmedAt: true, note: true },
        },
      },
      take: 20,
    });
    return {
      params: await this.shuParams(),
      runs: runs.map((r) => ({
        id: r.id,
        year: r.year,
        totalShu: Number(r.totalShu),
        distributed: Number(r.distributed),
        note: r.note,
        createdAt: r.createdAt,
        recipients: r.distributions.length,
        confirmedCount: r.distributions.filter((d) => d.confirmedAt).length,
        saya: member
          ? (() => {
              const mine = r.distributions.find((d) => d.memberId === member.id);
              return mine ? { amount: Number(mine.amount), confirmed: !!mine.confirmedAt, distributionId: mine.id, note: mine.note } : null;
            })()
          : null,
      })),
    };
  }

  /** KP-11 — Laporan hasil unit → distribusi bagi hasil per penyerta aktif. */
  async reportUnitProfit(actorId: string, unitId: string, input: {
    period: string; amount: number; note: string; proofUrl?: string;
  }) {
    await this.assertPengurus(actorId);
    const unit = await this.prisma.coopUnit.findUnique({ where: { id: unitId } });
    if (!unit) throw new NotFoundException('Unit usaha tidak ditemukan.');
    const v = validateProfitReport(input);
    if (!v.ok) throw new BadRequestException(v.error);

    const created = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.coopUnitProfitReport.findUnique({
        where: { unitId_period: { unitId, period: input.period.trim() } },
      });
      if (existing) {
        throw new BadRequestException(`Hasil periode ${input.period} unit ini sudah dilaporkan — satu laporan per periode. Koreksi lewat catatan baru, bukan menimpa riwayat.`);
      }
      const penyerta = await tx.coopParticipation.findMany({
        where: { unitId, status: 'AKTIF' },
        select: { memberId: true, nisbahPercent: true },
      });
      if (penyerta.length === 0) {
        throw new BadRequestException('Unit ini belum memiliki penyerta aktif — tidak ada yang berhak menerima bagi hasil.');
      }
      const report = await tx.coopUnitProfitReport.create({
        data: {
          unitId,
          period: input.period.trim(),
          amount: input.amount,
          note: input.note.trim(),
          proofUrl: input.proofUrl || null,
          createdById: actorId,
        },
      });
      const shares = computeProfitDistribution(
        Number(input.amount),
        penyerta.map((p) => ({ memberId: p.memberId, nisbahPercent: Number(p.nisbahPercent) })),
      );
      for (const s of shares) {
        const p = penyerta.find((x) => x.memberId === s.memberId)!;
        await tx.coopDistribution.create({
          data: {
            memberId: s.memberId,
            unitId,
            kind: 'BAGI_HASIL',
            period: input.period.trim(),
            amount: s.amount,
            profitReportId: report.id,
            note: `Bagi hasil ${p.nisbahPercent}% dari hasil periode ${input.period.trim()} unit «${unit.name}»`,
          },
        });
      }
      return { report, shares };
    });

    await this.event(actorId, 'SHU', {
      action: 'PROFIT_REPORT', unitId, period: input.period, amount: input.amount,
      recipients: created.shares.length,
    });
    const members = await this.prisma.coopMember.findMany({
      where: { id: { in: created.shares.map((s) => s.memberId) } },
      select: { id: true, userId: true },
    });
    for (const m of members) {
      const s = created.shares.find((x) => x.memberId === m.id)!;
      await this.notification.create({
        userId: m.userId, type: 'SYSTEM' as never, title: 'Bagi hasil penyertaan',
        message: `Bagian bagi hasil Anda dari unit «${unit.name}» periode ${input.period}: Rp ${s.amount.toLocaleString('id-ID')}. Mohon konfirmasi setelah dana benar-benar Anda terima.`,
        data: { link: '/koperasi' },
      }).catch(() => undefined);
    }
    return { reportId: created.report.id, recipients: created.shares.length };
  }

  /** Konfirmasi penerima — mata kedua. Distribusi baru tuntas setelah yang berhak membenarkan. */
  async confirmDistribution(userId: string, distributionId: string) {
    const member = await this.prisma.coopMember.findUnique({ where: { userId } });
    if (!member) throw new ForbiddenException('Hanya anggota koperasi.');
    const dist = await this.prisma.coopDistribution.findUnique({ where: { id: distributionId } });
    if (!dist) throw new NotFoundException('Distribusi tidak ditemukan.');
    if (dist.memberId !== member.id) {
      throw new ForbiddenException('Hanya penerima yang berhak mengonfirmasi bagiannya — bukan orang lain, bukan pengurus.');
    }
    if (dist.confirmedAt) throw new BadRequestException('Distribusi ini sudah Anda konfirmasi.');
    await this.prisma.coopDistribution.update({
      where: { id: distributionId },
      data: { confirmedAt: new Date(), confirmedById: userId },
    });
    await this.event(userId, 'SHU', { action: 'CONFIRM', distributionId, kind: dist.kind, period: dist.period });
    return { ok: true };
  }

  /** Daftar distribusi saya — buku pribadi anggota. */
  async myDistributions(userId: string) {
    const member = await this.prisma.coopMember.findUnique({ where: { userId } });
    if (!member) return [];
    const rows = await this.prisma.coopDistribution.findMany({
      where: { memberId: member.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { profitReport: { select: { unitId: true } } },
    });
    const unitIds = rows.map((r) => r.unitId).filter(Boolean) as string[];
    const units = unitIds.length
      ? await this.prisma.coopUnit.findMany({ where: { id: { in: unitIds } }, select: { id: true, name: true } })
      : [];
    const uname = new Map(units.map((u) => [u.id, u.name]));
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      period: r.period,
      amount: Number(r.amount),
      unitName: r.unitId ? uname.get(r.unitId) ?? null : null,
      note: r.note,
      confirmedAt: r.confirmedAt,
      createdAt: r.createdAt,
    }));
  }
}
