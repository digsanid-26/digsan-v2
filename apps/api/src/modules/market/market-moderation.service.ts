import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger,
} from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';

/**
 * MK-14 — Moderasi Market. Prinsip:
 *  - Laporan itu murah bagi pelapor tetapi tidak boleh jadi senjata: satu
 *    pelapor per tawaran (unik), laporan sendiri dilarang, laporan tidak
 *    menyembunyikan tawaran — hanya keputusan admin yang berakibat.
 *  - Pembekuan tawaran berlaku serta-merta: pencarian memfilter status AKTIF
 *    pada waktu kueri, sehingga tawaran DIBEKUKAN hilang dari pencarian dalam
 *    waktu kueri berikutnya (jauh di bawah ambang 1 menit DoD).
 *  - Penangguhan akun (SUSPENDED) menyembunyikan SEMUA tawarannya dari
 *    pencarian tanpa menghapus apa pun — penangguhan bukan penghukuman hapus,
 *    dan dapat dipulihkan.
 *  - Semua keputusan bercatatan: pelapor dan pemilik berhak tahu.
 */

export const REPORT_REASONS: Record<string, string> = {
  TERLARANG: 'Barang/jasa terlarang',
  PENIPUAN: 'Dugaan penipuan',
  SPAM: 'Spam/berulang',
  TIDAK_PANTAS: 'Konten tidak pantas',
  LAINNYA: 'Lainnya',
};

@Injectable()
export class MarketModerationService {
  private readonly logger = new Logger(MarketModerationService.name);

  constructor(
    private prisma: PrismaService,
    private notification: NotificationService,
  ) {}

  // ─── Pelaporan (pengguna) ───

  async report(reporterId: string, listingId: string, input: { reason: string; note?: string }) {
    if (!REPORT_REASONS[input.reason]) {
      throw new BadRequestException(`Alasan tidak dikenal. Pilih: ${Object.keys(REPORT_REASONS).join(', ')}.`);
    }
    const listing = await this.prisma.marketListing.findUnique({ where: { id: listingId } });
    if (!listing) throw new NotFoundException('Tawaran tidak ditemukan.');
    if (listing.ownerId === reporterId) {
      throw new BadRequestException('Tidak bisa melaporkan tawaran sendiri — Anda bisa menutupnya.');
    }
    if (listing.status === 'DIBEKUKAN') {
      throw new BadRequestException('Tawaran ini sudah dibekukan moderator.');
    }
    const existing = await this.prisma.marketReport.findUnique({
      where: { listingId_reporterId: { listingId, reporterId } },
    });
    if (existing) {
      throw new BadRequestException('Anda sudah melaporkan tawaran ini — laporan Anda sedang diproses.');
    }
    return this.prisma.marketReport.create({
      data: {
        listingId, reporterId,
        reason: input.reason,
        note: input.note?.trim().slice(0, 1000) || null,
      },
    });
  }

  // ─── Antrean admin ───

  async queue() {
    const reports = await this.prisma.marketReport.findMany({
      where: { status: 'MENUNGGU' },
      orderBy: { createdAt: 'asc' },
      take: 200,
      include: {
        reporter: { select: { id: true, name: true } },
        listing: {
          include: {
            owner: { select: { id: true, name: true, status: true } },
            photos: { take: 1, orderBy: { sortOrder: 'asc' } },
            category: true,
          },
        },
      },
    });
    // jumlah laporan lain pada tawaran yang sama — konteks bagi peninjau
    const counts = await this.prisma.marketReport.groupBy({
      by: ['listingId'],
      where: { listingId: { in: reports.map((r) => r.listingId) } },
      _count: true,
    });
    const cmap = new Map(counts.map((c) => [c.listingId, c._count]));
    return reports.map((r) => ({ ...r, reportsOnSameListing: cmap.get(r.listingId) ?? 1 }));
  }

