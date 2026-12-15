import { Module } from '@nestjs/common';
import { AiGatewayService } from './ai-gateway.service';
import { AiAdminController } from './ai-admin.controller';
import { AiCatalogService } from './ai-catalog.service';
import { AiJobService } from './ai-job.service';

@Module({
  controllers: [AiAdminController],
  providers: [AiGatewayService, AiCatalogService, AiJobService],
  exports: [AiGatewayService, AiCatalogService],
})
export class AiModule {}
