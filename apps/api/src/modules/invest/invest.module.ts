import { Module } from '@nestjs/common';
import { InvestService } from './invest.service';
import { InvestController } from './invest.controller';
import { InvestAdminController } from './invest-admin.controller';

@Module({
  controllers: [InvestController, InvestAdminController],
  providers: [InvestService],
  exports: [InvestService],
})
export class InvestModule {}
