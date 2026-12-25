/**
 * Modul Ibadah (Muhasabah Pribadi) — layanan inti Tahap 1.
 *
 * Pagar ruh fitur (docs/build-fitur-ibadah.md §1) yang dijaga di sini:
 * 1. PRIVAT MUTLAK — setiap metode berjangkar userId pemilik; tidak ada
 *    endpoint agregat/leaderboard/publik sama sekali.
 * 2. Catatan (note) terenkripsi per pengguna (IB-02) — yang disimpan dan
 *    dibaca SQL mentah hanyalah ciphertext.
 * 3. Angka TIDAK menyentuh tabel Point gamifikasi dan tidak bisa ditukar.
 * 4. Hapus total = benar-benar menghapus baris (bukan soft delete).
 */
import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { deriveUserKey, encryptNote, decryptNote, loadMasterKey } from './ibadah-crypto.util';
import { validateRule } from './ibadah-schedule.util';
import {
  sumPeriod, dayRange, weekRange, monthRange, yearRange,
  currentStreak, unlockedBadges, ScoreLog, WorshipKind,
} from './ibadah-score.util';


/** Rentang sehari penuh untuk N hari sebelum tanggal acuan. */
function rangeOf(dayRangeFn: (d: Date) => { start: Date; end: Date }, ref: Date, backDays: number): [Date, Date] {
  const d = new Date(ref);
  d.setDate(d.getDate() - backDays);
  const r = dayRangeFn(d);
  return [r.start, r.end];
}

@Injectable()
export class IbadahService {
  private readonly masterKey: Buffer;

  constructor(private prisma: PrismaService) {
    this.masterKey = loadMasterKey();
  }

  private userKey(userId: string): Buffer {
    return deriveUserKey(this.masterKey, userId);
  }

  private decrypt(userId: string, ciphertext: string | null): string | null {
    if (!ciphertext) return null;
    return decryptNote(this.userKey(userId), ciphertext);
  }

  // ─── Agama & template (draf menunggu peninjau) ───

  async religions() {
    const rows = await this.prisma.religion.findMany({
      include: {
        templates: {
          where: { version: 1 },
          orderBy: [{ kind: 'asc' }, { key: 'asc' }],
        },
      },
      orderBy: { key: 'asc' },
    });
    return rows.map((r) => ({
      key: r.key,
      name: r.name,
      templates: r.templates.map((t) => ({
        id: t.id,
        key: t.key,
        name: t.name,
        kind: t.kind,
        defaultWeight: t.defaultWeight,
        unit: t.unit,
        draft: !t.approvedByBoardAt, // "menunggu peninjau" sampai IB-10
      })),
    }));
  }

  // ─── Pengaturan ───

  async getSettings(userId: string) {
    const s = await this.prisma.userWorshipSettings.findUnique({ where: { userId } });
    if (!s) return { religionKey: null, minusEnabled: false, timezone: 'Asia/Jakarta', lat: null, lng: null, quietStart: null, quietEnd: null, configured: false };
    return {
      religionKey: s.religionKey,
      minusEnabled: s.minusEnabled,
      timezone: s.timezone,
      lat: s.lat,
      lng: s.lng,
      quietStart: s.quietStart,
      quietEnd: s.quietEnd,
      configured: true,
    };
  }

  async putSettings(userId: string, body: {
    religionKey?: string | null;
    minusEnabled?: boolean;
    timezone?: string;
    quietStart?: string | null;
    quietEnd?: string | null;
    lat?: number | null;
    lng?: number | null;
  }) {
    if (body.religionKey) {
      const rel = await this.prisma.religion.findUnique({ where: { key: body.religionKey } });
      if (!rel) throw new BadRequestException('Agama tidak dikenal');
    }
    const data: Record<string, unknown> = {};
    if (body.religionKey !== undefined) data.religionKey = body.religionKey;
    if (body.minusEnabled !== undefined) data.minusEnabled = body.minusEnabled;
    if (body.timezone !== undefined) data.timezone = body.timezone;
    if (body.quietStart !== undefined) data.quietStart = body.quietStart;
    if (body.quietEnd !== undefined) data.quietEnd = body.quietEnd;
    // koordinat dibulatkan 2 desimal (~1 km) — cukup untuk waktu salat,
    // terlalu kasar untuk mengidentifikasi rumah
    if (body.lat !== undefined) data.lat = body.lat == null ? null : Math.round(body.lat * 100) / 100;
    if (body.lng !== undefined) data.lng = body.lng == null ? null : Math.round(body.lng * 100) / 100;
    const s = await this.prisma.userWorshipSettings.upsert({
      where: { userId },
      update: data,
      create: { userId, ...data } as never,
    });

    // Saat agama pertama dipilih, isi butir bawaan agama itu (kecuali MINUS
    // bila pengurang dimatikan — pengguna menambahkannya sendiri bila mau).
    if (body.religionKey) {
      const existing = await this.prisma.userWorshipItem.count({ where: { userId } });
      if (existing === 0) {
        const minusOn = body.minusEnabled ?? s.minusEnabled;
        const templates = await this.prisma.worshipTemplate.findMany({
          where: { religionKey: body.religionKey, version: 1 },
        });
        await this.prisma.userWorshipItem.createMany({
          data: templates
            .filter((t) => t.kind !== 'MINUS' || minusOn)
            .map((t) => ({
              userId,
              templateId: t.id,
              kind: t.kind,
              weight: t.defaultWeight,
            })),
        });
      }
    }
    return this.getSettings(userId);
  }

