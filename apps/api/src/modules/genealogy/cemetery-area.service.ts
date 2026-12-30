import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { Prisma } from '@prisma/client';
import { MembershipService } from '../membership/membership.service';
import { fitGeoref, serializeGeoref, type ControlPointInput } from './georef.util';
import * as sharp from 'sharp';
import { join } from 'path';
import { existsSync } from 'fs';

/**
 * PS-18a/b — kurasi area persemayaman (mis. «Pekuburan Kampung Ndukuh»).
 *
 * Gerbang usulan: admin/pengurus ATAU tier efektif AGEN ke atas — mengikuti
 * rancangan «level keanggotaan khusus» yang kini disediakan MB-01.
 * Peninjau: admin/super_admin saja.
 *
 * Prinsip kebocoran: area yang belum VERIFIED tidak pernah tampil di daftar/
 * detail untuk orang yang tidak terlibat — pengusul melihat usulannya sendiri,
 * peninjau melihat semuanya.
 */

const ADMIN_ROLES = ['admin', 'super_admin'];
const PROPOSER_TIERS = ['AGEN', 'SUPERAGEN', 'FAMILY'];

interface Actor {
  userId: string;
  roles: string[];
}

@Injectable()
export class CemeteryAreaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membership: MembershipService,
  ) {}

  private isAdmin(actor: Actor): boolean {
    return actor.roles.some((r) => ADMIN_ROLES.includes(r));
  }

  /** Boleh mengusulkan area: admin/pengurus atau tier AGEN+. */
  async canPropose(actor: Actor): Promise<boolean> {
    if (this.isAdmin(actor)) return true;
    const status = await this.membership.status(actor.userId);
    return PROPOSER_TIERS.includes(status.effectiveTier);
  }

  private async assertProposer(actor: Actor) {
    if (!(await this.canPropose(actor))) {
      throw new ForbiddenException('Usulan area persemayaman memerlukan tier Agen ke atas atau peran pengurus');
    }
  }

  private assertReviewer(actor: Actor) {
    if (!this.isAdmin(actor)) {
      throw new ForbiddenException('Hanya peninjau (admin/pengurus) yang dapat meninjau area');
    }
  }

  /** Usulkan area baru. Status awal PROPOSED — belum tampil publik. */
  async propose(actor: Actor, dto: {
    name: string; village?: string; district?: string;
    latitude?: number; longitude?: number; boundary?: [number, number][];
  }) {
    await this.assertProposer(actor);
    if (!dto.name?.trim()) throw new BadRequestException('Nama area wajib diisi');
    if (dto.latitude != null && (dto.latitude < -90 || dto.latitude > 90)) throw new BadRequestException('Lintang tidak sah');
    if (dto.longitude != null && (dto.longitude < -180 || dto.longitude > 180)) throw new BadRequestException('Bujur tidak sah');
    if (dto.boundary != null) {
      if (!Array.isArray(dto.boundary) || dto.boundary.length < 3 || dto.boundary.length > 200) {
        throw new BadRequestException('Batas area berupa poligon 3–200 titik');
      }
      for (const pt of dto.boundary) {
        if (!Array.isArray(pt) || pt.length !== 2 || typeof pt[0] !== 'number' || typeof pt[1] !== 'number') {
          throw new BadRequestException('Titik poligon harus [lintang, bujur] angka');
        }
      }
    }
    return this.prisma.cemeteryArea.create({
      data: {
        name: dto.name.trim(),
        village: dto.village?.trim() || null,
        district: dto.district?.trim() || null,
        latitude: dto.latitude ?? null,
        longitude: dto.longitude ?? null,
        boundary: dto.boundary ?? undefined,
        proposedById: actor.userId,
      },
    });
  }

  /**
   * Daftar area. Publik/anggota biasa: hanya VERIFIED.
   * Pengusul: + miliknya sendiri. Peninjau: semua.
   */
  async list(actor: Actor) {
    if (this.isAdmin(actor)) {
      return this.prisma.cemeteryArea.findMany({
        orderBy: { createdAt: 'desc' },
        include: { proposedBy: { select: { id: true, name: true } }, _count: { select: { photos: true, burials: true, clarifications: true } } },
      });
    }
    return this.prisma.cemeteryArea.findMany({
      where: { OR: [{ status: 'VERIFIED' }, { proposedById: actor.userId }] },
      orderBy: { createdAt: 'desc' },
      include: { proposedBy: { select: { id: true, name: true } }, _count: { select: { photos: true, burials: true, clarifications: true } } },
    });
  }

  /** Detail + galeri + klarifikasi — pihak yang tidak terlibat hanya boleh VERIFIED. */
  async detail(actor: Actor, id: string) {
    const area = await this.prisma.cemeteryArea.findUnique({
      where: { id },
      include: {
        proposedBy: { select: { id: true, name: true } },
        reviewedBy: { select: { id: true, name: true } },
        photos: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        clarifications: {
          orderBy: { createdAt: 'asc' },
          include: { author: { select: { id: true, name: true } } },
        },
        _count: { select: { burials: true } },
      },
    });
    if (!area) throw new NotFoundException('Area tidak ditemukan');
    const involved = this.isAdmin(actor) || area.proposedById === actor.userId;
    if (area.status !== 'VERIFIED' && !involved) {
      // Pesan netral — jangan konfirmasi keberadaan usulan orang lain.
      throw new NotFoundException('Area tidak ditemukan');
    }
    // Klarifikasi bersifat internal — publik tidak berhak membaca negosiasi kurasi.
    const out = involved ? area : { ...area, clarifications: [] };
    return { ...out, blueprint: this.blueprintOverlay(area) };
  }

  /**
   * PS-18e — sudut-sudut overlay blueprint dalam koordinat bumi, dihitung
   * server-side agar matematika geo-referensi tidak diduplikasi di klien.
   * Klien cukup memasang gambar lewat 3 sudut (matrix CSS menangani sisanya).
   */
  private blueprintOverlay(area: {
    blueprintPhotoId: string | null;
    blueprintWidth: number | null;
    blueprintHeight: number | null;
    georef: unknown;
    photos?: { id: string; filePath: string }[];
  }) {
    const g = area.georef as { points?: { px: number; py: number; lat: number; lng: number }[] } | null;
    if (!area.blueprintPhotoId || !area.blueprintWidth || !area.blueprintHeight || !g?.points?.length) return null;
    const fit = fitGeoref(g.points);
    if (!fit) return null;
    const photo = area.photos?.find((p) => p.id === area.blueprintPhotoId);
    return {
      width: area.blueprintWidth,
      height: area.blueprintHeight,
      photoUrl: photo?.filePath ?? null,
      corners: {
        nw: fit.pixelToGeo(0, 0),
        ne: fit.pixelToGeo(area.blueprintWidth, 0),
        sw: fit.pixelToGeo(0, area.blueprintHeight),
      },
    };
  }

  /** Klarifikasi bolak-balik — hanya pengusul dan peninjau; tercatat abadi. */
  async clarify(actor: Actor, id: string, body: string) {
    if (!body?.trim()) throw new BadRequestException('Isi klarifikasi wajib');
    const area = await this.prisma.cemeteryArea.findUnique({ where: { id } });
    if (!area) throw new NotFoundException('Area tidak ditemukan');
    if (!this.isAdmin(actor) && area.proposedById !== actor.userId) {
      throw new ForbiddenException('Hanya pengusul dan peninjau yang terlibat dalam klarifikasi');
    }
    if (area.status === 'VERIFIED' || area.status === 'REJECTED') {
      throw new BadRequestException('Area sudah diputuskan — klarifikasi ditutup');
    }
    // Klarifikasi pertama dari peninjau memindahkan status ke IN_REVIEW.
    const toReview = this.isAdmin(actor) && area.status === 'PROPOSED';
    const [entry] = await this.prisma.$transaction([
      this.prisma.cemeteryClarification.create({
        data: { areaId: id, authorId: actor.userId, body: body.trim() },
        include: { author: { select: { id: true, name: true } } },
      }),
      ...(toReview
        ? [this.prisma.cemeteryArea.update({ where: { id }, data: { status: 'IN_REVIEW', reviewedById: actor.userId } })]
        : []),
    ]);
    return entry;
  }

  /** Keputusan peninjau: setujui (VERIFIED) atau tolak (REJECTED) dengan alasan. */
  async review(actor: Actor, id: string, approve: boolean, note?: string) {
    this.assertReviewer(actor);
    const area = await this.prisma.cemeteryArea.findUnique({ where: { id } });
    if (!area) throw new NotFoundException('Area tidak ditemukan');
    if (!approve && !note?.trim()) throw new BadRequestException('Penolakan wajib menyertakan alasan');
    if (area.status === 'VERIFIED' || area.status === 'REJECTED') {
      throw new BadRequestException('Area sudah diputuskan');
    }
    return this.prisma.cemeteryArea.update({
      where: { id },
      data: {
        status: approve ? 'VERIFIED' : 'REJECTED',
        reviewedById: actor.userId,
        reviewNote: note?.trim() || null,
      },
    });
  }

  /** PS-18c — catat foto galeri (berkas sudah di-re-encode controller). */
  async addPhoto(actor: Actor, id: string, filePath: string, caption?: string) {
    const area = await this.prisma.cemeteryArea.findUnique({ where: { id } });
    if (!area) throw new NotFoundException('Area tidak ditemukan');
    if (!this.isAdmin(actor) && area.proposedById !== actor.userId) {
      throw new ForbiddenException('Hanya pengusul dan peninjau yang dapat mengunggah dokumentasi');
    }
    const count = await this.prisma.cemeteryAreaPhoto.count({ where: { areaId: id } });
    if (count >= 20) throw new BadRequestException('Maksimal 20 foto per area');
    return this.prisma.cemeteryAreaPhoto.create({
      data: { areaId: id, filePath, caption: caption?.trim() || null, uploadedById: actor.userId, sortOrder: count },
    });
  }

  /** Tandai/hapus tanda kandidat blueprint — satu atau lebih boleh ditandai; finalnya Tahap 7b. */
  async markBlueprintCandidate(actor: Actor, photoId: string, candidate: boolean) {
    const photo = await this.prisma.cemeteryAreaPhoto.findUnique({
      where: { id: photoId },
      include: { area: true },
    });
    if (!photo) throw new NotFoundException('Foto tidak ditemukan');
    if (!this.isAdmin(actor) && photo.area.proposedById !== actor.userId) {
      throw new ForbiddenException('Hanya pengusul dan peninjau');
    }
    return this.prisma.cemeteryAreaPhoto.update({
      where: { id: photoId },
      data: { blueprintCandidate: candidate },
    });
  }

  /** PS-18d — tetapkan satu foto aerial sebagai blueprint; baca dimensinya dari disk. */
  async setBlueprint(actor: Actor, areaId: string, photoId: string) {
    const area = await this.prisma.cemeteryArea.findUnique({ where: { id: areaId } });
    if (!area) throw new NotFoundException('Area tidak ditemukan');
    if (!this.isAdmin(actor) && area.proposedById !== actor.userId) {
      throw new ForbiddenException('Hanya pengusul dan peninjau');
    }
    const photo = await this.prisma.cemeteryAreaPhoto.findUnique({ where: { id: photoId } });
    if (!photo || photo.areaId !== areaId) throw new BadRequestException('Foto bukan milik area ini');
    // Dimensi dibaca dari berkas di disk — blueprint tidak berguna tanpa ukuran nyata.
    const onDisk = join(process.cwd(), 'public', photo.filePath.replace(/^\/api\//, ''));
    if (!existsSync(onDisk)) throw new BadRequestException('Berkas foto tidak ditemukan di server');
    const meta = await sharp(onDisk).metadata();
    if (!meta.width || !meta.height) throw new BadRequestException('Dimensi foto tidak terbaca');
    // Blueprint baru meniadakan geo-referensi lama — titik kontrol tidak berlaku antar foto.
    return this.prisma.cemeteryArea.update({
      where: { id: areaId },
      data: {
        blueprintPhotoId: photoId,
        blueprintWidth: meta.width,
        blueprintHeight: meta.height,
        georef: Prisma.DbNull,
      },
    });
  }

  /**
   * PS-18d — tetapkan titik kontrol dan hitung transformasi.
   * Minimal 2 titik; residu dikembalikan apa adanya — UI wajib menampilkannya
   * jujur kepada peninjau (bukan survei geodesi).
   */
  async setControlPoints(actor: Actor, areaId: string, points: ControlPointInput[]) {
    const area = await this.prisma.cemeteryArea.findUnique({ where: { id: areaId } });
    if (!area) throw new NotFoundException('Area tidak ditemukan');
    if (!this.isAdmin(actor) && area.proposedById !== actor.userId) {
      throw new ForbiddenException('Hanya pengusul dan peninjau');
    }
    if (!area.blueprintPhotoId || !area.blueprintWidth || !area.blueprintHeight) {
      throw new BadRequestException('Tetapkan foto blueprint lebih dulu');
    }
    if (!Array.isArray(points) || points.length < 2) {
      throw new BadRequestException('Minimal 2 titik kontrol (idealnya 3 atau lebih agar kualitas terukur)');
    }
    if (points.length > 20) throw new BadRequestException('Maksimal 20 titik kontrol');
    for (const p of points) {
      if (!Number.isFinite(p.px) || !Number.isFinite(p.py) || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) {
        throw new BadRequestException('Titik kontrol tidak lengkap');
      }
      if (p.px < 0 || p.px > area.blueprintWidth || p.py < 0 || p.py > area.blueprintHeight) {
        throw new BadRequestException('Titik piksel di luar batas foto');
      }
      if (p.lat < -90 || p.lat > 90 || p.lng < -180 || p.lng > 180) {
        throw new BadRequestException('Koordinat tidak sah');
      }
    }
    const fit = fitGeoref(points);
    if (!fit) {
      throw new BadRequestException('Titik kontrol degenerate — titik foto tidak boleh berimpit');
    }
    const stored = serializeGeoref(points, fit);
    await this.prisma.cemeteryArea.update({
      where: { id: areaId },
      data: { georef: stored as never },
    });
    // Kembalikan apa adanya — residu adalah kejujuran kualitas untuk peninjau.
    return stored;
  }

  async removePhoto(actor: Actor, photoId: string) {
    const photo = await this.prisma.cemeteryAreaPhoto.findUnique({
      where: { id: photoId },
      include: { area: true },
    });
    if (!photo) throw new NotFoundException('Foto tidak ditemukan');
    if (!this.isAdmin(actor) && photo.area.proposedById !== actor.userId) {
      throw new ForbiddenException('Hanya pengusul dan peninjau');
    }
    return this.prisma.cemeteryAreaPhoto.delete({ where: { id: photoId } });
  }
}
