import { Controller, Get, Post, Put, Delete, Param, Query, Body, UseGuards, ForbiddenException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { IbadahService } from './ibadah.service';
import { IbadahBoardService } from './ibadah-board.service';

/**
 * Endpoint Ibadah — semua berjangkar userId pemilik. Tidak ada endpoint
 * publik/admin/agregat: privat mutlak adalah pagar ruh fitur.
 */
@ApiTags('Ibadah')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('ibadah')
export class IbadahController {
  constructor(
    private readonly ibadah: IbadahService,
    private readonly board: IbadahBoardService,
  ) {}

  // ─── IB-10: dewan peninjau template ───
  // Endpoint-endpoint ini mengatur TEMPLATE saja — tidak satu pun menyentuh
  // catatan ibadah pengguna. Pagar privat mutlak tidak dilanggar: template
  // adalah konten bersama, bukan data pribadi.

  @Get('board/mine')
  @ApiOperation({ summary: 'Agama yang saya tinjau — menggerakkan tampilan meja peninjau (IB-10)' })
  myBoards(@CurrentUser('id') userId: string) {
    return this.board.myBoards(userId);
  }

  @Get('board/religions/:religionKey/templates')
  @ApiOperation({ summary: 'Semua template satu agama dengan status draf/terkunci — khusus peninjau agama itu (IB-10)' })
  templatesForReview(@CurrentUser('id') userId: string, @Param('religionKey') religionKey: string) {
    return this.board.templatesForReview(userId, religionKey);
  }

  @Post('board/templates')
  @ApiOperation({ summary: 'Butir template baru sebagai draf v1 — peninjau agama itu (IB-10)' })
  createTemplate(@CurrentUser('id') userId: string, @Body() body: { religionKey?: string; key?: string; name?: string; kind?: string; defaultWeight?: number; unit?: string }) {
    return this.board.createTemplate(userId, body);
  }

  @Put('board/templates/:id')
  @ApiOperation({ summary: 'Ubah draf — versi yang sudah disetujui TERKUNCI dan menolak dengan alasan jujur (IB-10)' })
  editDraft(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { name?: string; kind?: string; defaultWeight?: number; unit?: string }) {
    return this.board.editDraft(userId, id, body);
  }

  @Post('board/templates/:id/revise')
  @ApiOperation({ summary: 'Susun versi baru dari template terkunci — versi lama tidak pernah diubah (IB-10)' })
  revise(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.board.revise(userId, id);
  }

  @Post('board/templates/:id/approve')
  @ApiOperation({ summary: 'Setujui + kunci versi. HANYA peninjau agama itu — admin platform sengaja tidak bisa, otoritas keagamaan ≠ operasional (IB-10)' })
  approve(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.board.approve(userId, id);
  }

  // Penunjukan peninjau adalah wewenang operasional admin — tetapi persetujuan
  // template (di atas) sengaja di luar jangkauan admin.
  @Get('admin/board-members')
  @ApiOperation({ summary: 'Daftar peninjau aktif per agama (admin, IB-10)' })
  listBoardMembers(@CurrentUser('roles') roles: string[] | undefined) {
    requireAdmin(roles);
    return this.board.listMembers();
  }

  @Post('admin/board-members')
  @ApiOperation({ summary: 'Angkat peninjau agama — tokoh atau lembaga, title tampil apa adanya (admin, IB-10)' })
  appointBoardMember(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Body() body: { religionKey?: string; userId?: string; title?: string }) {
    requireAdmin(roles);
    return this.board.appoint(userId, body);
  }

  @Delete('admin/board-members/:id')
  @ApiOperation({ summary: 'Berhentikan peninjau — tidak menghapus jejak persetujuan yang sudah ada (admin, IB-10)' })
  revokeBoardMember(@CurrentUser('roles') roles: string[] | undefined, @Param('id') id: string) {
    requireAdmin(roles);
    return this.board.revoke(id);
  }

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
const requireAdmin = (roles?: string[]) => {
  if (!roles?.some((r) => ['admin', 'super_admin'].includes(r))) {
    throw new ForbiddenException('Hanya admin');
  }
};

