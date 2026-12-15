import { Module } from '@nestjs/common';
import { AdvertisingController } from './advertising.controller';
import { AdvertisingAdminService } from '../admin/advertising-admin.service';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [AiModule],
  controllers: [AdvertisingController],
  providers: [AdvertisingAdminService],
  exports: [AdvertisingAdminService],
})
export class AdvertisingModule {}