  // ─── Butir ibadah ───

  async items(userId: string) {
    const rows = await this.prisma.userWorshipItem.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    const templateIds = rows.map((r) => r.templateId).filter(Boolean) as string[];
    const templates = templateIds.length
      ? await this.prisma.worshipTemplate.findMany({ where: { id: { in: templateIds } } })
      : [];
    const tmap = new Map(templates.map((t) => [t.id, t]));
    return rows.map((r) => ({
      id: r.id,
      templateId: r.templateId,
      name: r.customName ?? tmap.get(r.templateId ?? '')?.name ?? '(template dihapus)',
      kind: r.kind,
      weight: r.weight,
      hidden: r.hidden,
      target: r.target,
      unit: tmap.get(r.templateId ?? '')?.unit ?? null,
      custom: !r.templateId,
    }));
  }

  async addItem(userId: string, body: {
    templateId?: string;
    customName?: string;
    kind?: WorshipKind;
    weight?: number;
    target?: number;
  }) {
    if (body.templateId) {
      const t = await this.prisma.worshipTemplate.findUnique({ where: { id: body.templateId } });
      if (!t) throw new NotFoundException('Template tidak ditemukan');
      if (t.kind === 'MINUS') {
        const s = await this.getSettings(userId);
        if (!s.minusEnabled) throw new BadRequestException('Fitur pengurang sedang nonaktif — aktifkan di pengaturan bila Anda menghendakinya');
      }
      return this.prisma.userWorshipItem.create({
        data: {
          userId,
          templateId: t.id,
          kind: t.kind,
          weight: body.weight ?? t.defaultWeight,
          target: body.target ?? null,
        },
      });
    }
    if (!body.customName?.trim()) throw new BadRequestException('Nama ibadah kustom wajib diisi');
    const kind = body.kind ?? 'PLUS';
    if (kind === 'MINUS') {
      const s = await this.getSettings(userId);
      if (!s.minusEnabled) throw new BadRequestException('Fitur pengurang sedang nonaktif — aktifkan di pengaturan bila Anda menghendakinya');
    }
    if (!['PLUS', 'MINUS', 'REPENT'].includes(kind)) throw new BadRequestException('Jenis tidak dikenal');
    return this.prisma.userWorshipItem.create({
      data: {
        userId,
        customName: body.customName.trim(),
        kind,
        weight: body.weight ?? 1,
        target: body.target ?? null,
      },
    });
  }

  async updateItem(userId: string, id: string, body: { weight?: number; target?: number | null; hidden?: boolean; customName?: string }) {
    const item = await this.prisma.userWorshipItem.findUnique({ where: { id } });
    if (!item || item.userId !== userId) throw new NotFoundException('Butir tidak ditemukan');
    const data: Record<string, unknown> = {};
    if (body.weight !== undefined) data.weight = body.weight;
    if (body.target !== undefined) data.target = body.target;
    if (body.hidden !== undefined) data.hidden = body.hidden;
    if (body.customName !== undefined && !item.templateId) data.customName = body.customName.trim();
    return this.prisma.userWorshipItem.update({ where: { id }, data });
  }

  /** Hapus butir beserta SELURuh riwayatnya — permanen, sesuai janji privasi. */
  async deleteItem(userId: string, id: string) {
    const item = await this.prisma.userWorshipItem.findUnique({ where: { id } });
    if (!item || item.userId !== userId) throw new NotFoundException('Butir tidak ditemukan');
    await this.prisma.userWorshipItem.delete({ where: { id } }); // cascade menghapus log & jadwal
    return { deleted: true };
  }

