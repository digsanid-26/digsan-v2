import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { MembershipService } from './membership.service';

/**
 * Pemindai siklus hidup membership — harian (MB-03). Interval 12 jam
 * mengikuti pelajaran dari pengingat haul: pergeseran zona waktu tidak
 * boleh melewatkan hari. Semua aksi idempoten lewat aturan murni.
 */
@Injectable()
export class MembershipScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MembershipScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private bootTimer: NodeJS.Timeout | null = null;

  constructor(private readonly membership: MembershipService) {}

  onModuleInit() {
    const run = () =>
      Promise.all([this.membership.scanLifecycle(), this.membership.scanExpiryReminders()])
        .then(([l, r]) => {
          if (l.graced > 0 || l.expired > 0 || r.reminded > 0) {
            this.logger.log(
              `siklus membership: ${l.graced} tenggang, ${l.expired} kedaluwarsa, ${r.reminded} pengingat`,
            );
          }
        })
        .catch((e) => this.logger.warn(`pemindaian membership gagal: ${e.message}`));
    this.bootTimer = setTimeout(() => {
      run();
      this.timer = setInterval(run, 12 * 3600_000);
    }, 160_000);
  }

  onModuleDestroy() {
    if (this.bootTimer) clearTimeout(this.bootTimer);
    if (this.timer) clearInterval(this.timer);
  }
}