  /** Tinjau laporan: tolak laporan, atau bekukan tawaran. Selalu bercatatan. */
  async review(reviewerId: string, reportId: string, action: 'dismiss' | 'freeze', note?: string) {
    const report = await this.prisma.marketReport.findUnique({
      where: { id: reportId },
      include: { listing: { select: { id: true, title: true, ownerId: true, status: true } } },
    });
    if (!report) throw new NotFoundException('Laporan tidak ditemukan.');
    if (report.status !== 'MENUNGGU') throw new BadRequestException('Laporan ini sudah ditinjau.');
    if (!note?.trim()) {
      throw new BadRequestException('Catatan peninjauan wajib — pelapor dan pemilik berhak memahami keputusan.');
    }

    if (action === 'freeze') {
      await this.freezeListing(reviewerId, report.listing.id, note.trim());
    }

    const updated = await this.prisma.marketReport.update({
      where: { id: reportId },
      data: {
        status: action === 'freeze' ? 'DITINDAK' : 'DITOLAK',
        reviewerId,
        reviewNote: note.trim(),
        reviewedAt: new Date(),
      },
    });

    // laporan lain pada tawaran yang sama ikut terselesaikan bila dibekukan
    if (action === 'freeze') {
      await this.prisma.marketReport.updateMany({
        where: { listingId: report.listingId, status: 'MENUNGGU', id: { not: reportId } },
        data: {
          status: 'DITINDAK', reviewerId,
          reviewNote: `Tawaran dibekukan lewat laporan lain: ${note.trim()}`,
          reviewedAt: new Date(),
        },
      });
    }

    // pelapor berhak tahu hasilnya — tanpa membuka detail berlebih
    await this.notification.create({
      userId: report.reporterId,
      type: 'SYSTEM' as never,
      title: action === 'freeze' ? 'Laporan Anda ditindaklanjuti' : 'Laporan Anda sudah ditinjau',
      message: action === 'freeze'
        ? `Terima kasih — tawaran "${report.listing.title}" telah dibekukan moderator. Pasar keluarga lebih aman karena Anda peduli.`
        : `Laporan Anda atas tawaran "${report.listing.title}" telah ditinjau: ${note.trim()}`,
      data: { listingId: report.listingId },
    }).catch((e) => this.logger.warn(`notifikasi pelapor gagal: ${e.message}`));

    return updated;
  }

  /** Bekukan tawaran — langsung hilang dari pencarian (filter status AKTIF). */
  async freezeListing(adminId: string, listingId: string, note: string) {
    const listing = await this.prisma.marketListing.findUnique({ where: { id: listingId } });
    if (!listing) throw new NotFoundException('Tawaran tidak ditemukan.');
    if (['SELESAI', 'DITUTUP'].includes(listing.status)) {
      throw new BadRequestException('Tawaran yang sudah berakhir tidak perlu dibekukan.');
    }
    if (listing.status === 'DIBEKUKAN') {
      throw new BadRequestException('Tawaran sudah dalam keadaan dibekukan.');
    }
    const updated = await this.prisma.marketListing.update({
      where: { id: listingId },
      data: { status: 'DIBEKUKAN' },
    });
    await this.notification.create({
      userId: listing.ownerId,
      type: 'SYSTEM' as never,
      title: 'Tawaran Anda dibekukan moderator',
      message: `Tawaran "${listing.title}" dibekukan sementara: ${note}. Bila Anda merasa ini keliru, silakan hubungi pengurus — musyawarah lebih baik dari prasangka.`,
      data: { listingId },
    }).catch((e) => this.logger.warn(`notifikasi pemilik gagal: ${e.message}`));
    this.logger.log(`admin ${adminId} membekukan tawaran ${listingId}: ${note}`);
    return updated;
  }

  async unfreezeListing(adminId: string, listingId: string, note?: string) {
    const listing = await this.prisma.marketListing.findUnique({ where: { id: listingId } });
    if (!listing) throw new NotFoundException('Tawaran tidak ditemukan.');
    if (listing.status !== 'DIBEKUKAN') {
      throw new BadRequestException('Hanya tawaran dibekukan yang dapat dipulihkan.');
    }
    const updated = await this.prisma.marketListing.update({
      where: { id: listingId },
      data: { status: 'AKTIF' },
    });
    await this.notification.create({
      userId: listing.ownerId,
      type: 'SYSTEM' as never,
      title: 'Tawaran Anda dipulihkan',
      message: `Tawaran "${listing.title}" telah dipulihkan dan kembali tampil.${note?.trim() ? ` Catatan: ${note.trim()}` : ''}`,
      data: { listingId },
    }).catch(() => undefined);
    this.logger.log(`admin ${adminId} memulihkan tawaran ${listingId}`);
    return updated;
  }

