import {
  Controller, Get, Post, Body, Param, Res, UseGuards, UseInterceptors, UploadedFile,
  BadRequestException, ForbiddenException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import * as sharp from 'sharp';
import { randomBytes } from 'crypto';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/database/prisma.service';
import { CoopService } from './coop.service';
import { CoopGovernanceService } from './coop-governance.service';
import { CoopUnitsService } from './coop-units.service';
import { CoopShuService } from './coop-shu.service';
import { CoopInheritanceService } from './coop-inheritance.service';
import { CoopPanelService } from './coop-panel.service';
import type { SavingKind, Direction } from './coop-rules.util';

const proofUpload = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Hanya berkas gambar.'), false);
    cb(null, true);
  },
});

/**
 * Pengurus koperasi: pemegang CoopRole aktif (KETUA/SEKRETARIS/BENDAHARA) atau,
 * selama pengurus pertama belum ditetapkan, admin/super_admin — dicatat jujur
 * di jejak audit. Saat kepengurusan resmi berdiri (KP-07), peran admin menyusut.
 */
async function assertPengurus(prisma: PrismaService, userId: string): Promise<'pengurus' | 'admin-interim'> {
  const roles = await prisma.userRole.findMany({ where: { userId }, include: { role: true } });
  if (roles.some((ur) => ['admin', 'super_admin'].includes(ur.role.name))) return 'admin-interim';
  const member = await prisma.coopMember.findUnique({ where: { userId } });
  if (member) {
    const active = await prisma.coopRole.findFirst({
      where: {
        memberId: member.id,
        role: { in: ['KETUA', 'SEKRETARIS', 'BENDAHARA'] },
        periodEnd: null,
      },
    });
    if (active) return 'pengurus';
  }
  throw new ForbiddenException('Hanya pengurus koperasi yang dapat melakukan tindakan ini.');
}

