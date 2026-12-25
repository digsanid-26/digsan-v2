import { Injectable, NotFoundException, ForbiddenException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { validateLedgerInput, nextLedgerStatus, gentleReminderText, type LedgerStatus } from './family-ledger.util';

/**
 * MK-10 — catatan utang-piutang keluarga. PRIVAT dua pihak secara konstruksi:
 * semua baca/tulis berjangkar creditorId/debtorId pemanggil, TIDAK ADA endpoint
 * admin/publik sama sekali (menunggu pembuktian di verify-market.js).
 * Tanpa bunga — struktural; tanpa aliran dana.
 */
@Injectable()
export class FamilyLedgerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notification: NotificationService,
  ) {}

  private partyOf(entry: { creditorId: string; debtorId: string }, userId: string): 'creditor' | 'debtor' | null {
    if (entry.creditorId === userId) return 'creditor';
    if (entry.debtorId === userId) return 'debtor';
    return null;
  }

  /** Buat catatan — oleh kreditur (menagihkan) atau debitur (pengakuan). */
  async create(userId: string, body: {
    otherUserId: string; iAm: 'creditor' | 'debtor';
    amount: number; note?: string; dueAt?: string | null;
    interestRate?: number | null; interest?: number | null;
  }) {
    const valid = validateLedgerInput(body);
    if (!valid.ok) throw new BadRequestException(valid.error);
    if (body.otherUserId === userId) throw new BadRequestException('Tidak dapat mencatat utang kepada diri sendiri.');
    const other = await this.prisma.user.findUnique({ where: { id: body.otherUserId }, select: { id: true, name: true } });
    if (!other) throw new BadRequestException('Pihak lawan tidak ditemukan.');
    const creditorId = body.iAm === 'creditor' ? userId : body.otherUserId;
    const debtorId = body.iAm === 'debtor' ? userId : body.otherUserId;
    const entry = await this.prisma.familyLedger.create({
      data: {
        creditorId, debtorId,
        amount: body.amount,
        note: body.note?.trim() || null,
        dueAt: body.dueAt ? new Date(body.dueAt) : null,
      },
    });
    // kabari pihak lawan — mereka yang harus mengonfirmasi
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    await this.notification.create({
      userId: body.otherUserId,
      type: 'LEDGER_NOTICE' as never,
      title: 'Catatan pinjaman keluarga baru',
      message: `${me?.name ?? 'Keluarga Anda'} mencatat pinjaman Rp ${body.amount.toLocaleString('id-ID')} yang melibatkan Anda. Mohon periksa dan konfirmasi bila benar.`,
      data: { ledgerId: entry.id },
    }).catch(() => undefined);
    return entry;
  }

  /** Daftar catatan saya — dua arah, dengan peran. */
  async mine(userId: string) {
    const rows = await this.prisma.familyLedger.findMany({
      where: { OR: [{ creditorId: userId }, { debtorId: userId }] },
      orderBy: { updatedAt: 'desc' },
    });
    const ids = [...new Set(rows.flatMap((r) => [r.creditorId, r.debtorId]).filter((id) => id !== userId))];
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, avatar: true } });
    const nameOf = new Map(users.map((u) => [u.id, u]));
    return rows.map((r) => {
      const role = r.creditorId === userId ? 'creditor' : 'debtor';
      const otherId = role === 'creditor' ? r.debtorId : r.creditorId;
      return { ...r, myRole: role, otherParty: nameOf.get(otherId) ?? null };
    });
  }

  async get(userId: string, id: string) {
    const entry = await this.prisma.familyLedger.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Catatan tidak ditemukan.');
    const role = this.partyOf(entry, userId);
    if (!role) throw new NotFoundException('Catatan tidak ditemukan.'); // privat: jangan bocorkan
    return { ...entry, myRole: role };
  }

  /** Konfirmasi catatan — oleh pihak yang BUKAN pembuat. Service tahu siapa pembuat? Tidak disimpan —
   *  aturan sederhananya: konfirmasi pertama boleh oleh pihak mana pun selama belum dikonfirmasi,
   *  tetapi tidak boleh dua kali. Kreditur/debitur yang membuat dianggap sudah menyetujui isinya. */
  async confirm(userId: string, id: string) {
    const entry = await this.prisma.familyLedger.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Catatan tidak ditemukan.');
    const role = this.partyOf(entry, userId);
    if (!role) throw new NotFoundException('Catatan tidak ditemukan.');
    const res = nextLedgerStatus(entry.status as LedgerStatus, 'confirm', role);
    if (!res.ok) throw new BadRequestException(res.error);
    return this.prisma.familyLedger.update({
      where: { id },
      data: { status: 'DIKONFIRMASI', confirmedByDebtorAt: role === 'debtor' ? new Date() : entry.confirmedByDebtorAt },
    });
  }

  /** Lunasi — kreditur menyatakan menerima (langsung), debitur mengklaim (perlu konfirmasi kreditur). */
  async settle(userId: string, id: string) {
    const entry = await this.prisma.familyLedger.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Catatan tidak ditemukan.');
    const role = this.partyOf(entry, userId);
    if (!role) throw new NotFoundException('Catatan tidak ditemukan.');
    const res = nextLedgerStatus(entry.status as LedgerStatus, 'settle', role);
    if (!res.ok) throw new BadRequestException(res.error);
    if (res.needsCounterpart) {
      // debitur mengklaim lunas — minta kreditur mengonfirmasi lewat notifikasi
      const debtor = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
      await this.notification.create({
        userId: entry.creditorId,
        type: 'LEDGER_NOTICE' as never,
        title: 'Klaim pelunasan pinjaman keluarga',
        message: `${debtor?.name ?? 'Keluarga Anda'} menyatakan telah melunasi Rp ${Number(entry.amount).toLocaleString('id-ID').replace(',', '.')}. Bila benar sudah diterima, tandai lunas di catatan Anda.`,
        data: { ledgerId: entry.id },
      }).catch(() => undefined);
      return { ok: true, menungguKreditur: true, message: 'Klaim Anda diteruskan — kreditur yang menandai lunas setelah memeriksa.' };
    }
    return this.prisma.familyLedger.update({
      where: { id },
      data: { status: 'LUNAS', settledAt: new Date() },
    });
  }

  async cancel(userId: string, id: string) {
    const entry = await this.prisma.familyLedger.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Catatan tidak ditemukan.');
    const role = this.partyOf(entry, userId);
    if (!role) throw new NotFoundException('Catatan tidak ditemukan.');
    const res = nextLedgerStatus(entry.status as LedgerStatus, 'cancel', role);
    if (!res.ok) throw new BadRequestException(res.error);
    return this.prisma.familyLedger.update({ where: { id }, data: { status: 'BATAL' } });
  }

  /** Pengingat santun manual — kreditur mengetuk debitur, cooldown 3 hari. */
  async remind(userId: string, id: string) {
    const entry = await this.prisma.familyLedger.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Catatan tidak ditemukan.');
    if (entry.creditorId !== userId) throw new ForbiddenException('Hanya pemberi pinjaman yang dapat mengingatkan.');
    if (entry.status !== 'DIKONFIRMASI') throw new BadRequestException('Hanya catatan berjalan yang dapat diingatkan.');
    // cooldown: cari notifikasi serupa dalam 3 hari
    const since = new Date(Date.now() - 3 * 24 * 3600 * 1000);
    const recent = await this.prisma.notification.count({
      where: {
        userId: entry.debtorId, type: 'LEDGER_REMINDER',
        createdAt: { gte: since },
        data: { path: ['ledgerId'], equals: entry.id },
      },
    }).catch(() => 0);
    if (recent > 0) throw new ConflictException('Pengingat sudah dikirim baru-baru ini — beri jeda, musyawarah lebih baik dari desakan.');
    const lateDays = entry.dueAt ? Math.max(0, Math.floor((Date.now() - entry.dueAt.getTime()) / 86400000)) : 0;
    await this.notification.create({
      userId: entry.debtorId,
      type: 'LEDGER_REMINDER' as never,
      title: 'Pengingat santun dari keluarga',
      message: gentleReminderText({ amount: Number(entry.amount), daysLate: lateDays }),
      data: { ledgerId: entry.id },
    });
    return { ok: true };
  }
}
