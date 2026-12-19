import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import {
  CreditConfig, DEFAULT_CREDIT_CONFIG, balanceOf, creditsForCost, expiryFor,
  quotaExpiryAmount, refKey, settleAdjustment, validateExchange,
} from './ai-credit.util';

/** 402 — saldo kurang adalah keadaan pengguna, bukan kesalahan server. */
export class InsufficientCreditsError extends HttpException {
  constructor(public readonly balance: number, public readonly needed: number) {
    super(`Kredit AI tidak cukup — saldo ${balance}, dibutuhkan ${needed}`, HttpStatus.PAYMENT_REQUIRED);
  }
}

interface ExchangeConfig { pointsPerCredit: number; dailyLimit: number; monthlyLimit: number }
const DEFAULT_EXCHANGE: ExchangeConfig = { pointsPerCredit: 0, dailyLimit: 20, monthlyLimit: 100 };
// pointsPerCredit 0 = penukaran ditutup sampai admin mengisi kurs (keputusan AI-00 #9).

@Injectable()
export class AiCreditService {
  private readonly logger = new Logger(AiCreditService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ─── Konfigurasi (AiSetting, bisa diubah admin tanpa deploy) ─────────
  async creditConfig(): Promise<CreditConfig> {
    const row = await this.prisma.aiSetting.findUnique({ where: { key: 'credit.config' } });
    const v = row?.value as Partial<CreditConfig> | undefined;
    return { usdPerCredit: v?.usdPerCredit ?? DEFAULT_CREDIT_CONFIG.usdPerCredit, margin: v?.margin ?? DEFAULT_CREDIT_CONFIG.margin };
  }

  async exchangeConfig(): Promise<ExchangeConfig> {
    const row = await this.prisma.aiSetting.findUnique({ where: { key: 'exchange.config' } });
    return { ...DEFAULT_EXCHANGE, ...(row?.value as Partial<ExchangeConfig> | undefined) };
  }

  async quotaConfig(): Promise<{ monthlyCredits: number }> {
    const row = await this.prisma.aiSetting.findUnique({ where: { key: 'quota.config' } });
    const v = row?.value as { monthlyCredits?: number } | undefined;
    return { monthlyCredits: v?.monthlyCredits ?? 0 };
  }

  // ─── Saldo & riwayat ─────────────────────────────────────────────────
  async balance(userId: string): Promise<number> {
    const rows = await this.prisma.aiCreditLedger.findMany({ where: { userId }, select: { amount: true } });
    return balanceOf(rows);
  }

  async history(userId: string, take = 50) {
    return this.prisma.aiCreditLedger.findMany({
      where: { userId }, orderBy: { createdAt: 'desc' }, take,
    });
  }

  /** Harga kredit untuk biaya nyata — dipakai gateway saat settle dan untuk pratinjau. */
  async creditsForCost(costUsd: number): Promise<number> {
    return creditsForCost(costUsd, await this.creditConfig());
  }

  // ─── Cadangkan → selesaikan / kembalikan ─────────────────────────────
  /**
   * Cadangkan kredit sebelum tugas berjalan. Idempoten lewat refKey unik:
   * permintaan ganda dengan generationId sama tidak memotong dua kali.
   */
  async reserve(userId: string, generationId: string, taskKey: string, credits: number): Promise<void> {
    if (credits <= 0) return;
    try {
      await this.prisma.$transaction(async (tx) => {
        // Kunci baris pengguna — dua permintaan bersamaan tidak bisa memakai saldo yang sama.
        await tx.$executeRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
        const rows = await tx.aiCreditLedger.findMany({ where: { userId }, select: { amount: true } });
        const bal = balanceOf(rows);
        if (bal < credits) throw new InsufficientCreditsError(bal, credits);
        await tx.aiCreditLedger.create({
          data: { userId, amount: -credits, kind: 'reserve', refKey: refKey('reserve', generationId), taskKey, generationId },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (err) {
      if (err instanceof InsufficientCreditsError) throw err;
      if ((err as { code?: string }).code === 'P2002') return; // sudah dicadangkan — idempoten
      throw err;
    }
  }

  /**
   * Selesaikan: koreksi = kelebihan cadangan dikembalikan. Biaya nyata melebihi
   * cadangan ditanggung Digsan (saldo tidak pernah negatif — keputusan DoD AI-14).
   */
  async settle(userId: string, generationId: string, actualCostUsd: number): Promise<void> {
    const reserveRow = await this.prisma.aiCreditLedger.findUnique({ where: { refKey: refKey('reserve', generationId) } });
    if (!reserveRow) return; // tugas admin atau tanpa cadangan
    const reserved = -reserveRow.amount;
    const actual = await this.creditsForCost(actualCostUsd);
    const adjustment = settleAdjustment(reserved, actual);
    if (adjustment <= 0) return;
    try {
      await this.prisma.aiCreditLedger.create({
        data: {
          userId, amount: adjustment, kind: 'settle', refKey: refKey('settle', generationId),
          taskKey: reserveRow.taskKey, generationId,
          meta: { reserved, actualCredits: actual, actualCostUsd },
        },
      });
    } catch (err) {
      if ((err as { code?: string }).code !== 'P2002') throw err;
    }
  }

  /** Gagal total: cadangan kembali penuh. */
  async refund(userId: string, generationId: string): Promise<void> {
    const reserveRow = await this.prisma.aiCreditLedger.findUnique({ where: { refKey: refKey('reserve', generationId) } });
    if (!reserveRow) return;
    // Jangan mengembalikan dua kali, dan jangan mengembalikan bila sudah settle.
    const settled = await this.prisma.aiCreditLedger.findUnique({ where: { refKey: refKey('settle', generationId) } });
    if (settled) return;
    try {
      await this.prisma.aiCreditLedger.create({
        data: { userId, amount: -reserveRow.amount, kind: 'refund', refKey: refKey('refund', generationId), taskKey: reserveRow.taskKey, generationId },
      });
    } catch (err) {
      if ((err as { code?: string }).code !== 'P2002') throw err;
    }
  }

  // ─── Tukar poin → kredit (AI-15) ─────────────────────────────────────
  /**
   * Satu arah, transaksi + penguncian baris pengguna. Hanya jenis poin
   * PointType.exchangeable — poin Ibadah tidak pernah ikut.
   */
  async exchangePoints(userId: string, points: number): Promise<{ credits: number; balance: number }> {
    // Isolasi Serializable: penukaran kedua yang bersamaan bisa digugurkan Postgres
    // (40001). Coba ulang sekali — pada percobaan kedua saldo sudah berkurang dan
    // validasi menolak dengan pesan yang benar, bukan error mentah.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await this.exchangePointsOnce(userId, points);
      } catch (err) {
        const serialization = (err as { code?: string }).code === 'P2034'
          || /could not serialize|40001/.test((err as Error).message ?? '');
        if (!serialization || attempt === 1) throw err;
      }
    }
    throw new Error('tidak terjangkau');
  }

  private async exchangePointsOnce(userId: string, points: number): Promise<{ credits: number; balance: number }> {
    const cfg = await this.exchangeConfig();
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;

      const exchangeableTypes = (await tx.pointType.findMany({ where: { exchangeable: true, isActive: true }, select: { name: true } })).map((t) => t.name);
      if (exchangeableTypes.length === 0) throw new ServiceUnavailableException('Belum ada jenis poin yang bisa ditukar — atur PointType.exchangeable');

      const pointRows = await tx.point.findMany({ where: { userId, type: { in: exchangeableTypes } }, select: { amount: true, type: true }, orderBy: { createdAt: 'asc' } });
      const pointBalance = balanceOf(pointRows);

      // Batas harian/bulanan dihitung dari baris exchange yang sudah ada.
      const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
      const monthStart = new Date(Date.UTC(dayStart.getUTCFullYear(), dayStart.getUTCMonth(), 1));
      const exchanged = await tx.aiCreditLedger.findMany({
        where: { userId, kind: 'exchange', createdAt: { gte: monthStart } }, select: { amount: true, createdAt: true },
      });
      const creditsThisMonth = balanceOf(exchanged);
      const creditsToday = balanceOf(exchanged.filter((e) => e.createdAt >= dayStart));

      const rejection = validateExchange({
        points, pointsPerCredit: cfg.pointsPerCredit, creditsToday, creditsThisMonth,
        dailyLimit: cfg.dailyLimit, monthlyLimit: cfg.monthlyLimit, balance: pointBalance,
      });
      if (rejection) throw new BadRequestException(rejection);

      const credits = points / cfg.pointsPerCredit;

      // Tiriskan poin per jenis secara deterministik (urut nama) sampai tertutup.
      let remaining = points;
      const perType = new Map<string, number>();
      for (const t of [...exchangeableTypes].sort()) {
        const typeBal = balanceOf(pointRows.filter((r) => r.type === t));
        const take = Math.min(typeBal, remaining);
        if (take > 0) perType.set(t, take);
        remaining -= take;
        if (remaining === 0) break;
      }
      for (const [type, amount] of perType) {
        await tx.point.create({
          data: { userId, amount: -amount, type, reason: 'Tukar poin → Kredit AI', metadata: { credits } },
        });
      }

      const ref = `exchange:${userId}:${Date.now()}:${Math.round(Math.random() * 1e9)}`;
      await tx.aiCreditLedger.create({
        data: {
          userId, amount: credits, kind: 'exchange', refKey: ref,
          expiresAt: expiryFor('exchange', new Date()),
          meta: { points, pointsPerCredit: cfg.pointsPerCredit },
        },
      });

      const creditRows = await tx.aiCreditLedger.findMany({ where: { userId }, select: { amount: true } });
      return { credits, balance: balanceOf(creditRows) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  // ─── Kuota bulanan (AI-16) — malas, dipicu saat anggota berinteraksi ──
  /**
   * Isi kuota bulan berjalan bila belum ada (idempoten lewat refKey per bulan),
   * lalu hanguskan kuota bulan-bulan lalu yang kedaluwarsa. Satu kuota rata untuk
   * semua sampai tier Keanggotaan siap (sesuai butir AI-16).
   */
  async ensureQuota(userId: string): Promise<void> {
    const { monthlyCredits } = await this.quotaConfig();
    const now = new Date();
    const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

    // 1. Hanguskan kuota kedaluwarsa yang belum ditindak.
    await this.expireQuotas(userId, now);

    // 2. Isi kuota bulan ini bila belum.
    if (monthlyCredits > 0) {
      const key = `quota:${userId}:${monthKey}`;
      const exists = await this.prisma.aiCreditLedger.findUnique({ where: { refKey: key } });
      if (!exists) {
        try {
          await this.prisma.aiCreditLedger.create({
            data: {
              userId, amount: monthlyCredits, kind: 'quota_grant', refKey: key,
              expiresAt: expiryFor('quota_grant', now), meta: { month: monthKey },
            },
          });
        } catch (err) {
          if ((err as { code?: string }).code !== 'P2002') throw err;
        }
      }
    }
  }

  /** Tulis baris negatif untuk kuota bulan lalu yang belum hangus. */
  private async expireQuotas(userId: string, now: Date): Promise<void> {
    const expiredGrants = await this.prisma.aiCreditLedger.findMany({
      where: { userId, kind: 'quota_grant', expiresAt: { lt: now } },
    });
    for (const grant of expiredGrants) {
      const month = (grant.meta as { month?: string })?.month ?? 'unknown';
      const expireKey = `quota-expire:${userId}:${month}`;
      const already = await this.prisma.aiCreditLedger.findUnique({ where: { refKey: expireKey } });
      if (already) continue;

      // Konsumsi sejak kuota diberikan sampai kedaluwarsa — FIFO menganggap kuota dipakai dulu.
      const consumption = await this.prisma.aiCreditLedger.findMany({
        where: {
          userId, kind: 'reserve', createdAt: { gte: grant.createdAt, lt: grant.expiresAt ?? now },
        },
        select: { amount: true },
      });
      const consumed = -balanceOf(consumption);
      const toExpire = quotaExpiryAmount(grant.amount, consumed);
      if (toExpire <= 0) {
        // Tandai sudah ditinjau agar tidak dihitung ulang terus — baris nol tidak mengubah saldo.
        await this.prisma.aiCreditLedger.create({
          data: { userId, amount: 0, kind: 'quota_expire', refKey: expireKey, meta: { month, expired: 0 } },
        }).catch(() => undefined);
        continue;
      }
      await this.prisma.aiCreditLedger.create({
        data: { userId, amount: -toExpire, kind: 'quota_expire', refKey: expireKey, meta: { month, expired: toExpire } },
      }).catch((err) => {
        if ((err as { code?: string }).code !== 'P2002') this.logger.warn(`expire quota: ${err.message}`);
      });
    }
  }
}
