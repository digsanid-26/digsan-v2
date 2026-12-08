import { Module } from '@nestjs/common';
import { CmsService } from './cms.service';
import { CmsAdminController } from './cms-admin.controller';
import { CmsPublicController } from './cms-public.controller';

@Module({
  controllers: [CmsAdminController, CmsPublicController],
  providers: [CmsService],
  exports: [CmsService],
})
export class CmsModule {}
