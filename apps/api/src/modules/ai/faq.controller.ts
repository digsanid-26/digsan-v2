import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { FaqService } from './faq.service';

/** FAQ publik (TJ-13) — digerakkan data, hanya butir yang diterbitkan admin. */
@ApiTags('FAQ')
@Controller('public/faq')
export class FaqPublicController {
  constructor(private readonly faq: FaqService) {}

  @Get()
  @ApiOperation({ summary: 'Butir FAQ terbit, dikelompokkan per topik' })
  list() {
    return this.faq.publicList();
  }
}

/** Kelola FAQ + usulan dari pertanyaan belum-ditemukan (TJ-13). */
@ApiTags('admin/ai/tanya/faq')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/ai/tanya/faq')
export class FaqAdminController {
  constructor(private readonly faq: FaqService) {}

  @Get('items')
  adminListItems() { return this.faq.adminListItems(); }

  @Post('items')
  createItem(@Body() body: { groupTitle: string; question: string; answer: string; isPublished?: boolean }) {
    return this.faq.createItem(body ?? ({} as any));
  }

  @Put('items/:id')
  updateItem(@Param('id') id: string, @Body() body: Partial<{ groupTitle: string; question: string; answer: string; isPublished: boolean; sortOrder: number }>) {
    return this.faq.updateItem(id, body ?? {});
  }

  @Delete('items/:id')
  deleteItem(@Param('id') id: string) { return this.faq.deleteItem(id); }

  @Get('suggestions')
  suggestions(@Query('status') status?: string) { return this.faq.listSuggestions(status); }

  @Post('suggestions/analyze')
  @ApiOperation({ summary: 'Kelompokkan ulang pertanyaan belum-ditemukan 90 hari → usulan (pending diganti total; yang sudah ditindak tidak disentuh)' })
  analyze() { return this.faq.analyze(); }

  @Post('suggestions/:id/draft')
  @ApiOperation({ summary: 'Susun draf jawaban berbasis sumber untuk satu usulan — kutipan diverifikasi kata-demi-kata; tanpa sumber, tidak ada draf' })
  draft(@Param('id') id: string) { return this.faq.draftAnswer(id); }

  @Post('suggestions/:id/publish')
  @ApiOperation({ summary: 'Terbitkan usulan menjadi butir FAQ — isi datang dari editor admin, bukan mentah dari AI' })
  publish(@Param('id') id: string, @Body() body: { groupTitle: string; question: string; answer: string; isPublished?: boolean }) {
    return this.faq.publishSuggestion(id, body ?? ({} as any));
  }

  @Post('suggestions/:id/dismiss')
  dismiss(@Param('id') id: string) { return this.faq.dismissSuggestion(id); }
}
