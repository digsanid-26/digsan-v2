import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { CoopService } from './coop.service';
import { CoopGovernanceService } from './coop-governance.service';
import { CoopUnitsService } from './coop-units.service';
import { CoopShuService } from './coop-shu.service';
import { CoopInheritanceService } from './coop-inheritance.service';
import { CoopPanelService } from './coop-panel.service';
import { CoopController, CoopPublicController } from './coop.controller';

@Module({
  imports: [NotificationModule],
  providers: [CoopService, CoopGovernanceService, CoopUnitsService, CoopShuService, CoopInheritanceService, CoopPanelService],
  controllers: [CoopController, CoopPublicController],
  exports: [CoopService],
})
export class CoopModule {}
