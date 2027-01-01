import { Module } from '@nestjs/common';
import { IbadahController } from './ibadah.controller';
import { IbadahService } from './ibadah.service';
import { IbadahBoardService } from './ibadah-board.service';

@Module({
  controllers: [IbadahController],
  providers: [IbadahService, IbadahBoardService],
})
export class IbadahModule {}
