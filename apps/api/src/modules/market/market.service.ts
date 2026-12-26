import { Injectable, Logger, NotFoundException, ForbiddenException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { GraphRepository } from '../genealogy/graph.repository';
import { relationOf } from '../genealogy/graph-rules.util';
import {
  nextDealStatus, statusAfterHandover, actorOf,
  type DealShape, type DealAction, type DealStatus,
} from './market-deal.util';
import { visibleTo, validModeObject, missingRequiredFields, type ViewerRelation } from './market-visibility.util';
import { NotificationService } from '../notification/notification.service';
import { GamificationService } from '../gamification/gamification.service';
import { fraudBlock, dealAwardKinds, pairKeyOf, PAIR_COOLDOWN_DAYS } from './market-gamification.util';
import { gentleReminderText } from './family-ledger.util';
import {
  resolveRails, validatePaymentMethod, nextPaymentStatus, paymentRequired,
  type PaymentMethodInput,
} from './market-payment.util';

/**
 * Layanan Market — semua transisi status lewat aturan murni market-deal.util,
 * visibilitas lewat market-visibility.util. Uang tidak pernah ditransaksikan.
 */
@Injectable()
export class MarketService {
  private readonly logger = new Logger(MarketService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: GraphRepository,
    private readonly notification: NotificationService,
    private readonly gamification: GamificationService,
  ) {}

  // ─── relasi kekerabatan antara dua akun ────────────────────────────────

  private async personOf(userId: string): Promise<string | null> {
    const p = await this.prisma.person.findUnique({ where: { userId }, select: { id: true, mergedIntoId: true } });
    return p && !p.mergedIntoId ? p.id : null;
  }

  /**
   * Hitung relasi penonton→pemilik: langkah graf + label Indonesia + serumah tangga.
   * Pasangan dihitung 1 langkah & serumah tangga. Orang tua↔anak (1 langkah) juga.
   */
  /**
   * MK-13 — lingkaran terbuka (VERIFIED/PUBLIK) hanya untuk akun yang
   * identitasnya terverifikasi. Alasan: tawaran yang terlihat seluruh anggota
   * memikul tanggung jawab lebih besar; identitas terverifikasi membuat
   * pertanggungjawaban itu nyata (rancangan MK-13).
   */
  private async requireIdentityVerified(userId: string): Promise<void> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { identityVerifiedAt: true } });
    if (!u?.identityVerifiedAt) {
      throw new ForbiddenException(
        'Lingkaran terbuka hanya untuk anggota terverifikasi identitas. Verifikasi sekali di halaman Verifikasi — gratis dan berkas Anda dijaga.',
      );
    }
  }

  async relationBetween(viewerUserId: string, ownerUserId: string): Promise<ViewerRelation & { label: string | null }> {
    if (viewerUserId === ownerUserId) {
      return { isOwner: true, sameHousehold: true, kinSteps: 0, isVerified: false, label: 'Diri sendiri' };
    }
    const [egoId, otherId, viewer] = await Promise.all([
      this.personOf(viewerUserId),
      this.personOf(ownerUserId),
      this.prisma.user.findUnique({ where: { id: viewerUserId }, select: { identityVerifiedAt: true } }),
    ]);
    const isVerified = !!viewer?.identityVerifiedAt; // MB-05 — verifikasi identitas (KTP), bukan lagi interim HP
    if (!egoId || !otherId) {
      return { isOwner: false, sameHousehold: false, kinSteps: null, isVerified, label: null };
    }
    const ids = await this.graph.relationSubgraphIds(egoId, otherId);
    if (!ids.length) {
      return { isOwner: false, sameHousehold: false, kinSteps: null, isVerified, label: null };
    }
    const g = await this.graph.loadGraph(ids);
    // pasangan? periksa union langsung
    const married = g.unions.some(
      (u) => u.bId && ((u.aId === egoId && u.bId === otherId) || (u.aId === otherId && u.bId === egoId)),
    );
    const kin = relationOf(g, egoId, otherId);
    let kinSteps: number | null = kin ? (kin.up ?? 0) + (kin.down ?? 0) : null;
    if (married) kinSteps = kinSteps === null ? 1 : Math.min(kinSteps, 1);
    const sameHousehold = married || kinSteps === 1; // pasangan atau orang tua↔anak
    return {
      isOwner: false,
      sameHousehold,
      kinSteps,
      isVerified,
      label: kin?.label ?? (married ? 'Pasangan' : null),
    };
  }

  // ─── tawaran ───────────────────────────────────────────────────────────

  async createListing(ownerId: string, body: {
    mode: string; objectKind?: string; title: string; description?: string;
    categoryId?: string; price?: number | null; priceUnit?: string | null;
    deposit?: number | null; condition?: string | null; quantity?: number;
    circle?: string; circleDepth?: number | null; district?: string | null;
  }) {
    if (!body.title?.trim()) throw new BadRequestException('Judul wajib diisi.');
    const objectKind = body.objectKind ?? 'BARANG';
    if (!validModeObject(body.mode, objectKind)) {
      throw new BadRequestException(`Mode ${body.mode} tidak tersedia untuk objek ${objectKind}. Tenaga berbayar diarahkan ke Digsan Kerja.`);
    }
    const missing = missingRequiredFields({ mode: body.mode, price: body.price ?? null, priceUnit: body.priceUnit ?? null });
    if (missing.length) throw new BadRequestException(`Lengkapi dulu: ${missing.join(', ')}.`);
    if (body.categoryId) {
      const cat = await this.prisma.marketCategory.findUnique({ where: { id: body.categoryId } });
      if (!cat) throw new BadRequestException('Kategori tidak ditemukan.');
      if (cat.forbidden) throw new ForbiddenException('Kategori ini dilarang di Digsan Market.');
    }
    const circle = body.circle ?? 'BESAR';
    if (circle === 'KERABAT_N' && (!body.circleDepth || body.circleDepth < 1)) {
      throw new BadRequestException('Pilih kedalaman kerabat (berapa langkah).');
    }
    if (circle === 'VERIFIED' || circle === 'PUBLIK') {
      await this.requireIdentityVerified(ownerId); // MK-13
    }
    return this.prisma.marketListing.create({
      data: {
        ownerId, mode: body.mode, objectKind,
        title: body.title.trim(), description: body.description ?? '',
        categoryId: body.categoryId ?? null,
        price: body.price ?? null, priceUnit: body.priceUnit ?? null,
        deposit: body.deposit ?? null, condition: body.condition ?? null,
        quantity: body.quantity ?? 1,
        circle, circleDepth: circle === 'KERABAT_N' ? body.circleDepth : null,
        district: body.district ?? null,
        status: 'AKTIF', // tiga langkah memasang — langsung tayang (P2)
      },
      include: { photos: true, category: true },
    });
  }

  async updateListing(userId: string, id: string, body: {
    title?: string; description?: string; price?: number | null; priceUnit?: string | null;
    deposit?: number | null; condition?: string | null; quantity?: number;
    circle?: string; circleDepth?: number | null; district?: string | null; categoryId?: string | null;
  }) {
    const listing = await this.prisma.marketListing.findUnique({ where: { id } });
    if (!listing) throw new NotFoundException('Tawaran tidak ditemukan.');
    if (listing.ownerId !== userId) throw new ForbiddenException('Hanya pemilik yang dapat mengubah tawaran.');
    if (['SELESAI', 'DITUTUP', 'DIBEKUKAN'].includes(listing.status)) {
      throw new BadRequestException('Tawaran yang sudah berakhir tidak dapat diubah.');
    }
    if ((body.circle === 'VERIFIED' || body.circle === 'PUBLIK') && listing.circle !== body.circle) {
      await this.requireIdentityVerified(userId); // MK-13
    }
    return this.prisma.marketListing.update({
      where: { id },
      data: {
        ...(body.title !== undefined && { title: body.title.trim() }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.price !== undefined && { price: body.price }),
        ...(body.priceUnit !== undefined && { priceUnit: body.priceUnit }),
        ...(body.deposit !== undefined && { deposit: body.deposit }),
        ...(body.condition !== undefined && { condition: body.condition }),
        ...(body.quantity !== undefined && { quantity: body.quantity }),
        ...(body.circle !== undefined && { circle: body.circle }),
        ...(body.circleDepth !== undefined && { circleDepth: body.circleDepth }),
        ...(body.district !== undefined && { district: body.district }),
        ...(body.categoryId !== undefined && { categoryId: body.categoryId }),
      },
      include: { photos: true, category: true },
    });
  }

  async closeListing(userId: string, id: string, reopen = false) {
    const listing = await this.prisma.marketListing.findUnique({ where: { id } });
    if (!listing) throw new NotFoundException('Tawaran tidak ditemukan.');
    if (listing.ownerId !== userId) throw new ForbiddenException('Hanya pemilik yang dapat mengubah status tawaran.');
    if (listing.status === 'DIBEKUKAN') throw new ForbiddenException('Tawaran dibekukan oleh admin.');
    if (reopen) {
      if (listing.status !== 'DITUTUP') throw new BadRequestException('Hanya tawaran yang ditutup bisa dibuka kembali.');
      return this.prisma.marketListing.update({ where: { id }, data: { status: 'AKTIF' } });
    }
    if (!['DRAF', 'AKTIF', 'DIPESAN'].includes(listing.status)) {
      throw new BadRequestException('Tawaran sudah berakhir.');
    }
    return this.prisma.marketListing.update({ where: { id }, data: { status: 'DITUTUP' } });
  }

  /** Daftar tawaran milik sendiri (semua status). */
  async myListings(userId: string) {
    return this.prisma.marketListing.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: 'desc' },
      include: { photos: { orderBy: { sortOrder: 'asc' }, take: 1 }, category: true },
    });
  }

  /**
   * Pencarian/beranda. Visibilitas ditegakkan di sini — orang di luar
   * lingkaran tidak pernah melihat tawaran, termasuk lewat filter apa pun.
   */
  async search(userId: string, q: {
    text?: string; mode?: string; categoryId?: string; district?: string;
    page?: number; perPage?: number;
  }) {
    const page = Math.max(1, q.page ?? 1);
    const perPage = Math.min(50, q.perPage ?? 20);
    const where: Record<string, unknown> = {
      status: 'AKTIF',
      ownerId: { not: userId }, // tawaran sendiri tampil di myListings
      // MK-14 — akun yang ditangguhkan/diblokir tidak tampil di pasar sama sekali
      owner: { status: { notIn: ['SUSPENDED', 'BANNED', 'DELETED'] } },
      ...(q.mode && { mode: q.mode }),
      ...(q.categoryId && { categoryId: q.categoryId }),
      ...(q.district && { district: { contains: q.district, mode: 'insensitive' } }),
      ...(q.text && {
        OR: [
          { title: { contains: q.text, mode: 'insensitive' } },
          { description: { contains: q.text, mode: 'insensitive' } },
        ],
      }),
    };
    // Ambil kandidat lalu saring lingkaran — skala keluarga membuat pendekatan
    // ini cukup; relasi di-cache per pemilik dalam satu permintaan.
    const candidates = await this.prisma.marketListing.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        photos: { orderBy: { sortOrder: 'asc' }, take: 1 },
        category: true,
        owner: { select: { id: true, name: true, avatar: true } },
      },
    });
    const cache = new Map<string, Awaited<ReturnType<MarketService['relationBetween']>>>();
    const visible: unknown[] = [];
    for (const l of candidates) {
      let rel = cache.get(l.ownerId);
      if (!rel) {
        rel = await this.relationBetween(userId, l.ownerId);
        cache.set(l.ownerId, rel);
      }
      if (!visibleTo({ circle: l.circle as never, circleDepth: l.circleDepth }, rel)) continue;
      visible.push({ ...l, relationLabel: rel.label, kinSteps: rel.kinSteps });
      if (visible.length >= page * perPage) break;
    }
    const items = visible.slice((page - 1) * perPage, page * perPage);
    return { items, page, perPage, hasMore: visible.length > page * perPage };
  }

  /** Detail satu tawaran — menegakkan visibilitas + label hubungan. */
  async getListing(userId: string, id: string) {
    const l = await this.prisma.marketListing.findUnique({
      where: { id },
      include: {
        photos: { orderBy: { sortOrder: 'asc' } },
        category: true,
        owner: { select: { id: true, name: true, avatar: true } },
      },
    });
    if (!l) throw new NotFoundException('Tawaran tidak ditemukan.');
    const rel = await this.relationBetween(userId, l.ownerId);
    if (l.status !== 'AKTIF' && !rel.isOwner) {
      // tawaran nonaktif hanya terlihat pemilik atau pihak yang punya kesepakatan
      const involved = await this.prisma.marketDeal.findFirst({
        where: { listingId: id, OR: [{ ownerId: userId }, { requesterId: userId }] },
      });
      if (!involved) throw new NotFoundException('Tawaran tidak ditemukan.');
    }
    if (l.status === 'AKTIF' && !visibleTo({ circle: l.circle as never, circleDepth: l.circleDepth }, rel)) {
      throw new NotFoundException('Tawaran tidak ditemukan.'); // jangan bocorkan keberadaan
    }
    return { ...l, relationLabel: rel.label, kinSteps: rel.kinSteps, isOwner: rel.isOwner };
  }

  async addPhotos(userId: string, listingId: string, urls: string[]) {
    const l = await this.prisma.marketListing.findUnique({ where: { id: listingId } });
    if (!l) throw new NotFoundException('Tawaran tidak ditemukan.');
    if (l.ownerId !== userId) throw new ForbiddenException('Hanya pemilik yang dapat menambah foto.');
    const count = await this.prisma.marketPhoto.count({ where: { listingId } });
    if (count + urls.length > 6) throw new BadRequestException('Maksimal 6 foto per tawaran.');
    await this.prisma.marketPhoto.createMany({
      data: urls.map((url, i) => ({ listingId, url, sortOrder: count + i })),
    });
    return this.prisma.marketPhoto.findMany({ where: { listingId }, orderBy: { sortOrder: 'asc' } });
  }

  async removePhoto(userId: string, listingId: string, photoId: string) {
    const l = await this.prisma.marketListing.findUnique({ where: { id: listingId } });
    if (!l) throw new NotFoundException('Tawaran tidak ditemukan.');
    if (l.ownerId !== userId) throw new ForbiddenException('Hanya pemilik yang dapat menghapus foto.');
    await this.prisma.marketPhoto.deleteMany({ where: { id: photoId, listingId } });
    return { ok: true };
  }

  async categories() {
    return this.prisma.marketCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  // ─── kesepakatan ───────────────────────────────────────────────────────

  private async loadDeal(id: string) {
    const d = await this.prisma.marketDeal.findUnique({
      where: { id },
      include: {
        listing: { include: { photos: { orderBy: { sortOrder: 'asc' }, take: 1 } } },
        handovers: true,
        payment: true,
        mediations: { orderBy: { createdAt: 'desc' as const }, take: 1 },
      },
    });
    if (!d) throw new NotFoundException('Kesepakatan tidak ditemukan.');
    return d;
  }

  private shape(d: { status: string }, mode: string): DealShape {
    return { status: d.status as DealStatus, mode: mode as never };
  }

  private async applyTransition(dealId: string, action: DealAction, userId: string) {
    const d = await this.loadDeal(dealId);
    const actor = actorOf(userId, d.ownerId, d.requesterId);
    if (!actor) throw new ForbiddenException('Anda bukan pihak dalam kesepakatan ini.');
    const pending = await this.prisma.marketDealRevision.findFirst({
      where: { dealId, acceptedAt: null }, orderBy: { revision: 'desc' },
    });
    const res = nextDealStatus(
      { status: d.status as DealStatus, mode: d.listing.mode as never, pendingRevision: !!pending && action !== 'accept_revision' },
      action, actor,
    );
    if (!res.ok) throw new BadRequestException(res.error);
    return { d, actor, newStatus: res.status };
  }

  /** Penawar mengajukan kesepakatan pada sebuah tawaran. */
  async proposeDeal(requesterId: string, listingId: string, body: {
    offeredPrice?: number | null; startAt?: string | null; dueAt?: string | null; swapListingId?: string | null;
  }) {
    const l = await this.prisma.marketListing.findUnique({ where: { id: listingId } });
    if (!l) throw new NotFoundException('Tawaran tidak ditemukan.');
    if (l.ownerId === requesterId) throw new BadRequestException('Anda tidak dapat menanggapi tawaran sendiri.');
    if (l.status !== 'AKTIF') throw new BadRequestException('Tawaran tidak sedang aktif.');
    // visibilitas: penawar harus berada dalam lingkaran
    const rel = await this.relationBetween(requesterId, l.ownerId);
    if (!visibleTo({ circle: l.circle as never, circleDepth: l.circleDepth }, rel)) {
      throw new NotFoundException('Tawaran tidak ditemukan.');
    }
    // satu kesepakatan terbuka per pasangan pihak per tawaran
    const dup = await this.prisma.marketDeal.findFirst({
      where: { listingId, requesterId, status: { in: ['DIAJUKAN', 'DISEPAKATI', 'BERLANGSUNG', 'MUSYAWARAH'] } },
    });
    if (dup) throw new ConflictException('Anda sudah punya kesepakatan yang berjalan untuk tawaran ini.');
    // TUKAR: tawaran imbalan wajib milik penawar
    if (l.mode === 'TUKAR') {
      if (!body.swapListingId) throw new BadRequestException('Untuk tukar, pilih tawaran Anda sendiri sebagai imbalan.');
      const swap = await this.prisma.marketListing.findUnique({ where: { id: body.swapListingId } });
      if (!swap || swap.ownerId !== requesterId) throw new BadRequestException('Tawaran imbalan harus milik Anda dan masih aktif.');
      if (swap.status !== 'AKTIF') throw new BadRequestException('Tawaran imbalan harus masih aktif.');
    }
    const terms = {
      offeredPrice: body.offeredPrice ?? null,
      startAt: body.startAt ?? null,
      dueAt: body.dueAt ?? null,
      swapListingId: body.swapListingId ?? null,
    };
    return this.prisma.$transaction(async (tx) => {
      const deal = await tx.marketDeal.create({
        data: {
          listingId, requesterId, ownerId: l.ownerId,
          agreedPrice: body.offeredPrice ?? l.price,
          startAt: body.startAt ? new Date(body.startAt) : null,
          dueAt: body.dueAt ? new Date(body.dueAt) : null,
          swapListingId: body.swapListingId ?? null,
        },
      });
      await tx.marketDealRevision.create({
        data: { dealId: deal.id, revision: 1, terms, proposedById: requesterId, acceptedAt: new Date() },
      });
      return deal;
    });
  }

  async myDeals(userId: string) {
    const deals = await this.prisma.marketDeal.findMany({
      where: { OR: [{ ownerId: userId }, { requesterId: userId }] },
      orderBy: { updatedAt: 'desc' },
      include: {
        listing: { include: { photos: { orderBy: { sortOrder: 'asc' }, take: 1 } } },
      },
    });
    const cache = new Map<string, string | null>();
    return Promise.all(deals.map(async (d) => {
      const otherId = d.ownerId === userId ? d.requesterId : d.ownerId;
      if (!cache.has(otherId)) {
        cache.set(otherId, (await this.relationBetween(userId, otherId)).label);
      }
      return { ...d, myRole: d.ownerId === userId ? 'owner' : 'requester', relationLabel: cache.get(otherId) };
    }));
  }

  async getDeal(userId: string, id: string) {
    const d = await this.loadDeal(id);
    const actor = actorOf(userId, d.ownerId, d.requesterId);
    if (!actor) throw new NotFoundException('Kesepakatan tidak ditemukan.');
    const otherUserId = actor === 'owner' ? d.requesterId : d.ownerId;
    const [revisions, other, me, rel] = await Promise.all([
      this.prisma.marketDealRevision.findMany({ where: { dealId: id }, orderBy: { revision: 'asc' } }),
      this.prisma.user.findUnique({
        where: { id: otherUserId },
        select: { id: true, name: true, avatar: true, phone: true },
      }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, phone: true } }),
      this.relationBetween(userId, otherUserId),
    ]);
    // Nomor HP baru terbuka setelah DISEPAKATI (§6 PDP)
    const phoneOpen = !['DIAJUKAN', 'BATAL'].includes(d.status);
    // Metode pembayaran penerima dibuka setelah DISEPAKATI, hanya bila ada
    // harga yang harus dibayar — sama seperti nomor HP (§6 PDP)
    const needsPayment = paymentRequired(d.listing.mode, d.agreedPrice ? Number(d.agreedPrice) : null);
    const receiverId = d.listing.mode === 'CARI' ? d.requesterId : d.ownerId;
    const paymentMethods = needsPayment && phoneOpen
      ? await this.prisma.marketPaymentMethod.findMany({
          where: { userId: receiverId, active: true },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    return {
      ...d,
      myRole: actor,
      paymentRequired: needsPayment,
      paymentReceiverId: needsPayment ? receiverId : null,
      paymentMethods,
      rails: resolveRails({ ipaymuKey: process.env.IPAYMU_SERVER_KEY, ipaymuVa: process.env.IPAYMU_VA }),
      mediation: (d as { mediations?: unknown[] }).mediations?.[0] ?? null,
      revisions,
      otherParty: other ? { ...other, phone: phoneOpen ? other.phone : null } : null,
      me: me ? { ...me, phone: phoneOpen ? me.phone : null } : null,
      relationLabel: rel.label,
    };
  }

  async act(userId: string, dealId: string, action: 'accept' | 'reject' | 'cancel' | 'escalate') {
    const { d, newStatus } = await this.applyTransition(dealId, action, userId);
    // serialNo terbit saat pertama kali DISEPAKATI — dasar bukti kesepakatan (MK-06)
    const serialNo = newStatus === 'DISEPAKATI' && !d.serialNo
      ? `KMJ-${new Date().getFullYear()}-${dealId.slice(-8).toUpperCase()}`
      : undefined;
    const updated = await this.prisma.marketDeal.update({
      where: { id: dealId },
      data: { status: newStatus, ...(serialNo && { serialNo }) },
    });
    if (newStatus === 'DISEPAKATI') {
      await this.prisma.marketListing.update({ where: { id: d.listingId }, data: { status: 'DIPESAN' } });
    }
    if (newStatus === 'BATAL') {
      // tawaran kembali aktif bila tidak ada kesepakatan terbuka lain
      const open = await this.prisma.marketDeal.findFirst({
        where: { listingId: d.listingId, id: { not: dealId }, status: { in: ['DIAJUKAN', 'DISEPAKATI', 'BERLANGSUNG', 'MUSYAWARAH'] } },
      });
      if (!open) {
        await this.prisma.marketListing.updateMany({
          where: { id: d.listingId, status: 'DIPESAN' },
          data: { status: 'AKTIF' },
        });
      }
    }
    return updated;
  }

  /** Revisi syarat — harus disetujui ulang oleh pihak lawan. */
  async proposeRevision(userId: string, dealId: string, terms: { agreedPrice?: number | null; startAt?: string | null; dueAt?: string | null }) {
    const { d } = await this.applyTransition(dealId, 'revise', userId);
    const pending = await this.prisma.marketDealRevision.findFirst({ where: { dealId, acceptedAt: null } });
    if (pending) throw new ConflictException('Masih ada revisi yang menunggu persetujuan.');
    const revision = d.revision + 1;
    await this.prisma.marketDealRevision.create({
      data: {
        dealId, revision, terms: {
          agreedPrice: terms.agreedPrice ?? d.agreedPrice,
          startAt: terms.startAt ?? d.startAt,
          dueAt: terms.dueAt ?? d.dueAt,
        },
        proposedById: userId,
      },
    });
    return { revision, message: 'Revisi diusulkan — menunggu persetujuan pihak lawan.' };
  }

  async acceptRevision(userId: string, dealId: string) {
    const d = await this.loadDeal(dealId);
    const actor = actorOf(userId, d.ownerId, d.requesterId);
    if (!actor) throw new ForbiddenException('Anda bukan pihak dalam kesepakatan ini.');
    const pending = await this.prisma.marketDealRevision.findFirst({
      where: { dealId, acceptedAt: null }, orderBy: { revision: 'desc' },
    });
    if (!pending) throw new BadRequestException('Tidak ada revisi yang menunggu.');
    if (pending.proposedById === userId) throw new BadRequestException('Revisi harus disetujui pihak lawan, bukan pengusul.');
    const terms = pending.terms as Record<string, unknown>;
    await this.prisma.$transaction([
      this.prisma.marketDealRevision.update({ where: { id: pending.id }, data: { acceptedAt: new Date() } }),
      this.prisma.marketDeal.update({
        where: { id: dealId },
        data: {
          revision: pending.revision,
          agreedPrice: (terms.agreedPrice as number) ?? d.agreedPrice,
          startAt: terms.startAt ? new Date(terms.startAt as string) : d.startAt,
          dueAt: terms.dueAt ? new Date(terms.dueAt as string) : d.dueAt,
        },
      }),
    ]);
    return { ok: true, revision: pending.revision };
  }

  /** Konfirmasi serah-terima (SERAH/KEMBALI) oleh satu pihak. */
  async confirmHandover(userId: string, dealId: string, kind: 'SERAH' | 'KEMBALI', body?: { photos?: string[]; note?: string }) {
    const d = await this.loadDeal(dealId);
    const actor = actorOf(userId, d.ownerId, d.requesterId);
    if (!actor) throw new ForbiddenException('Anda bukan pihak dalam kesepakatan ini.');
    const action: DealAction = kind === 'SERAH' ? 'confirm_serah' : 'confirm_kembali';
    const res = nextDealStatus(this.shape(d, d.listing.mode), action, actor);
    if (!res.ok) throw new BadRequestException(res.error);

    let h = d.handovers.find((x) => x.kind === kind);
    if (!h) {
      h = await this.prisma.marketHandover.create({
        data: { dealId, kind, photos: body?.photos ?? [], note: body?.note ?? null },
      });
    } else if (body?.photos?.length || body?.note) {
      h = await this.prisma.marketHandover.update({
        where: { id: h.id },
        data: {
          photos: [...new Set([...(h.photos as string[]), ...(body.photos ?? [])])],
          ...(body.note && { note: body.note }),
        },
      });
    }
    const patch = actor === 'owner'
      ? { confirmedByOwnerAt: h.confirmedByOwnerAt ?? new Date() }
      : { confirmedByRequesterAt: h.confirmedByRequesterAt ?? new Date() };
    h = await this.prisma.marketHandover.update({ where: { id: h.id }, data: patch });

    const newStatus = statusAfterHandover(
      this.shape(d, d.listing.mode),
      { kind, confirmedByOwnerAt: h.confirmedByOwnerAt, confirmedByRequesterAt: h.confirmedByRequesterAt },
    );
    if (newStatus) {
      // pagar pembayaran tercatat: JUAL/SEWA/CARI/TUKAR berharga wajib lunas
      // dikonfirmasi penerima sebelum boleh SELESAI (uang tetap langsung antar
      // pihak — Digsan hanya mendokumentasikan, P5)
      if (newStatus === 'SELESAI' && paymentRequired(d.listing.mode, d.agreedPrice ? Number(d.agreedPrice) : null)) {
        const pay = (d as { payment?: { status: string } | null }).payment;
        if (pay?.status !== 'DIKONFIRMASI') {
          throw new BadRequestException('Pembayaran belum dikonfirmasi penerima — catat dan konfirmasi pembayaran lebih dulu, baru serah-terima diselesaikan.');
        }
      }
      await this.prisma.marketDeal.update({ where: { id: dealId }, data: { status: newStatus } });
      if (newStatus === 'SELESAI') {
        // tawaran selesai — untuk TUKAR, kedua tawaran tutup bersamaan (atomik, MK-08)
        const ids = [d.listingId, ...(d.swapListingId ? [d.swapListingId] : [])];
        await this.prisma.marketListing.updateMany({ where: { id: { in: ids } }, data: { status: 'SELESAI' } });
        void this.awardDealPoints(d as never);
      }
    }
    return { handover: h, dealStatus: newStatus ?? d.status, menungguPihakLain: !newStatus };
  }

  /**
   * MK-15 — penghargaan gamifikasi saat kesepakatan selesai.
   * Anti-kecurangan murni (fraudBlock): serumah tidak menghasilkan poin,
   * pasangan yang sama dibatasi sekali per 7 hari, batas harian per pengguna.
   * Gagal memberi poin TIDAK menggagalkan kesepakatan — poin penghargaan,
   * bukan tulang punggung transaksi.
   */
  private async awardDealPoints(d: {
    id: string; ownerId: string; requesterId: string;
    listing: { mode: string; title?: string };
  }) {
    try {
      const rel = await this.relationBetween(d.ownerId, d.requesterId);
      const pairKey = pairKeyOf(d.ownerId, d.requesterId);
      const since = new Date(Date.now() - PAIR_COOLDOWN_DAYS * 24 * 3600 * 1000);
      const pairCount = await this.prisma.point.count({
        where: {
          createdAt: { gte: since },
          metadata: { path: ['pairKey'], equals: pairKey },
        },
      });
      const kinds = dealAwardKinds(d.listing.mode);
      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);

      const awardIfClean = async (userId: string, ruleKey: string, reason: string) => {
        const todayCount = await this.prisma.point.count({
          where: {
            userId,
            createdAt: { gte: dayStart },
            metadata: { path: ['marketRule'], equals: 'market' },
          },
        });
        const block = fraudBlock({
          sameUser: d.ownerId === d.requesterId,
          sameHousehold: rel.sameHousehold,
          pairAwardsInWindow: pairCount,
          userAwardsToday: todayCount,
        });
        if (block.blocked) {
          this.logger?.log?.(`poin market dilewati (${block.reason}) untuk ${userId} deal ${d.id}`);
          return;
        }
        await this.gamification.awardByRule(userId, ruleKey, reason, {
          marketRule: 'market', dealId: d.id, pairKey,
        });
      };

      if (kinds.dealDone) {
        await awardIfClean(d.ownerId, 'market_deal_done', `Kesepakatan market selesai: ${d.listing.title ?? ''}`.trim());
        await awardIfClean(d.requesterId, 'market_deal_done', `Kesepakatan market selesai: ${d.listing.title ?? ''}`.trim());
      }
      if (kinds.giveForOwner) {
        await awardIfClean(d.ownerId, 'market_give', `Memberi tanpa imbalan: ${d.listing.title ?? ''}`.trim());
      }
    } catch (e) {
      this.logger?.warn?.(`awardDealPoints deal ${d.id}: ${(e as Error).message}`);
    }
  }

  // ─── Pembayaran tercatat (manual BANK/QRIS; rel gateway menyusul MK-17) ──

  async paymentMethodsMine(userId: string) {
    return this.prisma.marketPaymentMethod.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createPaymentMethod(userId: string, body: PaymentMethodInput) {
    const valid = validatePaymentMethod(body);
    if (!valid.ok) throw new BadRequestException(valid.error);
    const count = await this.prisma.marketPaymentMethod.count({ where: { userId, active: true } });
    if (count >= 5) throw new BadRequestException('Maksimal 5 metode pembayaran aktif — cukupkan yang benar-benar dipakai.');
    return this.prisma.marketPaymentMethod.create({
      data: {
        userId, kind: body.kind,
        label: body.label?.trim() || null,
        bankName: body.bankName?.trim() || null,
        accountNumber: body.accountNumber?.trim() || null,
        accountHolder: body.accountHolder?.trim() || null,
        qrisImageUrl: body.qrisImageUrl?.trim() || null,
      },
    });
  }

  async updatePaymentMethod(userId: string, id: string, body: { active?: boolean }) {
    const m = await this.prisma.marketPaymentMethod.findUnique({ where: { id } });
    if (!m || m.userId !== userId) throw new NotFoundException('Metode tidak ditemukan.');
    return this.prisma.marketPaymentMethod.update({ where: { id }, data: { active: body.active ?? m.active } });
  }

  async deletePaymentMethod(userId: string, id: string) {
    const m = await this.prisma.marketPaymentMethod.findUnique({ where: { id } });
    if (!m || m.userId !== userId) throw new NotFoundException('Metode tidak ditemukan.');
    await this.prisma.marketPaymentMethod.delete({ where: { id } });
    return { ok: true };
  }

  private paymentParties(d: { ownerId: string; requesterId: string; listing: { mode: string } }) {
    const receiverId = d.listing.mode === 'CARI' ? d.requesterId : d.ownerId;
    const payerId = receiverId === d.ownerId ? d.requesterId : d.ownerId;
    return { receiverId, payerId };
  }

  /** Pembeli menandai sudah membayar (atau penjual menandai tunai). */
  async markPayment(userId: string, dealId: string, body: { amount?: number; methodId?: string; methodKind?: string; proofUrl?: string; note?: string }) {
    const d = await this.loadDeal(dealId);
    const actor = actorOf(userId, d.ownerId, d.requesterId);
    if (!actor) throw new ForbiddenException('Anda bukan pihak dalam kesepakatan ini.');
    if (['DIAJUKAN', 'BATAL'].includes(d.status)) throw new BadRequestException('Pembayaran dicatat setelah kesepakatan disepakati.');
    if (!paymentRequired(d.listing.mode, d.agreedPrice ? Number(d.agreedPrice) : null))
      throw new BadRequestException('Kesepakatan ini tidak memerlukan pembayaran.');
    const { receiverId, payerId } = this.paymentParties(d);
    const role = userId === payerId ? 'payer' : userId === receiverId ? 'receiver' : null;
    if (!role) throw new ForbiddenException('Anda bukan pihak pembayaran.');
    const existing = (d as { payment?: { status: string } | null }).payment ?? null;
    const res = nextPaymentStatus(existing ? (existing.status as never) : null, 'mark', role);
    if (!res.ok) throw new BadRequestException(res.error);

    // penjual hanya boleh menandai TUNAI (pembeli lewat metode yang ia pajang)
    let methodKind = body.methodKind ?? 'BANK';
    let methodLabel: string | null = null;
    if (role === 'payer') {
      const method = body.methodId
        ? await this.prisma.marketPaymentMethod.findUnique({ where: { id: body.methodId } })
        : null;
      if (method && method.userId === receiverId) {
        methodKind = method.kind;
        methodLabel = method.kind === 'BANK'
          ? `${method.bankName} ${method.accountNumber} a.n. ${method.accountHolder}`
          : `QRIS${method.label ? ` — ${method.label}` : ''}`;
      }
    } else {
      methodKind = 'TUNAI';
    }

    const amount = body.amount ?? (d.agreedPrice ? Number(d.agreedPrice) : 0);
    const data = {
      amount, methodKind, methodLabel,
      proofUrl: body.proofUrl ?? null,
      note: body.note?.trim() || null,
      status: 'DIAJUKAN',
      markedById: userId,
      markedAt: new Date(),
      rejectReason: null,
    };
    const payment = existing
      ? await this.prisma.marketPayment.update({ where: { dealId }, data })
      : await this.prisma.marketPayment.create({ data: { ...data, dealId } });

    const otherId = userId === payerId ? receiverId : payerId;
    await this.notification.create({
      userId: otherId,
      type: 'MARKET_DEAL' as never,
      title: 'Pembayaran ditandai',
      message: role === 'payer'
        ? `Pembayaran untuk "${d.listing.title}" ditandai sudah dibayar — mohon periksa dan konfirmasi bila sudah diterima.`
        : `Pembayaran tunai untuk "${d.listing.title}" dicatat.`,
      data: { dealId },
    }).catch(() => undefined);
    return payment;
  }

  /** Penerima mengonfirmasi pembayaran diterima — bisa langsung untuk tunai. */
  async confirmPayment(userId: string, dealId: string, body?: { amount?: number; note?: string }) {
    const d = await this.loadDeal(dealId);
    if (!paymentRequired(d.listing.mode, d.agreedPrice ? Number(d.agreedPrice) : null))
      throw new BadRequestException('Kesepakatan ini tidak memerlukan pembayaran.');
    const { receiverId, payerId } = this.paymentParties(d);
    if (userId !== receiverId) throw new ForbiddenException('Hanya penerima pembayaran yang dapat mengonfirmasi.');
    const existing = (d as { payment?: { status: string } | null }).payment ?? null;
    const res = nextPaymentStatus(existing ? (existing.status as never) : null, 'confirm', 'receiver');
    if (!res.ok) throw new BadRequestException(res.error);

    let payment;
    if (existing) {
      payment = await this.prisma.marketPayment.update({
        where: { dealId },
        data: { status: 'DIKONFIRMASI', confirmedAt: new Date() },
      });
    } else {
      // tunai langsung — penerima mencatat sekaligus mengonfirmasi
      payment = await this.prisma.marketPayment.create({
        data: {
          dealId,
          amount: body?.amount ?? (d.agreedPrice ? Number(d.agreedPrice) : 0),
          methodKind: 'TUNAI',
          note: body?.note?.trim() || null,
          status: 'DIKONFIRMASI',
          markedById: userId,
          confirmedAt: new Date(),
        },
      });
    }
    await this.notification.create({
      userId: payerId,
      type: 'MARKET_DEAL' as never,
      title: 'Pembayaran diterima',
      message: `Pembayaran untuk "${d.listing.title}" telah dikonfirmasi diterima. Terima kasih.`,
      data: { dealId },
    }).catch(() => undefined);
    return payment;
  }

  /** Penerima menolak — dana belum masuk, pembeli diminta memeriksa. */
  async rejectPayment(userId: string, dealId: string, body: { reason?: string }) {
    const d = await this.loadDeal(dealId);
    const { receiverId, payerId } = this.paymentParties(d);
    if (userId !== receiverId) throw new ForbiddenException('Hanya penerima pembayaran yang dapat menolak.');
    const existing = (d as { payment?: { status: string } | null }).payment ?? null;
    const res = nextPaymentStatus(existing ? (existing.status as never) : null, 'reject', 'receiver');
    if (!res.ok) throw new BadRequestException(res.error);
    const payment = await this.prisma.marketPayment.update({
      where: { dealId },
      data: { status: 'DITOLAK', rejectReason: body.reason?.trim() || null },
    });
    await this.notification.create({
      userId: payerId,
      type: 'MARKET_DEAL' as never,
      title: 'Pembayaran belum diterima',
      message: `Penerima belum menemukan pembayaran untuk "${d.listing.title}". Mohon periksa kembali bukti transfer Anda — musyawarah lebih baik dari prasangka.`,
      data: { dealId },
    }).catch(() => undefined);
    return payment;
  }

  // ─── MK-06: bukti kesepakatan ──────────────────────────────────────────

  async dealCertificate(userId: string, dealId: string) {
    const d = await this.loadDeal(dealId);
    const actor = actorOf(userId, d.ownerId, d.requesterId);
    if (!actor) throw new NotFoundException('Kesepakatan tidak ditemukan.');
    if (!d.serialNo) throw new BadRequestException('Bukti terbit setelah kesepakatan disepakati.');
    const [owner, requester, revisions] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: d.ownerId }, select: { id: true, name: true } }),
      this.prisma.user.findUnique({ where: { id: d.requesterId }, select: { id: true, name: true } }),
      this.prisma.marketDealRevision.findMany({ where: { dealId }, orderBy: { revision: 'asc' } }),
    ]);
    return {
      serialNo: d.serialNo,
      diterbitkanPada: d.updatedAt,
      mode: d.listing.mode,
      tawaran: {
        judul: d.listing.title,
        objek: d.listing.objectKind,
        keadaan: d.listing.condition,
      },
      pihakPemilik: owner?.name ?? '-',
      pihakPenawar: requester?.name ?? '-',
      nilaiDisepakati: d.agreedPrice,
      mulaiPada: d.startAt,
      tempoPada: d.dueAt,
      status: d.status,
      riwayatSerahTerima: d.handovers.map((h) => ({
        jenis: h.kind,
        konfirmasiPemilik: h.confirmedByOwnerAt,
        konfirmasiPenawar: h.confirmedByRequesterAt,
        fotoKondisi: h.photos,
        catatan: h.note,
      })),
      jumlahRevisi: revisions.length,
      catatan: 'Digsan mencatat kesepakatan ini; pembayaran berlangsung langsung antar kedua pihak. Dokumen ini bukti pencatatan, bukan instrumen pembayaran.',
    };
  }

  // ─── ucapan terima kasih (dasar MK-11) ─────────────────────────────────

  async sendThanks(userId: string, dealId: string, body: { message: string; isPublic?: boolean }) {
    const d = await this.loadDeal(dealId);
    const actor = actorOf(userId, d.ownerId, d.requesterId);
    if (!actor) throw new ForbiddenException('Anda bukan pihak dalam kesepakatan ini.');
    if (d.status !== 'SELESAI') throw new BadRequestException('Ucapan terima kasih dikirim setelah kesepakatan selesai.');
    if (!body.message?.trim()) throw new BadRequestException('Pesan tidak boleh kosong.');
    const toId = actor === 'owner' ? d.requesterId : d.ownerId;
    const dup = await this.prisma.marketThanks.findFirst({ where: { dealId, fromId: userId } });
    if (dup) throw new ConflictException('Anda sudah mengirim ucapan untuk kesepakatan ini.');
    return this.prisma.marketThanks.create({
      data: { dealId, fromId: userId, toId, message: body.message.trim(), isPublic: !!body.isPublic },
    });
  }

  // ─── MK-12: musyawarah keluarga ────────────────────────────────────────

  /** Eskalasi ke musyawarah dengan penengah keluarga yang dipilih. */
  async openMediation(userId: string, dealId: string, body: { mediatorId: string; note?: string }) {
    const { d } = await this.applyTransition(dealId, 'escalate', userId);
    if (!body.mediatorId) throw new BadRequestException('Pilih penengah keluarga — musyawarah butuh pihak ketiga yang dipercaya.');
    if (body.mediatorId === d.ownerId || body.mediatorId === d.requesterId) {
      throw new BadRequestException('Penengah tidak boleh salah satu pihak yang bersengketa.');
    }
    const mediator = await this.prisma.user.findUnique({ where: { id: body.mediatorId }, select: { id: true, name: true } });
    if (!mediator) throw new BadRequestException('Penengah tidak ditemukan.');
    const open = await this.prisma.marketMediation.findFirst({ where: { dealId, status: 'BERJALAN' } });
    if (open) throw new ConflictException('Musyawarah sudah berjalan untuk kesepakatan ini.');
    await this.prisma.$transaction(async (tx) => {
      await tx.marketDeal.update({ where: { id: dealId }, data: { status: 'MUSYAWARAH' } });
      await tx.marketMediation.create({
        data: {
          dealId, mediatorId: body.mediatorId, openedById: userId,
          notes: body.note?.trim()
            ? [{ byId: userId, at: new Date().toISOString(), text: body.note.trim() }]
            : [],
        },
      });
    });
    await this.notification.create({
      userId: body.mediatorId,
      type: 'MUSAWARAH' as never,
      title: 'Anda diminta menjadi penengah',
      message: 'Keluarga meminta Anda menengahi musyawarah sebuah kesepakatan Market. Buka kesepakatan untuk membaca dan membantu.',
      data: { dealId },
    }).catch(() => undefined);
    return { ok: true, message: 'Musyawarah dibuka — penengah telah dikabari.' };
  }

  /** Tambah catatan musyawarah — mediator atau kedua pihak. Append-only. */
  async addMediationNote(userId: string, dealId: string, text: string) {
    const m = await this.prisma.marketMediation.findFirst({ where: { dealId, status: 'BERJALAN' } });
    if (!m) throw new NotFoundException('Tidak ada musyawarah yang berjalan.');
    const d = await this.loadDeal(dealId);
    const isParty = userId === d.ownerId || userId === d.requesterId;
    if (userId !== m.mediatorId && !isParty) throw new ForbiddenException('Hanya penengah dan kedua pihak yang dapat mencatat.');
    if (!text?.trim()) throw new BadRequestException('Catatan tidak boleh kosong.');
    const notes = [...(m.notes as object[]), { byId: userId, at: new Date().toISOString(), text: text.trim() }];
    return this.prisma.marketMediation.update({ where: { id: m.id }, data: { notes } });
  }

  /** Mediator menutup musyawarah: sepakat (SELESAI) atau eskalasi admin (DIADMIN). */
  async closeMediation(userId: string, dealId: string, outcome: 'SELESAI' | 'DIADMIN', resolution: string) {
    const m = await this.prisma.marketMediation.findFirst({ where: { dealId, status: 'BERJALAN' } });
    if (!m) throw new NotFoundException('Tidak ada musyawarah yang berjalan.');
    if (userId !== m.mediatorId) throw new ForbiddenException('Hanya penengah yang dapat menutup musyawarah.');
    if (!resolution?.trim()) throw new BadRequestException('Tuliskan hasil musyawarah — ini dokumen pertanggungjawaban.');
    const d = await this.loadDeal(dealId);
    const action: DealAction = outcome === 'SELESAI' ? 'resolve_musyawarah' : 'escalate_admin';
    const res = nextDealStatus(this.shape(d, d.listing.mode), action, 'owner');
    if (!res.ok) throw new BadRequestException(res.error);
    await this.prisma.$transaction(async (tx) => {
      await tx.marketDeal.update({ where: { id: dealId }, data: { status: res.status } });
      await tx.marketMediation.update({
        where: { id: m.id },
        data: { status: outcome, resolution: resolution.trim(), closedAt: new Date() },
      });
      if (res.status === 'SELESAI') {
        const ids = [d.listingId, ...(d.swapListingId ? [d.swapListingId] : [])];
        await tx.marketListing.updateMany({ where: { id: { in: ids } }, data: { status: 'SELESAI' } });
        void this.awardDealPoints(d as never);
      }
    });
    for (const uid of [d.ownerId, d.requesterId]) {
      await this.notification.create({
        userId: uid,
        type: 'MUSAWARAH' as never,
        title: outcome === 'SELESAI' ? 'Musyawarah selesai' : 'Musyawarah diteruskan ke admin',
        message: outcome === 'SELESAI'
          ? 'Musyawarah kesepakatan Anda telah selesai dengan kesepakatan bersama.'
          : 'Musyawarah tidak mencapai sepakat — admin Digsan akan meninjau.',
        data: { dealId },
      }).catch(() => undefined);
    }
    return { ok: true, status: res.status };
  }

  /** Mediator yang ditunjuk dapat membaca kesepakatan yang ditengahinya. */
  async getDealForMediator(userId: string, dealId: string) {
    const m = await this.prisma.marketMediation.findFirst({ where: { dealId }, orderBy: { createdAt: 'desc' } });
    if (!m || m.mediatorId !== userId) throw new NotFoundException('Kesepakatan tidak ditemukan.');
    const d = await this.loadDeal(dealId);
    return { ...d, myRole: 'mediator' as const, mediation: m };
  }

  // ─── MK-11: statistik reputasi berupa fakta (tanpa bintang) ───────────

  async reputationOf(userId: string) {
    const deals = await this.prisma.marketDeal.findMany({
      where: { OR: [{ ownerId: userId }, { requesterId: userId }] },
      select: { status: true, dueAt: true, updatedAt: true, handovers: { select: { kind: true, confirmedByOwnerAt: true, confirmedByRequesterAt: true } } },
    });
    const selesai = deals.filter((x) => x.status === 'SELESAI');
    let tepatWaktu = 0;
    for (const x of selesai) {
      if (!x.dueAt) { tepatWaktu++; continue; } // tanpa tempo tidak ada keterlambatan
      const kembali = x.handovers.find((h) => h.kind === 'KEMBALI');
      const doneAt = kembali?.confirmedByOwnerAt && kembali?.confirmedByRequesterAt
        ? new Date(Math.max(new Date(kembali.confirmedByOwnerAt).getTime(), new Date(kembali.confirmedByRequesterAt).getTime()))
        : x.updatedAt;
      if (doneAt <= x.dueAt) tepatWaktu++;
    }
    const thanks = await this.prisma.marketThanks.count({ where: { toId: userId } });
    return {
      kesepakatanSelesai: selesai.length,
      tepatWaktu,
      ucapanTerimaKasih: thanks,
      // sengaja: TIDAK ada rating bintang — reputasi berupa fakta (P7)
    };
  }

  // ─── MK-11: pengingat jatuh tempo (dipindai berkala) ──────────────────

  /** Pindai kesepakatan berjalan + ledger: H-1 tempo & terlambat. Idempoten via cek notifikasi. */
  async scanReminders(now = new Date()) {
    const window48 = new Date(now.getTime() + 48 * 3600 * 1000);
    const running = await this.prisma.marketDeal.findMany({
      where: { status: 'BERLANGSUNG', dueAt: { not: null } },
      include: { listing: { select: { title: true } } },
    });
    let sent = 0;
    for (const d of running) {
      const due = d.dueAt!;
      const isLate = due.getTime() < now.getTime();
      const isH1 = !isLate && due.getTime() <= window48.getTime();
      if (!isLate && !isH1) continue;
      const kind = isLate ? 'late' : 'h1';
      const dup = await this.prisma.notification.count({
        where: {
          userId: d.requesterId, type: 'MARKET_REMINDER',
          createdAt: { gte: new Date(now.getTime() - 20 * 3600 * 1000) },
          data: { path: ['reminderKey'], equals: `${d.id}:${kind}` },
        },
      }).catch(() => 1);
      if (dup) continue;
      const daysLate = isLate ? Math.floor((now.getTime() - due.getTime()) / 86400000) : 0;
      await this.notification.create({
        userId: d.requesterId,
        type: 'MARKET_REMINDER' as never,
        title: isLate ? 'Pengembalian terlambat' : 'Pengembalian esok hari',
        message: isLate
          ? `"${d.listing.title}" telah melewati tempo ${daysLate} hari. Kabari pemiliknya — keluarga memahami bila diberi tahu.`
          : `"${d.listing.title}" jatuh tempo esok hari. Siapkan pengembaliannya, semoga dimudahkan.`,
        data: { dealId: d.id, reminderKey: `${d.id}:${kind}` },
      }).catch(() => undefined);
      sent++;
    }
    // MK-10: pengingat ledger jatuh tempo — sekali per hari per catatan
    const ledgers = await this.prisma.familyLedger.findMany({
      where: { status: 'DIKONFIRMASI', dueAt: { not: null, lte: window48 } },
    });
    for (const l of ledgers) {
      const dup = await this.prisma.notification.count({
        where: {
          userId: l.debtorId, type: 'LEDGER_REMINDER',
          createdAt: { gte: new Date(now.getTime() - 20 * 3600 * 1000) },
          data: { path: ['ledgerId'], equals: l.id },
        },
      }).catch(() => 1);
      if (dup) continue;
      const daysLate = l.dueAt!.getTime() < now.getTime()
        ? Math.floor((now.getTime() - l.dueAt!.getTime()) / 86400000) : 0;
      await this.notification.create({
        userId: l.debtorId,
        type: 'LEDGER_REMINDER' as never,
        title: 'Pengingat santun pinjaman keluarga',
        message: gentleReminderText({ amount: Number(l.amount), daysLate }),
        data: { ledgerId: l.id },
      }).catch(() => undefined);
      sent++;
    }
    return { sent };
  }
}