  // ─── Catatan ───

  // ─── Catatan ───

  async log(userId: string, body: { itemId: string; at?: string; quantity?: number; note?: string }) {
    const item = await this.prisma.userWorshipItem.findUnique({ where: { id: body.itemId } });
    if (!item || item.userId !== userId) throw new NotFoundException('Butir tidak ditemukan');
    if (item.kind === 'MINUS') {
      const s = await this.getSettings(userId);
      if (!s.minusEnabled) throw new BadRequestException('Fitur pengurang nonaktif');
    }
    const quantity = body.quantity ?? 1;
    if (quantity <= 0 || quantity > 1000) throw new BadRequestException('Jumlah tidak wajar');
    const row = await this.prisma.worshipLog.create({
      data: {
        userId,
        itemId: item.id,
        at: body.at ? new Date(body.at) : new Date(),
        quantity,
        weight: item.weight, // snapshot — perubahan bobot tak mengubah masa lalu
        note: body.note?.trim() ? encryptNote(this.userKey(userId), body.note.trim()) : null,
      },
    });
    return { id: row.id, at: row.at };
  }

  async logs(userId: string, from?: string, to?: string, itemId?: string) {
    const rows = await this.prisma.worshipLog.findMany({
      where: {
        userId,
        ...(itemId ? { itemId } : {}),
        ...(from || to ? { at: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lt: new Date(to) } : {}) } } : {}),
      },
      include: { item: true },
      orderBy: { at: 'desc' },
      take: 500,
    });
    const templateIds = rows.map((r) => r.item.templateId).filter(Boolean) as string[];
    const templates = templateIds.length
      ? await this.prisma.worshipTemplate.findMany({ where: { id: { in: templateIds } } })
      : [];
    const tmap = new Map(templates.map((t) => [t.id, t]));
    return rows.map((r) => ({
      id: r.id,
      itemId: r.itemId,
      itemName: r.item.customName ?? tmap.get(r.item.templateId ?? '')?.name ?? '(terhapus)',
      kind: r.item.kind,
      at: r.at,
      quantity: r.quantity,
      weight: r.weight,
      value: r.weight * r.quantity,
      note: this.decrypt(userId, r.note),
      verifiedBy: r.verifiedBy,
    }));
  }

  async deleteLog(userId: string, id: string) {
    const row = await this.prisma.worshipLog.findUnique({ where: { id } });
    if (!row || row.userId !== userId) throw new NotFoundException('Catatan tidak ditemukan');
    await this.prisma.worshipLog.delete({ where: { id } });
    return { deleted: true };
  }

  // ─── Ringkasan tiga angka + streak ───

  /**
   * tzOffsetMin = menit offset zona waktu pemakai dari UTC (mis. WIB = 420).
   * Indonesia tanpa DST sehingga offset tetap sah. Log dan rentang sama-sama
   * digeser ke waktu lokal pemakai supaya batas hari tepat.
   */
  async summary(userId: string, tzOffsetMin = 420) {
    const settings = await this.getSettings(userId);
    const rows = await this.prisma.worshipLog.findMany({
      where: { userId },
      select: { at: true, weight: true, quantity: true, item: { select: { kind: true } } },
    });
    const shift = tzOffsetMin * 60_000;
    const logs: ScoreLog[] = rows.map((r) => ({
      at: new Date(r.at.getTime() + shift),
      kind: r.item.kind as WorshipKind,
      weight: r.weight,
      quantity: r.quantity,
    }));
    const todayLocal = new Date(Date.now() + shift);
    const minus = settings.minusEnabled;

    const day = dayRange(todayLocal);
    const week = weekRange(todayLocal);
    const month = monthRange(todayLocal);
    const year = yearRange(todayLocal);

    const streak = currentStreak(logs, todayLocal);
    return {
      configured: settings.configured,
      religionKey: settings.religionKey,
      minusEnabled: minus,
      periods: {
        day: sumPeriod(logs, day.start, day.end, minus),
        week: sumPeriod(logs, week.start, week.end, minus),
        month: sumPeriod(logs, month.start, month.end, minus),
        year: sumPeriod(logs, year.start, year.end, minus),
      },
      streak,
      badges: unlockedBadges(streak),
      // Perbandingan skor sehari penuh: kemarin, hari yang sama pekan lalu,
      // dan hari yang sama bulan lalu (D-30 sebagai pendekatan yang jujur —
      // bulan kalender tidak seragam panjangnya).
      perbandingan: {
        kemarin: sumPeriod(logs, ...rangeOf(dayRange, todayLocal, 1), minus),
        mingguLalu: sumPeriod(logs, ...rangeOf(dayRange, todayLocal, 7), minus),
        bulanLalu: sumPeriod(logs, ...rangeOf(dayRange, todayLocal, 30), minus),
      },
    };
  }

  // ─── Hapus total & ekspor (UU PDP) ───

  // ─── Jadwal (IB-08). Server hanya MENYIMPAN aturan — resolusi waktu salat
  // dan hijriah terjadi di perangkat (IB-09), sehingga tidak ada jadwal yang
  // diproses server maupun dikirim ke server push. ───

  async schedules(userId: string) {
    const rows = await this.prisma.worshipSchedule.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    const itemIds = [...new Set(rows.map((r) => r.itemId))];
    const items = itemIds.length
      ? await this.prisma.userWorshipItem.findMany({ where: { id: { in: itemIds } } })
      : [];
    const templates = items.length
      ? await this.prisma.worshipTemplate.findMany({ where: { id: { in: items.map((i) => i.templateId).filter(Boolean) as string[] } } })
      : [];
    const imap = new Map(items.map((i) => [i.id, i]));
    const tmap = new Map(templates.map((t) => [t.id, t]));
    return rows.map((r) => {
      const item = imap.get(r.itemId);
      return {
        id: r.id,
        itemId: r.itemId,
        itemName: item ? (item.customName ?? tmap.get(item.templateId ?? '')?.name ?? '(template dihapus)') : '(butir dihapus)',
        rule: r.rule,
        reminder: r.reminder,
      };
    });
  }

  async addSchedule(userId: string, body: { itemId: string; rule: unknown; reminder?: boolean }) {
    const item = await this.prisma.userWorshipItem.findFirst({ where: { id: body.itemId, userId } });
    if (!item) throw new NotFoundException('Butir tidak ditemukan');
    let rule;
    try {
      rule = validateRule(body.rule);
    } catch (e) {
      throw new BadRequestException(`Aturan tidak valid: ${(e as Error).message}`);
    }
    const count = await this.prisma.worshipSchedule.count({ where: { userId } });
    if (count >= 50) throw new BadRequestException('Maksimal 50 jadwal per pengguna');
    const row = await this.prisma.worshipSchedule.create({
      data: { userId, itemId: item.id, rule: rule as object, reminder: body.reminder ?? true },
    });
    return { id: row.id };
  }

  async updateSchedule(userId: string, id: string, body: { rule?: unknown; reminder?: boolean }) {
    const row = await this.prisma.worshipSchedule.findFirst({ where: { id, userId } });
    if (!row) throw new NotFoundException('Jadwal tidak ditemukan');
    const data: Record<string, unknown> = {};
    if (body.reminder !== undefined) data.reminder = body.reminder;
    if (body.rule !== undefined) {
      try {
        data.rule = validateRule(body.rule) as object;
      } catch (e) {
        throw new BadRequestException(`Aturan tidak valid: ${(e as Error).message}`);
      }
    }
    await this.prisma.worshipSchedule.update({ where: { id }, data });
    return { ok: true };
  }

  async deleteSchedule(userId: string, id: string) {
    const row = await this.prisma.worshipSchedule.findFirst({ where: { id, userId } });
    if (!row) throw new NotFoundException('Jadwal tidak ditemukan');
    await this.prisma.worshipSchedule.delete({ where: { id } });
    return { ok: true };
  }

  /** Hapus total BUKAN soft delete — baris benar-benar hilang dari basis data. */
  async eraseAll(userId: string) {
    const [logs, schedules, items, settings] = await this.prisma.$transaction([
      this.prisma.worshipLog.deleteMany({ where: { userId } }),
      this.prisma.worshipSchedule.deleteMany({ where: { userId } }),
      this.prisma.userWorshipItem.deleteMany({ where: { userId } }),
      this.prisma.userWorshipSettings.deleteMany({ where: { userId } }),
    ]);
    return { erased: { logs: logs.count, schedules: schedules.count, items: items.count, settings: settings.count } };
  }

  async exportData(userId: string) {
    const settings = await this.getSettings(userId);
    const items = await this.items(userId);
    const logs = await this.logs(userId);
    return {
      exportedAt: new Date().toISOString(),
      settings,
      items,
      logs,
      note: 'Seluruh data ibadah Anda. Catatan didekripsi khusus untuk Anda — jaga berkas ini baik-baik.',
    };
  }
}
