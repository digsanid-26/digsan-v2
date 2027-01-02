import { Body, Controller, Delete, Get, Param, Post, Put, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { QA_CONFIGS } from './tanya-pipeline.util';
import { PUBLIC_SOURCES } from './tanya-corpus.util';
import { TanyaService } from './tanya.service';

/**
 * IP pengunjung di balik nginx: entri TERAKHIR X-Forwarded-For ditambahkan
 * oleh proxy kita sendiri — entri awal bisa dipalsukan klien untuk
 * mengakali batas laju.
 */
export function clientIp(req: { headers: Record<string, unknown>; socket?: { remoteAddress?: string } }): string | null {
  const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return xff[xff.length - 1] || String(req.headers['x-real-ip'] ?? '') || req.socket?.remoteAddress || null;
}

/** Tanya Digsan publik (TJ-07/09) — tanpa login, hanya korpus halaman publik. */
@ApiTags('Tanya Digsan')
@Controller('public/tanya')
export class TanyaPublicController {
  constructor(private readonly tanya: TanyaService) {}

  @Get('info')
  @ApiOperation({ summary: 'Susunan yang tersedia + daftar dokumen sumber (untuk halaman demo)' })
  info() {
    return {
      configs: Object.values(QA_CONFIGS).map((c) => ({ key: c.key, label: c.label, steps: c.steps })),
      sources: PUBLIC_SOURCES,
    };
  }

  @Post()
  @ApiOperation({ summary: 'Tanya dari widget (selalu susunan K6, tanpa jejak)' })
  ask(@Body() body: { question?: string; history?: unknown }, @Req() req: any) {
    return this.tanya.ask({ question: body?.question, history: body?.history }, { channel: 'widget', ip: clientIp(req) });
  }

  @Post('demo')
  @ApiOperation({ summary: 'Tanya dari halaman demo — susunan bisa dipilih, jejak 9 langkah ikut dikembalikan' })
  demo(@Body() body: { question?: string; history?: unknown; config?: string }, @Req() req: any) {
    return this.tanya.ask(body ?? {}, { channel: 'demo', ip: clientIp(req) });
  }

  @Post('ticket')
  @ApiOperation({ summary: 'TJ-12: eskalasi ke manusia — kontak hanya tersimpan dengan persetujuan; tanpa kontak tetap tercatat sebagai sinyal' })
  ticket(@Body() body: { qaLogId?: string; question?: string; contact?: string; consent?: boolean }, @Req() req: any) {
    return this.tanya.createTicket(body ?? {}, { ip: clientIp(req) });
  }
}

/** Lab evaluasi + korpus + batas (TJ-01/10/11/14). */
@ApiTags('admin/ai/tanya')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/ai/tanya')
export class TanyaAdminController {
  constructor(private readonly tanya: TanyaService) {}

  @Get('stats')
  stats() { return this.tanya.stats(); }

  @Put('limits')
  limits(@Body() body: Record<string, number>) { return this.tanya.setLimits(body ?? {}); }

  @Post('reindex')
  @ApiOperation({ summary: 'Ambil ulang halaman publik yang tayang → korpus (potongan tak berubah tidak di-embed ulang)' })
  reindex(@Body() body: { baseUrl?: string }) { return this.tanya.reindexPublic(body?.baseUrl); }

  @Get('eval/items')
  items() { return this.tanya.evalItems(); }

  @Post('eval/items')
  createItem(@Body() body: any) { return this.tanya.saveEvalItem(null, body ?? {}); }

  @Put('eval/items/:id')
  updateItem(@Param('id') id: string, @Body() body: any) { return this.tanya.saveEvalItem(id, body ?? {}); }

  @Delete('eval/items/:id')
  deleteItem(@Param('id') id: string) { return this.tanya.deleteEvalItem(id); }

  @Post('eval/run')
  @ApiOperation({ summary: 'Jalankan set uji × susunan terpilih → ringkasan kriteria penerimaan' })
  run(@Body() body: { configs?: string[]; itemIds?: string[] }) { return this.tanya.runEval(body ?? {}); }

  @Get('eval/runs')
  runs() { return this.tanya.evalRuns(); }

  @Get('eval/runs/:runId')
  summary(@Param('runId') runId: string) { return this.tanya.evalSummary(runId); }

  @Get('eval/runs/:runId/csv')
  async csv(@Param('runId') runId: string, @Res() res: any) {
    res.setHeader('content-type', 'text/csv; charset=utf-8');
    res.setHeader('content-disposition', `attachment; filename="tanya-${runId.replace(/[^\w-]/g, '')}.csv"`);
    res.send(await this.tanya.evalCsv(runId));
  }

  @Get('logs')
  logs() { return this.tanya.recentLogs(); }

  @Get('tickets')
  tickets(@Req() req: any) { return this.tanya.tickets({ status: String(req.query?.status ?? '') }); }

  @Put('tickets/:id')
  updateTicket(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.tanya.updateTicket(id, body ?? {}, req.user?.id ?? '');
  }

  @Get('notify')
  notifyTargets() { return this.tanya.notifyTargets(); }

  @Put('notify')
  setNotify(@Body() body: any) { return this.tanya.setNotifyTargets(body ?? {}); }
}