@ApiTags('Coop')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('coop')
export class CoopController {
  constructor(
    private readonly coop: CoopService,
    private readonly gov: CoopGovernanceService,
    private readonly units: CoopUnitsService,
    private readonly shu: CoopShuService,
    private readonly prisma: PrismaService,
    private readonly inheritance: CoopInheritanceService,
    private readonly panel: CoopPanelService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Keanggotaan + buku simpanan saya' })
  me(@CurrentUser('id') userId: string) {
    return this.coop.home(userId);
  }

  @Post('apply')
  @ApiOperation({ summary: 'Permohonan menjadi anggota — syarat: terverifikasi + pernyataan WNI' })
  apply(@CurrentUser('id') userId: string, @Body() body: {
    roleGroup?: string; declaredWni?: boolean;
    heirName?: string; heirRelation?: string; heirPhone?: string;
  }) {
    return this.coop.apply(userId, body ?? {});
  }

  @Post('savings')
  @ApiOperation({ summary: 'Catat setoran/penarikan — menunggu konfirmasi bendahara (dua mata)' })
  savings(@CurrentUser('id') userId: string, @Body() body: {
    kind?: SavingKind; direction?: Direction; amount?: number; note?: string; proofUrl?: string;
  }) {
    if (!body?.kind || !body?.direction || typeof body.amount !== 'number') {
      throw new BadRequestException('Jenis simpanan, arah (setor/tarik), dan nominal wajib diisi.');
    }
    return this.coop.createEntry(userId, {
      kind: body.kind,
      direction: body.direction,
      amount: body.amount,
      note: body.note,
      proofUrl: body.proofUrl ?? null,
    });
  }

  @Post('savings/proof')
  @UseInterceptors(proofUpload)
  @ApiOperation({ summary: 'Unggah bukti transfer — re-encode tanpa EXIF' })
  uploadProof(@CurrentUser('id') userId: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Berkas bukti wajib diunggah.');
    return (async () => {
      const dir = join(process.cwd(), 'public', 'uploads', 'coop');
      mkdirSync(dir, { recursive: true });
      // re-encode: hanya piksel yang tersimpan — metadata perangkat/lokasi hilang
      const buf = await sharp(file.buffer).rotate().jpeg({ quality: 85 }).toBuffer();
      const name = `${Date.now().toString(36)}-${randomBytes(8).toString('hex')}.jpg`;
      writeFileSync(join(dir, name), buf);
      void userId;
      return { url: `/api/uploads/coop/${name}` };
    })();
  }

  // ─── Pengurus ───

  @Get('pengurus/members')
  @ApiOperation({ summary: 'Antrean permohonan anggota (pengurus)' })
  async pendingMembers(@CurrentUser('id') userId: string) {
    await assertPengurus(this.prisma, userId);
    return this.coop.pendingMembers();
  }

  @Post('pengurus/members/:id/approve')
  async approve(@CurrentUser('id') userId: string, @Param('id') id: string) {
    await assertPengurus(this.prisma, userId);
    return this.coop.decideMember(userId, id, 'approve');
  }

  @Post('pengurus/members/:id/reject')
  async reject(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { note?: string }) {
    await assertPengurus(this.prisma, userId);
    return this.coop.decideMember(userId, id, 'reject', body?.note);
  }

  @Get('pengurus/entries')
  @ApiOperation({ summary: 'Antrean konfirmasi simpanan (bendahara — dua mata)' })
  async pendingEntries(@CurrentUser('id') userId: string) {
    await assertPengurus(this.prisma, userId);
    return this.coop.pendingEntries();
  }

  @Post('pengurus/entries/:id/confirm')
  async confirmEntry(@CurrentUser('id') userId: string, @Param('id') id: string) {
    await assertPengurus(this.prisma, userId);
    return this.coop.confirmEntry(userId, id, 'confirm');
  }

  @Post('pengurus/entries/:id/reject')
  async rejectEntry(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { note?: string }) {
    await assertPengurus(this.prisma, userId);
    return this.coop.confirmEntry(userId, id, 'reject', body?.note);
  }

  @Get('pengurus/members/all')
  @ApiOperation({ summary: 'Register anggota lengkap (pengurus)' })
  async allMembers(@CurrentUser('id') userId: string) {
    await assertPengurus(this.prisma, userId);
    const rows = await this.prisma.coopMember.findMany({
      orderBy: [{ joinedAt: 'asc' }, { createdAt: 'asc' }],
      include: { user: { select: { id: true, name: true, phone: true } } },
    });
    return rows;
  }

  @Post('pengurus/upload-doc')
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ok = file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf';
      if (!ok) return cb(new Error('Hanya berkas gambar atau PDF.'), false);
      cb(null, true);
    },
  }))
  @ApiOperation({ summary: 'Unggah dokumen resmi (berita acara/SK) — gambar di-re-encode, PDF disimpan apa adanya' })
  async uploadDoc(@CurrentUser('id') userId: string, @UploadedFile() file?: Express.Multer.File) {
    await assertPengurus(this.prisma, userId);
    if (!file) throw new BadRequestException('Berkas wajib diunggah.');
    const dir = join(process.cwd(), 'public', 'uploads', 'coop', 'docs');
    mkdirSync(dir, { recursive: true });
    const base = `${Date.now().toString(36)}-${randomBytes(8).toString('hex')}`;
    if (file.mimetype === 'application/pdf') {
      writeFileSync(join(dir, `${base}.pdf`), file.buffer);
      return { url: `/api/uploads/coop/docs/${base}.pdf` };
    }
    const buf = await sharp(file.buffer).rotate().jpeg({ quality: 85 }).toBuffer();
    writeFileSync(join(dir, `${base}.jpg`), buf);
    return { url: `/api/uploads/coop/docs/${base}.jpg` };
  }

  // ─── KP-06: RAT digital ───

  @Get('meetings')
  @ApiOperation({ summary: 'Daftar rapat anggota + status kuorum — transparan bagi anggota' })
  meetings() {
    return this.gov.listMeetings();
  }

  @Get('meetings/:id')
  meetingDetail(@Param('id') id: string) {
    return this.gov.meetingDetail(id);
  }

  @Post('meetings/:id/attend')
  @ApiOperation({ summary: 'Daftar hadir — anggota menandai dirinya sendiri' })
  attend(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.gov.attend(userId, id);
  }

  @Post('resolutions/:id/vote')
  @ApiOperation({ summary: 'Satu anggota satu suara — tidak dapat diubah setelah tercatat' })
  vote(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { choice?: string }) {
    if (!body?.choice) throw new BadRequestException('Pilihan suara wajib diisi.');
    return this.gov.vote(userId, id, body.choice);
  }

  // pengurus
  @Post('pengurus/meetings')
  async createMeeting(@CurrentUser('id') userId: string, @Body() body: {
    title?: string; kind?: string; scheduledAt?: string; agenda?: string[];
  }) {
    await assertPengurus(this.prisma, userId);
    if (!body?.scheduledAt) throw new BadRequestException('Tanggal rapat wajib diisi.');
    return this.gov.createMeeting(userId, {
      title: body.title ?? '',
      kind: body.kind,
      scheduledAt: new Date(body.scheduledAt),
      agenda: Array.isArray(body.agenda) ? body.agenda.filter((a) => typeof a === 'string') : [],
    });
  }

  @Post('pengurus/meetings/:id/open')
  async openMeeting(@CurrentUser('id') userId: string, @Param('id') id: string) {
    await assertPengurus(this.prisma, userId);
    return this.gov.openMeeting(userId, id);
  }

  @Post('pengurus/meetings/:id/conclude')
  async concludeMeeting(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { minutesUrl?: string }) {
    await assertPengurus(this.prisma, userId);
    return this.gov.concludeMeeting(userId, id, body?.minutesUrl ?? null);
  }

  @Post('pengurus/meetings/:id/resolutions')
  async addResolution(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { title?: string; body?: string }) {
    await assertPengurus(this.prisma, userId);
    return this.gov.addResolution(userId, id, { title: body?.title ?? '', body: body?.body });
  }

  @Post('pengurus/resolutions/:id/open')
  async openResolution(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { votingClosesAt?: string }) {
    await assertPengurus(this.prisma, userId);
    return this.gov.openResolution(userId, id, body?.votingClosesAt ? new Date(body.votingClosesAt) : null);
  }

  @Post('pengurus/resolutions/:id/close')
  async closeResolution(@CurrentUser('id') userId: string, @Param('id') id: string) {
    await assertPengurus(this.prisma, userId);
    return this.gov.closeResolution(userId, id);
  }

  // ─── KP-07: Register peran & veto ───

  @Get('roles')
  @ApiOperation({ summary: 'Register peran semua periode — transparan bagi anggota' })
  roles() {
    return this.gov.listRoles();
  }

  @Post('pengurus/roles')
  async appoint(@CurrentUser('id') userId: string, @Body() body: {
    memberId?: string; role?: string; skUrl?: string;
  }) {
    await assertPengurus(this.prisma, userId);
    if (!body?.memberId || !body?.role) throw new BadRequestException('Anggota dan peran wajib diisi.');
    return this.gov.appoint(userId, { memberId: body.memberId, role: body.role, skUrl: body.skUrl ?? null });
  }

  @Post('pengurus/roles/:id/end')
  async endRole(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { note?: string }) {
    await assertPengurus(this.prisma, userId);
    return this.gov.endRole(userId, id, body?.note);
  }

  @Get('vetoes')
  @ApiOperation({ summary: 'Register veto Majelis Pelindung — tertulis, permanen, transparan' })
  vetoes() {
    return this.gov.listVetoes();
  }

  @Post('vetoes')
  @ApiOperation({ summary: 'Ajukan veto tertulis — khusus Majelis Pelindung aktif' })
  veto(@CurrentUser('id') userId: string, @Body() body: {
    subjectKind?: string; subjectId?: string; subjectLabel?: string; reason?: string;
  }) {
    return this.gov.veto(userId, {
      subjectKind: body?.subjectKind ?? '',
      subjectId: body?.subjectId,
      subjectLabel: body?.subjectLabel ?? '',
      reason: body?.reason ?? '',
    });
  }

  // ─── KP-08/09: Unit usaha & akad syirkah ───

  @Get('units')
  @ApiOperation({ summary: 'Daftar unit usaha koperasi' })
  listUnits(@CurrentUser('id') userId: string) {
    return this.units.listUnits(userId);
  }

  @Get('units/:id')
  @ApiOperation({ summary: 'Rincian unit usaha beserta akad dan adendumnya' })
  unitDetail(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.units.unitDetail(userId, id);
  }

  @Post('pengurus/units')
  @ApiOperation({ summary: 'Mendaftarkan anak usaha koperasi (pengurus)' })
  createUnit(@CurrentUser('id') userId: string, @Body() body: { name: string; description?: string }) {
    return this.units.createUnit(userId, body ?? {});
  }

  @Post('pengurus/units/:id/update')
  @ApiOperation({ summary: 'Memutakhirkan profil/dokumen legal/status unit (pengurus)' })
  updateUnit(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: { description?: string; legalDocUrl?: string; status?: string },
  ) {
    return this.units.updateUnit(userId, id, body ?? {});
  }

  @Post('pengurus/units/:id/managers')
  @ApiOperation({ summary: 'Menetapkan pengelola unit dari kalangan anggota (pengurus)' })
  addManager(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: { memberId: string; roleNote?: string },
  ) {
    return this.units.addManager(userId, id, body ?? {} as never);
  }

  @Post('pengurus/units/:id/managers/:managerId/remove')
  @ApiOperation({ summary: 'Memberhentikan pengelola unit — wajib beralasan tertulis (pengurus)' })
  removeManager(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Param('managerId') managerId: string,
    @Body() body: { note?: string },
  ) {
    return this.units.removeManager(userId, id, managerId, body?.note);
  }

  @Post('pengurus/units/:id/akad')
  @ApiOperation({ summary: 'Mencatat akad penyertaan syirkah — tidak dapat disunting sesudahnya (pengurus)' })
  createAkad(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: { memberId: string; amount: number; nisbahPercent: number; akadDate: string; akadDocUrl?: string },
  ) {
    return this.units.createAkad(userId, id, body ?? {} as never);
  }

  @Post('pengurus/akad/:pid/adendum')
  @ApiOperation({ summary: 'Menambah adendum akad — satu-satunya jalan mengubah akad (pengurus)' })
  addAdendum(
    @CurrentUser('id') userId: string,
    @Param('pid') pid: string,
    @Body() body: { kind: string; note: string; data?: Record<string, unknown>; docUrl?: string },
  ) {
    return this.units.addAdendum(userId, pid, body ?? {} as never);
  }

  // ─── KP-10/11: SHU & distribusi bagi hasil ───

  @Get('shu')
  @ApiOperation({ summary: 'Daftar pembagian SHU + bagian saya per tahun buku' })
  listShu(@CurrentUser('id') userId: string) {
    return this.shu.listShu(userId);
  }

  @Get('distributions/mine')
  @ApiOperation({ summary: 'Seluruh distribusi hasil saya (SHU + bagi hasil unit)' })
  myDistributions(@CurrentUser('id') userId: string) {
    return this.shu.myDistributions(userId);
  }

  @Post('distributions/:id/confirm')
  @ApiOperation({ summary: 'Konfirmasi penerimaan distribusi — hanya penerima sendiri' })
  confirmDistribution(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.shu.confirmDistribution(userId, id);
  }

  @Post('pengurus/shu/preview')
  @ApiOperation({ summary: 'Pratinjau pembagian SHU — tanpa menulis apa pun (pengurus)' })
  previewShu(@CurrentUser('id') userId: string, @Body() body: { year: number; totalShu: number }) {
    return this.shu.previewShu(userId, Number(body?.year), Number(body?.totalShu));
  }

  @Post('pengurus/shu/distribute')
  @ApiOperation({ summary: 'Bagikan SHU tahun buku — satu kali per tahun, merujuk keputusan RAT (pengurus)' })
  distributeShu(@CurrentUser('id') userId: string, @Body() body: { year: number; totalShu: number; note?: string }) {
    return this.shu.distributeShu(userId, Number(body?.year), Number(body?.totalShu), body?.note);
  }

  @Post('pengurus/shu/params')
  @ApiOperation({ summary: 'Atur persentase rumus SHU sesuai keputusan AD/RAT (pengurus)' })
  updateShuParams(@CurrentUser('id') userId: string, @Body() body: Record<string, number>) {
    return this.shu.updateShuParams(userId, body ?? {});
  }

  @Post('pengurus/units/:id/profit-reports')
  @ApiOperation({ summary: 'Laporkan hasil unit per periode — terdistribusi ke penyerta per nisbah (pengurus)' })
  reportProfit(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: { period: string; amount: number; note: string; proofUrl?: string },
  ) {
    return this.shu.reportUnitProfit(userId, id, body ?? {} as never);
  }

  // ── KP-12 Pewarisan ────────────────────────────────────────────────────────

  @Post('pengurus/members/:id/decease')
  @ApiOperation({ summary: 'Mencatat wafatnya anggota + membekukan snapshot haknya (pengurus)' })
  async declareDeceased(
    @CurrentUser('id') userId: string, @Param('id') id: string,
    @Body() body: { note?: string; heirName?: string; heirRelation?: string; heirPhone?: string },
  ) {
    await assertPengurus(this.prisma, userId);
    return this.inheritance.declareDeceased(userId, id, body?.note || '', {
      name: body?.heirName, relation: body?.heirRelation, phone: body?.heirPhone,
    });
  }

  @Get('pengurus/inheritances')
  @ApiOperation({ summary: 'Register pewarisan (pengurus)' })
  async listInheritances(@CurrentUser('id') userId: string) {
    await assertPengurus(this.prisma, userId);
    return this.inheritance.listInheritances();
  }

  @Post('pengurus/inheritances/:id/continue')
  @ApiOperation({ summary: 'Melanjutkan hak waris ke keanggotaan ahli waris (pengurus)' })
  async continueInheritance(
    @CurrentUser('id') userId: string, @Param('id') id: string,
    @Body() body: { heirMemberId?: string; note?: string },
  ) {
    await assertPengurus(this.prisma, userId);
    return this.inheritance.continueToHeir(userId, id, body?.heirMemberId || '', body?.note || '');
  }

  @Post('pengurus/inheritances/:id/payout')
  @ApiOperation({ summary: 'Mencatat pencairan hak waris di luar aplikasi (pengurus)' })
  async payoutInheritance(
    @CurrentUser('id') userId: string, @Param('id') id: string,
    @Body() body: { note?: string },
  ) {
    await assertPengurus(this.prisma, userId);
    return this.inheritance.settlePayout(userId, id, body?.note || '');
  }

  // ── KP-13/14 Pohon Keluarga Usaha + Panel Pengurus ─────────────────────────

  @Get('pohon')
  @ApiOperation({ summary: 'Pohon Keluarga Usaha — nominal sensitif hanya bagi pengurus/pengawas/admin' })
  async pohon(@CurrentUser('id') userId: string) {
    const member = await this.prisma.coopMember.findUnique({ where: { userId } });
    const roles = member
      ? await this.prisma.coopRole.findMany({ where: { memberId: member.id, periodEnd: null } })
      : [];
    const isOfficer = roles.some((r) => ['KETUA', 'SEKRETARIS', 'BENDAHARA', 'PENGAWAS'].includes(r.role));
    const user = await this.prisma.user.findUnique({
      where: { id: userId }, include: { userRoles: { include: { role: true } } },
    });
    const isAdmin = user?.userRoles.some((ur) => ['admin', 'super_admin'].includes(ur.role.name)) ?? false;
    return this.panel.pohonUntukMember(isOfficer || isAdmin);
  }

  @Get('pengurus/dashboard')
  @ApiOperation({ summary: 'Dasbor pengurus: persetujuan, tunggakan, agenda, laporan unit (pengurus)' })
  async dashboard(@CurrentUser('id') userId: string) {
    await assertPengurus(this.prisma, userId);
    return this.panel.dashboard();
  }

  @Get('pengurus/export/savings.csv')
  @ApiOperation({ summary: 'Ekspor pembukuan simpanan (CSV) untuk akuntan/konsultan' })
  async exportSavings(@CurrentUser('id') userId: string, @Res() res: any) {
    await assertPengurus(this.prisma, userId);
    // ditulis langsung — interceptor pembungkus {data,timestamp} tidak boleh menyentuh CSV
    const csv = await this.panel.exportSavingsCsv();
    res.set({ 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="simpanan-koperasi.csv"' });
    res.send(csv);
  }

  @Get('pengurus/export/distributions.csv')
  @ApiOperation({ summary: 'Ekspor distribusi SHU/bagi hasil (CSV) untuk akuntan/konsultan' })
  async exportDistributions(@CurrentUser('id') userId: string, @Res() res: any) {
    await assertPengurus(this.prisma, userId);
    const csv = await this.panel.exportDistributionsCsv();
    res.set({ 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="distribusi-koperasi.csv"' });
    res.send(csv);
  }
}

// ─── PUBLIC COOP ENDPOINTS ──────────────────────────────────────
// Versi publik Pohon Keluarga Usaha: struktur saja — tanpa nominal, tanpa nama.

@ApiTags('Public Coop')
@Controller('public/coop')
export class CoopPublicController {
  constructor(private readonly panel: CoopPanelService) {}

  @Get('pohon')
  @ApiOperation({ summary: 'Pohon Keluarga Usaha versi publik — tanpa nominal, tanpa nama orang' })
  pohonPublik() {
    return this.panel.pohonPublik();
  }
}

