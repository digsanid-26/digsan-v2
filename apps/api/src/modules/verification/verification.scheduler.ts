import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { VerificationService } from './verification.service';

/**
 * Pemusnahan berkas otomatis — janji privasi MB-05 yang dijaga mesin, bukan
 * janji lisan. Interval sederhana (6 jam) mengikuti pola scheduler market.
 */
@Injectable()
export class VerificationScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VerificationScheduler.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly verification: VerificationService) {}

  onModuleInit() {
    const run = () => this.verification.purgeExpired()
      .then((r) => {
        if (r.expired > 0 || r.purged > 0) {
          this.logger.log(`pembersihan verifikasi: ${r.expired} kedaluwarsa, ${r.purged} berkas dimusnahkan`);
        }
      })
      .catch((e) => this.logger.warn(`pembersihan verifikasi gagal: ${e.message}`));
    const boot = setTimeout(() => {
      run();
      this.timer = setInterval(run, 6 * 3600_000);
    }, 150_000);
    this.timer = boot as unknown as NodeJS.Timeout;
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
