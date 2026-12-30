import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { fitGeoref } from './georef.util';

/**
 * PS-18f/g/h — pemetaan kijing/plot di atas blueprint persemayaman.
 *
 * Kejujuran model yang dijaga:
 * - Satu plot dapat memuat BANYAK makam (kijing keluarga/kijing susun — umum
 *   di Jawa). Tidak ada constraint unik yang menyangkal kenyataan ini.
 * - Poligon disimpan dalam piksel blueprint; koordinat bumi dihitung saat
 *   dibaca dengan georef terkini — penyempurnaan titik kontrol memperbaiki
 *   semua posisi sekaligus.
 * - Identitas plot tidak pernah ditetapkan sepihak: usulan memerlukan
 *   konfirmasi pihak kedua independen; konflik menolak menimpa (409).
 */

const ADMIN_ROLES = ['admin', 'super_admin'];

interface Actor {
  userId: string;
  roles: string[];
}

type Pixel = [number, number];

@Injectable()
export class CemeteryPlotService {
  constructor(private readonly prisma: PrismaService) {}

  private isAdmin(actor: Actor): boolean {
    return actor.roles.some((r) => ADMIN_ROLES.includes(r));
  }

  private async assertCurator(actor: Actor, areaId: string) {
    const area = await this.prisma.cemeteryArea.findUnique({ where: { id: areaId } });
    if (!area) throw new NotFoundException('Area tidak ditemukan');
    if (!this.isAdmin(actor) && area.proposedById !== actor.userId) {
      throw new ForbiddenException('Hanya pengusul dan peninjau yang dapat memetakan plot');
    }
    return area;
  }

  private validatePolygon(polygon: unknown, width: number, height: number): Pixel[] {
    if (!Array.isArray(polygon) || polygon.length < 3 || polygon.length > 50) {
      throw new BadRequestException('Poligon berupa 3–50 titik');
    }
    for (const pt of polygon) {
      if (!Array.isArray(pt) || pt.length !== 2 || typeof pt[0] !== 'number' || typeof pt[1] !== 'number') {
        throw new BadRequestException('Titik poligon harus [px, py] angka');
      }
      if (pt[0] < 0 || pt[0] > width || pt[1] < 0 || pt[1] > height) {
        throw new BadRequestException('Titik poligon di luar batas blueprint');
      }
    }
    // Luas shoelace — poligon degenerate (garis/titik) tidak bermakna sebagai kijing.
    let area2 = 0;
    for (let i = 0; i < polygon.length; i++) {
      const [x1, y1] = polygon[i];
      const [x2, y2] = polygon[(i + 1) % polygon.length];
      area2 += x1 * y2 - x2 * y1;
    }
    if (Math.abs(area2) / 2 < 4) {
      throw new BadRequestException('Poligon terlalu kecil/degenerate untuk sebuah kijing');
    }
    return polygon as Pixel[];
  }

  /** PS-18f — gambar plot baru. Wajib ada blueprint (ruang pikselnya). */
  async create(actor: Actor, areaId: string, dto: { polygon: Pixel[]; label?: string }) {
    const area = await this.assertCurator(actor, areaId);
    if (!area.blueprintWidth || !area.blueprintHeight) {
      throw new BadRequestException('Area belum punya blueprint — tetapkan lebih dulu');
    }
    const polygon = this.validatePolygon(dto.polygon, area.blueprintWidth, area.blueprintHeight);
    return this.prisma.cemeteryPlot.create({
      data: {
        areaId,
        polygon: polygon as never,
        label: dto.label?.trim() || null,
        createdById: actor.userId,
      },
    });
  }

