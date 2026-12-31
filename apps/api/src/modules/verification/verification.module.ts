import { Module } from '@nestjs/common';
import { VerificationController, AdminVerificationController } from './verification.controller';
import { VerificationService } from './verification.service';
import { VerificationScheduler } from './verification.scheduler';
import { NotificationModule } from '../notification/notification.module';
import { MembershipModule } from '../membership/membership.module';
import { GamificationModule } from '../gamification/gamification.module';

@Module({
  imports: [NotificationModule, MembershipModule, GamificationModule],
  controllers: [VerificationController, AdminVerificationController],
  providers: [VerificationService, VerificationScheduler],
  exports: [VerificationService],
})
export class VerificationModule {}
