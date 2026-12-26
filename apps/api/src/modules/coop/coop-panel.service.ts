import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { buildPohonUsaha, buildPohonPublik, PohonNode } from './coop-pohon.util';
import { PENGURUS_ROLES } from './coop-rules.util';

/**
 * KP-13 — Pohon Keluarga Usaha: transparansi hidup yang dihitung murni dari
 * register. Angka sensitif (nominal rupiah) hanya untuk pengurus/pengawas/admin;
 * versi publik tidak memuat nominal sama sekali.
 *
 * KP-14 — Panel pengurus: angka dasbor dan ekspor CSV pembukuan untuk akuntan.
 * Angka dihitung langsung dari buku — bukan tabel ringkasan terpisah yang
 * bisa menyimpang.
 */
@Injectable()
export class CoopPanelService {
  constructor(private prisma: PrismaService) {}

  private async pohonInput() {
    const roles = await this.prisma.coopRole.findMany({
      where: { periodEnd: null },
      include: { member: { include: { user: { select: { name: true } } } } },
    });
    const peran = (r: string) =>
      roles.filter((x) => x.role === r).map((x) => ({ name: x.member.user.name }));

    const grup = await this.prisma.coopMember.groupBy({
      by: ['roleGroup'],
      where: { status: 'ANGGOTA' },
      _count: { _all: true },
    });

    const units = await this.prisma.coopUnit.findMany({
      select: {
        id: true, name: true, status: true,
        participations: { where: { status: 'AKTIF' }, select: { id: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return {
      pelindung: peran('PELINDUNG'),
      pengurus: roles.filter((x) => PENGURUS_ROLES.includes(x.role as never)).map((x) => ({ name: x.member.user.name })),
      pengawas: peran('PENGAWAS'),
      grupAnggota: grup.map((g) => ({ roleGroup: g.roleGroup, count: g._count._all })),
      units: units.map((u) => ({
        id: u.id, name: u.name, status: u.status, jumlahPenyerta: u.participations.length,
      })),
    };
  }

  private async angkaSensitif() {
    const entries = await this.prisma.coopSavingEntry.findMany({
      where: { status: 'DIKONFIRMASI' },
      select: { direction: true, amount: true },
    });
    let totalSimpanan = 0;
    for (const e of entries) {
      totalSimpanan += e.direction === 'SETOR' ? Number(e.amount) : -Number(e.amount);
    }
    const parts = await this.prisma.coopParticipation.findMany({
      where: { status: 'AKTIF' }, select: { amount: true },
    });
    const totalPenyertaan = parts.reduce((s, p) => s + Number(p.amount), 0);
    const tahun = String(new Date().getFullYear());
    const shuRows = await this.prisma.coopDistribution.findMany({
      where: { kind: 'SHU', period: tahun }, select: { amount: true },
    });
    const shuTahunBerjalan = shuRows.reduce((s, r) => s + Number(r.amount), 0);
    return { totalSimpanan, totalPenyertaan, shuTahunBerjalan };
  }

  /** Pohon untuk anggota: nominal hanya bila penonton pengurus/pengawas/admin. */
  async pohonUntukMember(berhak: boolean): Promise<PohonNode> {
    const input = await this.pohonInput();
    const sensitif = berhak ? await this.angkaSensitif() : undefined;
    return buildPohonUsaha({ ...input, sensitif, berhak });
  }

  /** Versi publik tanpa nominal — bahkan tanpa nama orang per orang. */
  async pohonPublik(): Promise<PohonNode> {
    const input = await this.pohonInput();
    return buildPohonPublik({
      ...input,
      pelindung: input.pelindung.map(() => ({ name: '' })),
      pengurus: input.pengurus.map(() => ({ name: '' })),
      pengawas: input.pengawas.map(() => ({ name: '' })),
    });
  }

  /** KP-14 — dasbor pengurus. Semua angka dihitung langsung dari buku. */
  async dashboard() {
    const now = new Date();
    const bulanIni = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const [
      menungguPersetujuan, entriMenunggu, anggotaAktif,
      meetings, units, simpananPerJenis,
    ] = await Promise.all([
      this.prisma.coopMember.count({ where: { status: 'CALON' } }),
      this.prisma.coopSavingEntry.count({ where: { status: 'MENUNGGU' } }),
      this.prisma.coopMember.findMany({
        where: { status: 'ANGGOTA' },
        select: { id: true, memberNo: true, joinedAt: true, user: { select: { name: true } } },
      }),
      this.prisma.coopMeeting.findMany({
        where: { status: { in: ['DIJADWALKAN', 'BERLANGSUNG'] } },
        orderBy: { scheduledAt: 'asc' },
        take: 5,
        select: { id: true, title: true, kind: true, scheduledAt: true, status: true },
      }),
      this.prisma.coopUnit.findMany({
        select: {
          id: true, name: true, status: true,
          profitReports: { select: { period: true, amount: true }, orderBy: { createdAt: 'desc' }, take: 4 },
          participations: { where: { status: 'AKTIF' }, select: { amount: true } },
        },
      }),
      this.prisma.coopSavingEntry.findMany({
        where: { status: 'DIKONFIRMASI' },
        select: { kind: true, direction: true, amount: true },
      }),
    ]);

    // Tunggakan wajib: anggota aktif yang belum punya wajib terkonfirmasi bulan ini.
    // Anggota yang baru bergabung bulan ini tidak dianggap menunggak.
    const wajibBulanIni = await this.prisma.coopSavingEntry.findMany({
      where: { kind: 'WAJIB', status: 'DIKONFIRMASI', period: bulanIni },
      select: { memberId: true },
    });
    const sudahSetor = new Set(wajibBulanIni.map((w) => w.memberId));
    const awalBulan = new Date(now.getFullYear(), now.getMonth(), 1);
    const tunggakan = anggotaAktif
      .filter((m) => !sudahSetor.has(m.id) && (m.joinedAt ?? now) < awalBulan)
      .map((m) => ({ memberId: m.id, memberNo: m.memberNo, name: m.user.name }));

    const saldo: Record<string, number> = { POKOK: 0, WAJIB: 0, SUKARELA: 0 };
    for (const e of simpananPerJenis) {
      if (!(e.kind in saldo)) continue;
      saldo[e.kind] += e.direction === 'SETOR' ? Number(e.amount) : -Number(e.amount);
    }

    return {
      bulanIni,
      menungguPersetujuan,
      entriMenunggu,
      jumlahAnggotaAktif: anggotaAktif.length,
      tunggakanWajib: { count: tunggakan.length, members: tunggakan.slice(0, 20) },
      agenda: meetings.map((m) => ({
        id: m.id, title: m.title, kind: m.kind, scheduledAt: m.scheduledAt, status: m.status,
      })),
      perUnit: units.map((u) => ({
        id: u.id, name: u.name, status: u.status,
        penyertaanAktif: u.participations.reduce((s, p) => s + Number(p.amount), 0),
        laporanTerakhir: u.profitReports.map((r) => ({ period: r.period, amount: Number(r.amount) })),
      })),
      saldoSimpanan: saldo,
    };
  }

  /** Ekspor CSV pembukuan simpanan untuk akuntan/konsultan — lolos dari Excel. */
  async exportSavingsCsv(): Promise<string> {
    const rows = await this.prisma.coopSavingEntry.findMany({
      orderBy: { createdAt: 'asc' },
      include: { member: { select: { memberNo: true, user: { select: { name: true } } } } },
    });
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = ['tanggal,nomor_anggota,nama,jenis,arah,jumlah,status,periode,catatan'];
    for (const r of rows) {
      lines.push([
        r.createdAt.toISOString(), r.member.memberNo ?? '', r.member.user.name,
        r.kind, r.direction, Number(r.amount).toFixed(2), r.status, r.period ?? '', r.note ?? '',
      ].map(esc).join(','));
    }
    return lines.join('\n') + '\n';
  }

  /** Ekspor CSV distribusi (SHU + bagi hasil). */
  async exportDistributionsCsv(): Promise<string> {
    const rows = await this.prisma.coopDistribution.findMany({
      orderBy: { createdAt: 'asc' },
    });
    const members = await this.prisma.coopMember.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.memberId))] } },
      select: { id: true, memberNo: true, user: { select: { name: true } } },
    });
    const byMember = new Map(members.map((m) => [m.id, m]));
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = ['tanggal,nomor_anggota,nama,jenis,periode,jumlah,dikonfirmasi_penerima,catatan'];
    for (const r of rows) {
      lines.push([
        r.createdAt.toISOString(), byMember.get(r.memberId)?.memberNo ?? '', byMember.get(r.memberId)?.user.name ?? '',
        r.kind, r.period, Number(r.amount).toFixed(2), r.confirmedAt ? 'ya' : 'belum', r.note ?? '',
      ].map(esc).join(','));
    }
    return lines.join('\n') + '\n';
  }
}
