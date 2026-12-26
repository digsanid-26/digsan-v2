import { Module } from '@nestjs/common';
import { GenealogyModule } from '../genealogy/genealogy.module';
import { NotificationModule } from '../notification/notification.module';
import { GamificationModule } from '../gamification/gamification.module';
import { MarketService } from './market.service';
import { MarketController } from './market.controller';
import { FamilyLedgerService } from './family-ledger.service';
import { FamilyLedgerController } from './family-ledger.controller';
import { MarketReminderScheduler } from './market-reminder.scheduler';
import { MarketModerationService } from './market-moderation.service';
import { MarketModerationController, AdminMarketModerationController } from './market-moderation.controller';

@Module({
  imports: [GenealogyModule, NotificationModule, GamificationModule],
  providers: [MarketService, FamilyLedgerService, MarketReminderScheduler, MarketModerationService],
  controllers: [MarketController, FamilyLedgerController, MarketModerationController, AdminMarketModerationController],
})
export class MarketModule {}
