import { Controller, Get, Post, Put, Delete, Param, Query, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { IbadahService } from './ibadah.service';

/**
 * Endpoint Ibadah — semua berjangkar userId pemilik. Tidak ada endpoint
 * publik/admin/agregat: privat mutlak adalah pagar ruh fitur.
 */
@ApiTags('Ibadah')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('ibadah')
export class IbadahController {
  constructor(private readonly ibadah: IbadahService) {}

  @Get('religions')
  @ApiOperation({ summary: 'Daftar agama + template draf (menunggu peninjau)' })
  religions() {
    return this.ibadah.religions();
  }

  @Get('settings')
  getSettings(@CurrentUser('id') userId: string) {
    return this.ibadah.getSettings(userId);
  }

  @Put('settings')
  putSettings(@CurrentUser('id') userId: string, @Body() body: {
    religionKey?: string | null;
    minusEnabled?: boolean;
    timezone?: string;
    quietStart?: string | null;
    quietEnd?: string | null;
    lat?: number | null;
    lng?: number | null;
  }) {
    return this.ibadah.putSettings(userId, body);
  }

  @Get('items')
  items(@CurrentUser('id') userId: string) {
    return this.ibadah.items(userId);
  }

  @Post('items')
  addItem(@CurrentUser('id') userId: string, @Body() body: {
    templateId?: string;
    customName?: string;
    kind?: 'PLUS' | 'MINUS' | 'REPENT';
    weight?: number;
    target?: number;
  }) {
    return this.ibadah.addItem(userId, body);
  }

  @Put('items/:id')
  updateItem(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: {
    weight?: number;
    target?: number | null;
    hidden?: boolean;
    customName?: string;
  }) {
    return this.ibadah.updateItem(userId, id, body);
  }

  @Delete('items/:id')
  deleteItem(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ibadah.deleteItem(userId, id);
  }

  @Post('logs')
  log(@CurrentUser('id') userId: string, @Body() body: {
    itemId: string;
    at?: string;
    quantity?: number;
    note?: string;
  }) {
    return this.ibadah.log(userId, body);
  }

  @Get('logs')
  logs(
    @CurrentUser('id') userId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('itemId') itemId?: string,
  ) {
    return this.ibadah.logs(userId, from, to, itemId);
  }

  @Delete('logs/:id')
  deleteLog(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ibadah.deleteLog(userId, id);
  }

  @Get('schedules')
  @ApiOperation({ summary: 'Daftar jadwal pengingat milik sendiri (IB-08)' })
  schedules(@CurrentUser('id') userId: string) {
    return this.ibadah.schedules(userId);
  }

  @Post('schedules')
  addSchedule(@CurrentUser('id') userId: string, @Body() body: { itemId: string; rule: unknown; reminder?: boolean }) {
    return this.ibadah.addSchedule(userId, body);
  }

  @Put('schedules/:id')
  updateSchedule(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { rule?: unknown; reminder?: boolean }) {
    return this.ibadah.updateSchedule(userId, id, body);
  }

  @Delete('schedules/:id')
  deleteSchedule(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ibadah.deleteSchedule(userId, id);
  }

  @Get('summary')
  summary(@CurrentUser('id') userId: string, @Query('tzOffset') tzOffset?: string) {
    return this.ibadah.summary(userId, tzOffset ? parseInt(tzOffset, 10) : 420);
  }

  @Delete('data')
  @ApiOperation({ summary: 'Hapus TOTAL seluruh data ibadah (bukan soft delete)' })
  eraseAll(@CurrentUser('id') userId: string) {
    return this.ibadah.eraseAll(userId);
  }

  @Get('export')
  @ApiOperation({ summary: 'Ekspor seluruh data ibadah pribadi (UU PDP)' })
  exportData(@CurrentUser('id') userId: string) {
    return this.ibadah.exportData(userId);
  }
}
