import { Module } from '@nestjs/common';
import { AiGatewayService } from './ai-gateway.service';
import { AiAdminController } from './ai-admin.controller';

@Module({
  controllers: [AiAdminController],
  providers: [AiGatewayService],
  exports: [AiGatewayService],
})
export class AiModule {}