  /** Daftar plot + posisi bumi bila georef tersedia. */
  async list(actor: Actor, areaId: string) {
    // visibilitas mengikuti area: siapa pun yang dapat membaca area dapat membaca plotnya
    const area = await this.prisma.cemeteryArea.findUnique({ where: { id: areaId } });
    if (!area) throw new NotFoundException('Area tidak ditemukan');
    const involved = this.isAdmin(actor) || area.proposedById === actor.userId;
    if (area.status !== 'VERIFIED' && !involved) throw new NotFoundException('Area tidak ditemukan');

    const plots = await this.prisma.cemeteryPlot.findMany({
      where: { areaId },
      orderBy: { createdAt: 'asc' },
      include: {
        burials: { select: { id: true, personId: true } },
        identifications: {
          where: { status: 'PENDING' },
          select: { id: true, burialId: true, proposedById: true, note: true, createdAt: true },
        },
      },
    });

    // konversi ke bumi bila georef ada — kebenaran tetap piksel
    const g = area.georef as { points?: { px: number; py: number; lat: number; lng: number }[] } | null;
    const fit = g?.points?.length ? fitGeoref(g.points) : null;
    return plots.map((pl) => {
      const polygon = pl.polygon as Pixel[];
      const geoPolygon = fit ? polygon.map(([px, py]) => fit.pixelToGeo(px, py)) : null;
      const centerPx = polygon.reduce((s, p) => [s[0] + p[0] / polygon.length, s[1] + p[1] / polygon.length], [0, 0]);
      return {
        ...pl,
        geoPolygon,
        center: fit ? fit.pixelToGeo(centerPx[0], centerPx[1]) : null,
      };
    });
  }

  async update(actor: Actor, plotId: string, dto: { polygon?: Pixel[]; label?: string | null }) {
    const plot = await this.prisma.cemeteryPlot.findUnique({ where: { id: plotId }, include: { area: true } });
    if (!plot) throw new NotFoundException('Plot tidak ditemukan');
    await this.assertCurator(actor, plot.areaId);
    const data: Record<string, unknown> = {};
    if (dto.polygon !== undefined) {
      if (!plot.area.blueprintWidth || !plot.area.blueprintHeight) throw new BadRequestException('Blueprint tidak tersedia');
      data.polygon = this.validatePolygon(dto.polygon, plot.area.blueprintWidth, plot.area.blueprintHeight) as never;
    }
    if (dto.label !== undefined) data.label = dto.label?.trim() || null;
    return this.prisma.cemeteryPlot.update({ where: { id: plotId }, data });
  }

  /** Hapus plot — tautan makam lepas otomatis (SET NULL), tidak ada data makam hilang. */
  async remove(actor: Actor, plotId: string) {
    const plot = await this.prisma.cemeteryPlot.findUnique({ where: { id: plotId } });
    if (!plot) throw new NotFoundException('Plot tidak ditemukan');
    await this.assertCurator(actor, plot.areaId);
    return this.prisma.cemeteryPlot.delete({ where: { id: plotId } });
  }

  /**
   * PS-18h — usulkan identitas plot: «plot ini makam X». Siapa pun boleh
   * mengusulkan; kebenaran diputuskan konfirmasi pihak kedua.
   */
  async proposeIdentification(actor: Actor, plotId: string, burialId: string, note?: string) {
    const plot = await this.prisma.cemeteryPlot.findUnique({ where: { id: plotId } });
    if (!plot) throw new NotFoundException('Plot tidak ditemukan');
    const burial = await this.prisma.burial.findUnique({ where: { id: burialId } });
    if (!burial) throw new BadRequestException('Data makam tidak ditemukan');
    // usulan duplikat persis tidak berguna — tapi usulan berbeda dibiarkan tercatat (audit sengketa)
    const dup = await this.prisma.plotIdentification.findFirst({
      where: { plotId, burialId, status: 'PENDING' },
    });
    if (dup) throw new ConflictException('Usulan yang sama sudah menunggu konfirmasi');
    return this.prisma.plotIdentification.create({
      data: { plotId, burialId, note: note?.trim() || null, proposedById: actor.userId },
    });
  }

