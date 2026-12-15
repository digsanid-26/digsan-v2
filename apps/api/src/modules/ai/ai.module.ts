import { Module } from '@nestjs/common';
import { AiGatewayService } from './ai-gateway.service';
import { AiAdminController } from './ai-admin.controller';
import { AiCatalogService } from './ai-catalog.service';

@Module({
  controllers: [AiAdminController],
  providers: [AiGatewayService, AiCatalogService],
  exports: [AiGatewayService, AiCatalogService],
})
export class AiModule {}