  /** Tawaran yang sedang dibekukan — untuk pemantauan admin. */
  async frozenListings() {
    return this.prisma.marketListing.findMany({
      where: { status: 'DIBEKUKAN' },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      include: { owner: { select: { id: true, name: true } }, category: true },
    });
  }

  // ─── Penangguhan akun ───

  async suspendUser(adminId: string, userId: string, note?: string) {
    if (!note?.trim()) {
      throw new BadRequestException('Catatan wajib — penangguhan akun adalah tindakan besar, harus dapat dipertanggungjawabkan.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Pengguna tidak ditemukan.');
    if (user.status === 'SUSPENDED') throw new BadRequestException('Akun sudah ditangguhkan.');
    if (['BANNED', 'DELETED'].includes(user.status)) {
      throw new BadRequestException('Akun sudah dalam status akhir.');
    }
    // larangan menangguhkan sesama admin — penangguhan admin adalah keputusan
    // tingkat pemilik, di luar alat ini
    const targetRoles = await this.prisma.userRole.findMany({
      where: { userId }, include: { role: true },
    });
    if (targetRoles.some((ur) => ['admin', 'super_admin'].includes(ur.role.name))) {
      throw new ForbiddenException('Akun admin tidak dapat ditangguhkan lewat alat ini.');
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status: 'SUSPENDED' },
    });
    await this.notification.create({
      userId,
      type: 'SYSTEM' as never,
      title: 'Akun Anda ditangguhkan sementara',
      message: `Aktivitas Anda di Digsan ditangguhkan: ${note.trim()}. Silakan hubungi pengurus untuk bermusyawarah.`,
      data: {},
    }).catch(() => undefined);
    this.logger.warn(`admin ${adminId} MENANGGUHKAN akun ${userId}: ${note}`);
    return updated;
  }

  async unsuspendUser(adminId: string, userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Pengguna tidak ditemukan.');
    if (user.status !== 'SUSPENDED') {
      throw new BadRequestException('Hanya akun ditangguhkan yang dapat dipulihkan.');
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status: 'ACTIVE' },
    });
    this.logger.log(`admin ${adminId} memulihkan akun ${userId}`);
    return updated;
  }

  // ─── Kategori terlarang yang dapat dikelola ───

  async categories() {
    return this.prisma.marketCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  async upsertCategory(input: { id?: string; slug?: string; name?: string; forbidden?: boolean; sortOrder?: number }) {
    if (!input.id && !input.name?.trim()) throw new BadRequestException('Nama kategori wajib.');
    if (input.id) {
      const cat = await this.prisma.marketCategory.findUnique({ where: { id: input.id } });
      if (!cat) throw new NotFoundException('Kategori tidak ditemukan.');
      return this.prisma.marketCategory.update({
        where: { id: input.id },
        data: {
          ...(input.name && { name: input.name.trim() }),
          ...(input.forbidden !== undefined && { forbidden: input.forbidden }),
          ...(input.sortOrder !== undefined && { sortOrder: input.sortOrder }),
        },
      });
    }
    const slug = (input.slug ?? input.name ?? '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!slug) throw new BadRequestException('Slug tidak valid.');
    const existing = await this.prisma.marketCategory.findUnique({ where: { slug } });
    if (existing) throw new BadRequestException(`Slug "${slug}" sudah dipakai.`);
    return this.prisma.marketCategory.create({
      data: {
        slug, name: (input.name as string).trim(), // lolos validasi wajib-nama di atas
        forbidden: input.forbidden ?? false,
        sortOrder: input.sortOrder ?? 99,
      },
    });
  }
}