  /**
   * Konfirmasi/tolak usulan identitas.
   * - Konfirmator harus pihak KEDUA (bukan pengusul) — peninjau sekalipun
   *   tidak dapat mengonfirmasi usulannya sendiri.
   * - Makam yang sudah tertaut ke plot lain menolak ditimpa (409) — sengketa
   *   harus diselesaikan manusia, bukan mesin.
   * - Sukses mengonfirmasi menautkan makam ke plot, menjadikan plot IDENTIFIED,
   *   dan menolak otomatis usulan PENDING lain untuk plot yang sama (teraudit).
   */
  async decideIdentification(actor: Actor, identId: string, confirm: boolean) {
    const ident = await this.prisma.plotIdentification.findUnique({
      where: { id: identId },
      include: { plot: { include: { area: true } } },
    });
    if (!ident) throw new NotFoundException('Usulan tidak ditemukan');
    if (ident.status !== 'PENDING') throw new BadRequestException('Usulan sudah diputuskan');
    if (ident.proposedById === actor.userId) {
      throw new ForbiddenException('Identitas plot memerlukan konfirmasi pihak kedua yang independen');
    }
    // penolakan hanya oleh peninjau — kerabat biasa cukup tidak mengonfirmasi
    if (!confirm && !this.isAdmin(actor)) {
      throw new ForbiddenException('Hanya peninjau yang dapat menolak usulan');
    }

    if (!confirm) {
      return this.prisma.plotIdentification.update({
        where: { id: identId },
        data: { status: 'REJECTED', confirmedById: actor.userId, decidedAt: new Date() },
      });
    }

    // konfirmasi — periksa konflik dulu, jangan timpa apa pun
    const burial = await this.prisma.burial.findUnique({ where: { id: ident.burialId } });
    if (!burial) throw new BadRequestException('Data makam tidak ditemukan');
    if (burial.cemeteryPlotId && burial.cemeteryPlotId !== ident.plotId) {
      throw new ConflictException(
        'Makam ini sudah tertaut ke plot lain — sengketa identitas harus diselesaikan manusia (pola F2-07), tidak ditimpa mesin',
      );
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.plotIdentification.update({
        where: { id: identId },
        data: { status: 'CONFIRMED', confirmedById: actor.userId, decidedAt: new Date() },
      }),
      this.prisma.burial.update({
        where: { id: ident.burialId },
        data: { cemeteryPlotId: ident.plotId },
      }),
      this.prisma.cemeteryPlot.update({
        where: { id: ident.plotId },
        data: { status: 'IDENTIFIED' },
      }),
      // usulan lain untuk plot ini tidak lagi relevan — teraudit, bukan dihapus
      this.prisma.plotIdentification.updateMany({
        where: { plotId: ident.plotId, status: 'PENDING', id: { not: identId } },
        data: { status: 'REJECTED', decidedAt: new Date() },
      }),
    ]);
    return updated;
  }

  /** PS-18g — lepas tautan makam dari plot (kurator area atau pengelola makam diwakili kurator). */
  async unlinkBurial(actor: Actor, plotId: string, burialId: string) {
    const plot = await this.prisma.cemeteryPlot.findUnique({ where: { id: plotId } });
    if (!plot) throw new NotFoundException('Plot tidak ditemukan');
    await this.assertCurator(actor, plot.areaId);
    const burial = await this.prisma.burial.findUnique({ where: { id: burialId } });
    if (!burial || burial.cemeteryPlotId !== plotId) {
      throw new BadRequestException('Makam tidak tertaut ke plot ini');
    }
    await this.prisma.burial.update({ where: { id: burialId }, data: { cemeteryPlotId: null } });
    // bila tidak ada lagi makam tertaut, status kembali jujur
    const remaining = await this.prisma.burial.count({ where: { cemeteryPlotId: plotId } });
    if (remaining === 0) {
      await this.prisma.cemeteryPlot.update({ where: { id: plotId }, data: { status: 'UNIDENTIFIED' } });
    }
    return { ok: true };
  }
}
