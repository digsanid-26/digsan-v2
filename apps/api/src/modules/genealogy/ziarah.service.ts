import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../common/database/prisma.service';
import { GenealogyService } from './genealogy.service';
import { fitGeoref } from './georef.util';

/**
 * PS-18i/k — peta makam keluarga & rencana rute ziarah.
 *
 * Kejujuran privasi yang dijaga:
 * - Peta keluarga hanya memuat makam dalam lingkup kekerabatan pengguna.
 * - Lokasi bervisibilitas PRIVATE tidak pernah keluar lewat endpoint ini —
 *   bahkan untuk keluarga. Yang membuatnya privat berhak dipercaya; mereka
 *   yang mengelolanya tahu di mana makam itu tanpa peta.
 * - Rencana ziarah yang dibagikan membuka data yang sama dengan yang boleh
 *   dilihat pemiliknya — tidak lebih. Token dapat dicabut kapan pun.
 */

interface Stop {
  burialId: string;
  note?: string;
}

@Injectable()
export class ZiarahService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly genealogy: GenealogyService,
  ) {}

  /**
   * PS-18i — semua makam kerabat dalam lingkup, dikelompokkan per area.
   * Bila makam tertaut plot di area ber-blueprint: posisi kijing yang
   * sebenarnya ikut serta (geoPolygon) — bukan sekadar pin acak.
   */
  async familyGraves(userId: string) {
    const scope = await this.genealogy.scopeOf(userId);
    if (!scope.size) return { areas: [], unassigned: [] };
    const ids = [...scope];

    const burials = await this.prisma.burial.findMany({
      where: {
        personId: { in: ids },
        person: { vitalStatus: 'DECEASED', mergedIntoId: null },
      },
      include: {
        person: { select: { id: true, displayName: true, deathDate: true, deathDatePrecision: true, photo: true, sex: true } },
        cemeteryPlot: { select: { id: true, polygon: true, label: true, status: true, areaId: true } },
        cemeteryArea: { select: { id: true, name: true, latitude: true, longitude: true, status: true } },
      },
    });
    if (!burials.length) return { areas: [], unassigned: [] };

    // area yang terlibat — hanya yang VERIFIED boleh tampil (konsisten dengan kurasi)
    const areaIds = [...new Set(burials.map((b) => b.cemeteryPlot?.areaId ?? b.cemeteryAreaId).filter(Boolean))] as string[];
    const areas = await this.prisma.cemeteryArea.findMany({
      where: { id: { in: areaIds }, status: 'VERIFIED' },
      select: {
        id: true, name: true, latitude: true, longitude: true,
        blueprintWidth: true, blueprintHeight: true, georef: true,
        blueprintPhoto: { select: { filePath: true } },
      },
    });
    const areaById = new Map(areas.map((a) => [a.id, a]));

    type GraveOut = {
      burialId: string;
      personId: string;
      displayName: string;
      deathDate: Date | null;
      photo: string | null;
      latitude: number | null;
      longitude: number | null;
      accuracyM: number | null;
      locationHidden: boolean;
      cemeteryName: string | null;
      plot: { id: string; label: string | null; status: string; geoPolygon: { lat: number; lng: number }[] | null; center: { lat: number; lng: number } | null } | null;
      qrReady?: boolean;
    };

    const shape = (b: (typeof burials)[number]): GraveOut => {
      const priv = b.locationVisibility === 'PRIVATE';
      // posisi presisi dari plot (bila geo-referensi ada) — inilah tujuan PS-18
      let plotOut: GraveOut['plot'] = null;
      let plotCenter: { lat: number; lng: number } | null = null;
      if (b.cemeteryPlot) {
        const area = areaById.get(b.cemeteryPlot.areaId);
        const g = area?.georef as { points?: { px: number; py: number; lat: number; lng: number }[] } | null;
        const fit = g?.points?.length ? fitGeoref(g.points) : null;
        const polygon = b.cemeteryPlot.polygon as [number, number][];
        if (fit && Array.isArray(polygon)) {
          const geoPolygon = polygon.map(([px, py]) => fit.pixelToGeo(px, py));
          const cx = polygon.reduce((s, p) => s + p[0], 0) / polygon.length;
          const cy = polygon.reduce((s, p) => s + p[1], 0) / polygon.length;
          plotCenter = fit.pixelToGeo(cx, cy);
          plotOut = { id: b.cemeteryPlot.id, label: b.cemeteryPlot.label, status: b.cemeteryPlot.status, geoPolygon, center: plotCenter };
        } else {
          plotOut = { id: b.cemeteryPlot.id, label: b.cemeteryPlot.label, status: b.cemeteryPlot.status, geoPolygon: null, center: null };
        }
      }
      const lat = priv || b.latitude == null ? null : Number(b.latitude);
      const lng = priv || b.longitude == null ? null : Number(b.longitude);
      return {
        burialId: b.id,
        personId: b.person.id,
        displayName: b.person.displayName,
        deathDate: b.person.deathDate,
        photo: b.person.photo,
        // posisi terbaik yang jujur: kijing bila ada, pin GPS bila tidak
        latitude: plotCenter?.lat ?? lat,
        longitude: plotCenter?.lng ?? lng,
        accuracyM: plotCenter ? null : (priv ? null : b.accuracyM),
        locationHidden: priv,
        cemeteryName: b.cemeteryName,
        plot: plotOut,
        // PS-21 — hanya makam dengan kode QR aktif yang bisa ikut cetak massal;
        // izin final tetap diperiksa server di endpoint batch
        qrReady: !!b.publicCode,
      };
    };

    const grouped = new Map<string, GraveOut[]>();
    const unassigned: GraveOut[] = [];
    for (const b of burials) {
      const areaId = b.cemeteryPlot?.areaId ?? (b.cemeteryAreaId && areaById.has(b.cemeteryAreaId) ? b.cemeteryAreaId : null);
      const shaped = shape(b);
      if (areaId && areaById.has(areaId)) {
        if (!grouped.has(areaId)) grouped.set(areaId, []);
        grouped.get(areaId)!.push(shaped);
      } else {
        unassigned.push(shaped);
      }
    }

    return {
      areas: areas.map((a) => {
        const g = a.georef as { rmseMeters?: number; points?: { px: number; py: number; lat: number; lng: number }[] } | null;
        const fit = g?.points?.length ? fitGeoref(g.points) : null;
        // tiga sudut untuk overlay berotasi (RotatedImageOverlay) — dihitung server,
        // matematika tidak diduplikasi di klien
        const corners = fit && a.blueprintWidth && a.blueprintHeight
          ? {
              nw: fit.pixelToGeo(0, 0),
              ne: fit.pixelToGeo(a.blueprintWidth, 0),
              sw: fit.pixelToGeo(0, a.blueprintHeight),
            }
          : null;
        return {
          id: a.id,
          name: a.name,
          latitude: a.latitude == null ? null : Number(a.latitude),
          longitude: a.longitude == null ? null : Number(a.longitude),
          hasBlueprint: !!(a.blueprintWidth && a.blueprintHeight),
          blueprint: a.blueprintWidth
            ? {
                width: a.blueprintWidth,
                height: a.blueprintHeight,
                photoUrl: a.blueprintPhoto?.filePath ?? null,
                rmseMeters: g?.rmseMeters ?? null,
                rotationDeg: fit?.rotationDeg ?? null,
                corners,
              }
            : null,
          graves: grouped.get(a.id) ?? [],
        };
      }).filter((a) => a.graves.length > 0),
      unassigned,
    };
  }

  // ─── PS-18k — rencana rute ziarah ───

  private validateStops(stops: unknown): Stop[] {
    if (!Array.isArray(stops) || stops.length === 0 || stops.length > 100) {
      throw new BadRequestException('Rute berupa 1–100 perhentian');
    }
    for (const st of stops) {
      if (!st || typeof st.burialId !== 'string' || !st.burialId) {
        throw new BadRequestException('Setiap perhentian wajib burialId');
      }
    }
    return stops as Stop[];
  }

  /** Hanya makam dalam lingkup kekerabatan yang boleh menjadi perhentian. */
  private async assertStopsInScope(userId: string, stops: Stop[]) {
    const scope = await this.genealogy.scopeOf(userId);
    const rows = await this.prisma.burial.findMany({
      where: { id: { in: stops.map((s) => s.burialId) } },
      select: { id: true, personId: true },
    });
    const found = new Map(rows.map((r) => [r.id, r.personId]));
    for (const st of stops) {
      const pid = found.get(st.burialId);
      if (!pid) throw new BadRequestException('Salah satu makam tidak ditemukan');
      if (!scope.has(pid)) throw new ForbiddenException('Makam di luar lingkup keluarga Anda tidak dapat menjadi perhentian');
    }
  }

  async listPlans(userId: string) {
    return this.prisma.pilgrimagePlan.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async createPlan(userId: string, dto: { name: string; stops: Stop[] }) {
    if (!dto.name?.trim()) throw new BadRequestException('Nama rute wajib');
    const stops = this.validateStops(dto.stops);
    await this.assertStopsInScope(userId, stops);
    return this.prisma.pilgrimagePlan.create({
      data: { userId, name: dto.name.trim().slice(0, 120), stops: stops as never },
    });
  }

  async updatePlan(userId: string, planId: string, dto: { name?: string; stops?: Stop[] }) {
    const plan = await this.prisma.pilgrimagePlan.findUnique({ where: { id: planId } });
    if (!plan || plan.userId !== userId) throw new NotFoundException('Rute tidak ditemukan');
    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) {
      if (!dto.name.trim()) throw new BadRequestException('Nama rute wajib');
      data.name = dto.name.trim().slice(0, 120);
    }
    if (dto.stops !== undefined) {
      const stops = this.validateStops(dto.stops);
      await this.assertStopsInScope(userId, stops);
      data.stops = stops as never;
    }
    return this.prisma.pilgrimagePlan.update({ where: { id: planId }, data });
  }

  async deletePlan(userId: string, planId: string) {
    const plan = await this.prisma.pilgrimagePlan.findUnique({ where: { id: planId } });
    if (!plan || plan.userId !== userId) throw new NotFoundException('Rute tidak ditemukan');
    return this.prisma.pilgrimagePlan.delete({ where: { id: planId } });
  }

  /** Bagikan: token acak — dapat dicabut kapan pun dengan mematikannya. */
  async sharePlan(userId: string, planId: string, enable: boolean) {
    const plan = await this.prisma.pilgrimagePlan.findUnique({ where: { id: planId } });
    if (!plan || plan.userId !== userId) throw new NotFoundException('Rute tidak ditemukan');
    return this.prisma.pilgrimagePlan.update({
      where: { id: planId },
      data: { shareToken: enable ? randomBytes(18).toString('base64url') : null },
    });
  }

  /**
   * Salinan baca-saja untuk penerima tautan. Isi perhentian diungkap sama
   * persis dengan yang boleh dilihat pemilik rute — lokasi PRIVATE tetap
   * tersembunyi karena memang tidak pernah masuk peta keluarga.
   */
  async getShared(token: string) {
    const plan = await this.prisma.pilgrimagePlan.findUnique({
      where: { shareToken: token },
      include: { user: { select: { name: true } } },
    });
    if (!plan) throw new NotFoundException('Tautan rute tidak berlaku atau sudah dicabut');
    const stops = plan.stops as unknown as Stop[];
    const graves = await this.familyGraves(plan.userId);
    const all = [...graves.unassigned, ...graves.areas.flatMap((a) => a.graves.map((g) => ({ ...g, areaName: a.name })))];
    const byBurial = new Map(all.map((g) => [g.burialId, g]));
    return {
      name: plan.name,
      ownerName: plan.user.name,
      stops: stops
        .map((st, i) => ({ order: i + 1, note: st.note ?? null, grave: byBurial.get(st.burialId) ?? null }))
        .filter((s) => s.grave),
    };
  }

  /** Salin rute bersama menjadi milik sendiri — perhentian di luar lingkup Anda gugur dengan jujur. */
  async copyShared(userId: string, token: string) {
    const plan = await this.prisma.pilgrimagePlan.findUnique({ where: { shareToken: token } });
    if (!plan) throw new NotFoundException('Tautan rute tidak berlaku atau sudah dicabut');
    if (plan.userId === userId) throw new BadRequestException('Ini rute Anda sendiri');
    const stops = plan.stops as unknown as Stop[];
    const scope = await this.genealogy.scopeOf(userId);
    const rows = await this.prisma.burial.findMany({
      where: { id: { in: stops.map((s) => s.burialId) } },
      select: { id: true, personId: true },
    });
    const pidOf = new Map(rows.map((r) => [r.id, r.personId]));
    const kept = stops.filter((s) => scope.has(pidOf.get(s.burialId) ?? ''));
    if (!kept.length) throw new BadRequestException('Tidak ada perhentian rute ini yang berada dalam lingkup keluarga Anda');
    return this.prisma.pilgrimagePlan.create({
      data: {
        userId,
        name: `${plan.name} (salinan)`.slice(0, 120),
        stops: kept as never,
      },
    });
  }
}
