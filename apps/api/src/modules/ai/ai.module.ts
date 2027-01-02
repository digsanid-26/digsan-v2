import { Module } from '@nestjs/common';
import { AiGatewayService } from './ai-gateway.service';
import { AiAdminController } from './ai-admin.controller';
import { AiCatalogService } from './ai-catalog.service';
import { AiJobService } from './ai-job.service';
import { AiCreditService } from './ai-credit.service';
import { AiMemberController } from './ai-member.controller';
import { AiAssistantController } from './ai-assistant.controller';
import { AiAssistantService } from './ai-assistant.service';
import { AiDuplicateService } from './ai-duplicate.service';
import { AiOverlayService } from './ai-overlay.service';
import { TanyaAdminController, TanyaPublicController } from './tanya.controller';
import { TanyaService } from './tanya.service';
import { GenealogyModule } from '../genealogy/genealogy.module';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [GenealogyModule, NotificationModule],
  controllers: [AiAdminController, AiMemberController, AiAssistantController, TanyaPublicController, TanyaAdminController],
  providers: [AiGatewayService, AiCatalogService, AiJobService, AiCreditService, AiAssistantService, AiDuplicateService, AiOverlayService, TanyaService],
  exports: [AiGatewayService, AiCatalogService, AiCreditService, AiOverlayService],
})
export class AiModule {}
