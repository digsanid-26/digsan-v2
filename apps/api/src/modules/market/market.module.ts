import { Module } from '@nestjs/common';
import { GenealogyModule } from '../genealogy/genealogy.module';
import { MarketService } from './market.service';
import { MarketController } from './market.controller';

@Module({
  imports: [GenealogyModule],
  providers: [MarketService],
  controllers: [MarketController],
})
export class MarketModule {}
