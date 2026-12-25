import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { MarketService } from './market.service';

/**
 * MK-11 — pemindai pengingat jatuh tempo. Interval sederhana (1 jam) tanpa
 * dependensi cron baru; scanReminders idempoten sehingga aman diulang.
 */
@Injectable()
export class MarketReminderScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MarketReminderScheduler.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly market: MarketService) {}

  onModuleInit() {
    const run = () => this.market.scanReminders()
      .then((r) => { if (r.sent) this.logger.log(`pengingat market terkirim: ${r.sent}`); })
      .catch((e) => this.logger.warn(`scan pengingat gagal: ${e.message}`));
    // pertama 2 menit setelah boot (beri waktu koneksi DB), lalu tiap jam
    const boot = setTimeout(() => {
      run();
      this.timer = setInterval(run, 3600_000);
    }, 120_000);
    this.timer = boot as unknown as NodeJS.Timeout;
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
