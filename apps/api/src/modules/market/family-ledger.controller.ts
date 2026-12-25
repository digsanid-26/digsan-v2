import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { FamilyLedgerService } from './family-ledger.service';

/**
 * MK-10 — catatan utang-piutang keluarga. PRIVAT dua pihak:
 * tidak ada endpoint admin/publik untuk membaca catatan siapa pun.
 */
@ApiTags('Family Ledger')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('market/ledger')
export class FamilyLedgerController {
  constructor(private readonly ledger: FamilyLedgerService) {}

  @Get()
  mine(@CurrentUser('id') userId: string) {
    return this.ledger.mine(userId);
  }

  @Post()
  @ApiOperation({ summary: 'Catat pinjaman keluarga — tanpa bunga, tanpa aliran dana' })
  create(@CurrentUser('id') userId: string, @Body() body: Parameters<FamilyLedgerService['create']>[1]) {
    return this.ledger.create(userId, body);
  }

  @Get(':id')
  get(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ledger.get(userId, id);
  }

  @Post(':id/confirm')
  confirm(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ledger.confirm(userId, id);
  }

  @Post(':id/settle')
  settle(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ledger.settle(userId, id);
  }

  @Post(':id/cancel')
  cancel(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ledger.cancel(userId, id);
  }

  @Post(':id/remind')
  remind(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ledger.remind(userId, id);
  }
}
