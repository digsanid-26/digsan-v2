import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { CoopService } from './coop.service';
import { CoopGovernanceService } from './coop-governance.service';
import { CoopController } from './coop.controller';

@Module({
  imports: [NotificationModule],
  providers: [CoopService, CoopGovernanceService],
  controllers: [CoopController],
  exports: [CoopService],
})
export class CoopModule {}
