import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { BurialService } from './burial.service';

/**
 * PS-17 — pemindai pengingat haul. Interval sederhana tanpa dependensi cron
 * (pola MarketReminderScheduler): scanHaulReminders idempoten lewat kunci
 * tersimpan, sehingga aman diulang dan aman bertumpuk dengan boot ulang.
 * Jeda 12 jam (bukan 24) supaya pergeseran zona waktu tidak pernah melewatkan hari.
 */
@Injectable()
export class BurialHaulScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BurialHaulScheduler.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly burials: BurialService) {}

  onModuleInit() {
    const run = () => this.burials.scanHaulReminders()
      .then((r) => { if (r.sent) this.logger.log(`pengingat haul terkirim: ${r.sent} dari ${r.scanned} makam berpengingat`); })
      .catch((e) => this.logger.warn(`scan haul gagal: ${e.message}`));
    // pertama 3 menit setelah boot (beri waktu koneksi DB), lalu tiap 12 jam
    const boot = setTimeout(() => {
      run();
      this.timer = setInterval(run, 12 * 3600_000);
    }, 180_000);
    this.timer = boot as unknown as NodeJS.Timeout;
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
