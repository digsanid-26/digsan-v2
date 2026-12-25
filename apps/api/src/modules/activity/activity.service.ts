import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { decryptNote, deriveUserKey, loadMasterKey } from '../ibadah/ibadah-crypto.util';

/**
 * Lini masa aktivitas NYATA milik pengguna sendiri (/activity).
 * Pagar yang dijaga:
 * - hanya aktivitas pemilik akun — tidak ada aktivitas orang lain di sini
 * - catatan muhasabah ibadah tetap terenkripsi di DB; didekripsi di sini
 *   khusus untuk pemiliknya, sama seperti endpoint /ibadah/logs
 * - tidak ada penulisan apa pun — murni agregasi baca
 */

export interface ActivityItem {
  kind: 'ibadah' | 'poin' | 'badge' | 'market' | 'kerja';
  title: string;
  meta: string;
  detail?: string;
  at: string;
}

const MARKET_STATUS_LABEL: Record<string, string> = {
  DIAJUKAN: 'Pengajuan kesepakatan',
  DISEPAKATI: 'Kesepakatan disetujui',
  BERLANGSUNG: 'masa pinjam/sewa berlangsung',
  SELESAI: 'Kesepakatan selesai',
  BATAL: 'Kesepakatan dibatalkan',
  MUSYAWARAH: 'Kesepakatan dalam musyawarah',
};

const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pesanan dibuat',
  WAITING_WORKER: 'menunggu pekerja',
  CONFIRMED: 'Pesanan dikonfirmasi pekerja',
  IN_PROGRESS: 'Pesanan sedang dikerjakan',
  COMPLETED: 'Pesanan selesai',
  CANCELLED: 'Pesanan dibatalkan',
};

@Injectable()
export class ActivityService {
  constructor(private prisma: PrismaService) {}

  async feed(userId: string): Promise<ActivityItem[]> {
    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const [worship, points, badges, deals, ordersAsCustomer, workerProfile] = await Promise.all([
      this.prisma.worshipLog.findMany({
        where: { userId, at: { gte: since } },
        include: { item: true },
        orderBy: { at: 'desc' },
        take: 30,
      }),
      this.prisma.point.findMany({
        where: { userId, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.prisma.userBadge.findMany({
        where: { userId, earnedAt: { gte: since } },
        include: { badge: { select: { name: true } } },
        orderBy: { earnedAt: 'desc' },
        take: 10,
      }),
      this.prisma.marketDeal.findMany({
        where: { OR: [{ ownerId: userId }, { requesterId: userId }], updatedAt: { gte: since } },
        include: { listing: { select: { title: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 20,
      }),
      this.prisma.jobOrder.findMany({
        where: { customerId: userId, updatedAt: { gte: since } },
        orderBy: { updatedAt: 'desc' },
        take: 20,
      }),
      this.prisma.jobWorkerProfile.findUnique({ where: { userId }, select: { id: true } }),
    ]);
    const ordersAsWorker = workerProfile
      ? await this.prisma.jobOrder.findMany({
          where: { providerId: workerProfile.id, updatedAt: { gte: since } },
          orderBy: { updatedAt: 'desc' },
          take: 20,
        })
      : [];

    const items: ActivityItem[] = [];

    // ── Ibadah (pribadi) — skor sesuai snapshot bobot; nada tetap santun ──
    let userKey: Buffer | null = null;
    try {
      userKey = deriveUserKey(loadMasterKey(), userId);
    } catch {
      userKey = null; // dev tanpa kunci — catatan disembunyikan, entri tetap tampil
    }
    const templateIds = [...new Set(worship.map((w) => w.item.templateId).filter(Boolean))] as string[];
    const templates = templateIds.length
      ? await this.prisma.worshipTemplate.findMany({ where: { id: { in: templateIds } }, select: { id: true, name: true } })
      : [];
    const tmap = new Map(templates.map((t) => [t.id, t.name]));
    const itemName = (w: (typeof worship)[number]) =>
      w.item.customName ?? tmap.get(w.item.templateId ?? '') ?? 'ibadah';

    for (const w of worship) {
      const plus = w.weight * w.quantity;
      const isMinus = w.item.kind === 'MINUS';
      const signed = isMinus ? -plus : plus;
      let noteSnippet: string | undefined;
      if (userKey && w.note) {
        const plain = decryptNote(userKey, w.note);
        if (plain) noteSnippet = plain.length > 80 ? `${plain.slice(0, 80)}…` : plain;
      }
      items.push({
        kind: 'ibadah',
        title: isMinus
          ? `Anda mencatat muhasabah: ${itemName(w)}`
          : `Anda mendapat ${signed} poin ibadah dari ${itemName(w)}`,
        meta: 'Ibadah Pribadi',
        detail: noteSnippet,
        at: w.at.toISOString(),
      });
    }

    // ── Poin gamifikasi ──
    for (const p of points) {
      items.push({
        kind: 'poin',
        title: `${p.amount >= 0 ? '+' : ''}${p.amount} poin ${p.type}${p.reason ? ` — ${p.reason}` : ''}`,
        meta: 'Gamifikasi',
        at: p.createdAt.toISOString(),
      });
    }

    // ── Badge ──
    for (const b of badges) {
      items.push({
        kind: 'badge',
        title: `Anda memperoleh lencana "${b.badge.name}"`,
        meta: 'Gamifikasi',
        at: b.earnedAt.toISOString(),
      });
    }

    // ── Market — kejadian berarti per kesepakatan ──
    for (const d of deals) {
      const peran = d.ownerId === userId ? 'pemilik' : 'penawar';
      if (d.createdAt >= since) {
        items.push({
          kind: 'market',
          title: `${MARKET_STATUS_LABEL.DIAJUKAN} "${d.listing.title}" sebagai ${peran}`,
          meta: 'Market Keluarga',
          at: d.createdAt.toISOString(),
        });
      }
      if (d.status !== 'DIAJUKAN' && d.updatedAt >= since && d.updatedAt.getTime() !== d.createdAt.getTime()) {
        items.push({
          kind: 'market',
          title: `${MARKET_STATUS_LABEL[d.status] ?? `Status ${d.status}`} — "${d.listing.title}"`,
          meta: 'Market Keluarga',
          at: d.updatedAt.toISOString(),
        });
      }
    }

    // ── Kerja ──
    for (const o of [...ordersAsCustomer, ...ordersAsWorker]) {
      const role = o.customerId === userId ? 'sebagai pelanggan' : 'sebagai pekerja';
      if (o.createdAt >= since) {
        items.push({
          kind: 'kerja',
          title: `Pesanan #${o.orderNumber} (${o.serviceName ?? 'layanan'}) dibuat ${role}`,
          meta: 'Digsan Kerja',
          at: o.createdAt.toISOString(),
        });
      }
      if (['COMPLETED', 'CANCELLED', 'IN_PROGRESS', 'CONFIRMED'].includes(o.status) && o.updatedAt.getTime() !== o.createdAt.getTime()) {
        items.push({
          kind: 'kerja',
          title: `${ORDER_STATUS_LABEL[o.status] ?? o.status} — #${o.orderNumber} (${o.serviceName ?? 'layanan'})`,
          meta: 'Digsan Kerja',
          at: o.updatedAt.toISOString(),
        });
      }
    }

    return items
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 60);
  }
}
