import { Module } from '@nestjs/common';
import { IbadahController } from './ibadah.controller';
import { IbadahService } from './ibadah.service';

@Module({
  controllers: [IbadahController],
  providers: [IbadahService],
})
export class IbadahModule {}
