import {
  Controller, Get, Post, Patch, Delete, Param, Query, Body, UseGuards,
  UseInterceptors, UploadedFiles, BadRequestException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import * as sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { randomBytes } from 'crypto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { MarketService } from './market.service';

/**
 * Endpoint Market — semua berjangkaur userId. Tidak ada endpoint publik:
 * bahkan lingkaran PUBLIK berarti "semua anggota Digsan", bukan internet.
 */
@ApiTags('Market')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('market')
export class MarketController {
  constructor(private readonly market: MarketService) {}

  // ─── kategori & tawaran ──────────────────────────────────────────────

  @Get('categories')
  categories() {
    return this.market.categories();
  }

  @Get('listings')
  @ApiOperation({ summary: 'Beranda/pencarian tawaran — visibilitas lingkaran ditegakkan server' })
  search(
    @CurrentUser('id') userId: string,
    @Query('text') text?: string,
    @Query('mode') mode?: string,
    @Query('categoryId') categoryId?: string,
    @Query('district') district?: string,
    @Query('page') page?: string,
  ) {
    return this.market.search(userId, {
      text, mode, categoryId, district,
      page: page ? parseInt(page, 10) : 1,
    });
  }

  @Get('listings/mine')
  myListings(@CurrentUser('id') userId: string) {
    return this.market.myListings(userId);
  }

  @Post('listings')
  createListing(@CurrentUser('id') userId: string, @Body() body: Parameters<MarketService['createListing']>[1]) {
    return this.market.createListing(userId, body);
  }

  @Get('listings/:id')
  getListing(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.getListing(userId, id);
  }

  @Patch('listings/:id')
  updateListing(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: Parameters<MarketService['updateListing']>[2]) {
    return this.market.updateListing(userId, id, body);
  }

  @Post('listings/:id/close')
  closeListing(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.closeListing(userId, id);
  }

  @Post('listings/:id/reopen')
  reopenListing(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.closeListing(userId, id, true);
  }

  /**
   * Unggah foto tawaran — EXIF dihapus dengan re-encode sharp (pola Evidence).
   * Metadata lokasi kamera tidak boleh ikut (§6 PDP).
   */
  @Post('listings/:id/photos')
  @UseInterceptors(FilesInterceptor('files', 4, {
    storage: memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!file.mimetype.startsWith('image/')) return cb(new Error('Hanya berkas gambar.'), false);
      cb(null, true);
    },
  }))
  async uploadPhotos(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    if (!files?.length) throw new BadRequestException('Tidak ada berkas.');
    const dir = join(process.cwd(), 'public', 'uploads', 'market');
    mkdirSync(dir, { recursive: true });
    const urls: string[] = [];
    for (const f of files) {
      // re-encode: EXIF (lokasi GPS, perangkat) hilang — hanya piksel yang tersimpan
      const buf = await sharp(f.buffer).rotate().jpeg({ quality: 85 }).toBuffer();
      const name = `${Date.now()}-${randomBytes(6).toString('hex')}.jpg`;
      writeFileSync(join(dir, name), buf);
      urls.push(`/api/uploads/market/${name}`);
    }
    return this.market.addPhotos(userId, id, urls);
  }

  @Delete('listings/:id/photos/:photoId')
  removePhoto(@CurrentUser('id') userId: string, @Param('id') id: string, @Param('photoId') photoId: string) {
    return this.market.removePhoto(userId, id, photoId);
  }

  // ─── kesepakatan ──────────────────────────────────────────────────────

  @Post('listings/:id/deals')
  @ApiOperation({ summary: 'Ajukan kesepakatan pada sebuah tawaran' })
  proposeDeal(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: Parameters<MarketService['proposeDeal']>[2],
  ) {
    return this.market.proposeDeal(userId, id, body ?? {});
  }

  @Get('deals')
  myDeals(@CurrentUser('id') userId: string) {
    return this.market.myDeals(userId);
  }

  @Get('deals/:id')
  getDeal(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.getDeal(userId, id);
  }

  @Post('deals/:id/accept')
  accept(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.act(userId, id, 'accept');
  }

  @Post('deals/:id/reject')
  reject(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.act(userId, id, 'reject');
  }

  @Post('deals/:id/cancel')
  cancel(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.act(userId, id, 'cancel');
  }

  @Post('deals/:id/escalate')
  escalate(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.act(userId, id, 'escalate');
  }

  @Post('deals/:id/revisions')
  proposeRevision(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: Parameters<MarketService['proposeRevision']>[2],
  ) {
    return this.market.proposeRevision(userId, id, body ?? {});
  }

  @Post('deals/:id/revisions/accept')
  acceptRevision(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.acceptRevision(userId, id);
  }

  @Post('deals/:id/handover/:kind')
  @ApiOperation({ summary: 'Konfirmasi serah-terima — kind: SERAH | KEMBALI. Wajib dua pihak.' })
  confirmHandover(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Param('kind') kind: string,
    @Body() body?: { photos?: string[]; note?: string },
  ) {
    const k = kind.toUpperCase();
    if (k !== 'SERAH' && k !== 'KEMBALI') throw new BadRequestException('Jenis serah-terima tidak dikenal.');
    return this.market.confirmHandover(userId, id, k, body);
  }

  /** MK-07 — unggah foto kondisi untuk serah-terima (SEWA/PINJAM). EXIF dihapus. */
  @Post('deals/:id/handover-photos')
  @UseInterceptors(FilesInterceptor('files', 3, {
    storage: memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!file.mimetype.startsWith('image/')) return cb(new Error('Hanya berkas gambar.'), false);
      cb(null, true);
    },
  }))
  async uploadHandoverPhotos(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    if (!files?.length) throw new BadRequestException('Tidak ada berkas.');
    // memastikan pemanggil memang pihak kesepakatan (lempar 403/404 bila bukan)
    await this.market.getDeal(userId, id);
    const dir = join(process.cwd(), 'public', 'uploads', 'market');
    mkdirSync(dir, { recursive: true });
    const urls: string[] = [];
    for (const f of files) {
      const buf = await sharp(f.buffer).rotate().jpeg({ quality: 85 }).toBuffer();
      const name = `ho-${Date.now()}-${randomBytes(6).toString('hex')}.jpg`;
      writeFileSync(join(dir, name), buf);
      urls.push(`/api/uploads/market/${name}`);
    }
    return { urls };
  }

  // ─── Pembayaran manual tercatat (BANK/QRIS statis) ───

  @Get('payment-methods')
  paymentMethodsMine(@CurrentUser('id') userId: string) {
    return this.market.paymentMethodsMine(userId);
  }

  @Post('payment-methods')
  createPaymentMethod(@CurrentUser('id') userId: string, @Body() body: never) {
    return this.market.createPaymentMethod(userId, body);
  }

  @Patch('payment-methods/:id')
  updatePaymentMethod(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { active?: boolean }) {
    return this.market.updatePaymentMethod(userId, id, body);
  }

  @Delete('payment-methods/:id')
  deletePaymentMethod(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.deletePaymentMethod(userId, id);
  }

  @Post('payment-methods/qris-image')
  @UseInterceptors(FilesInterceptor('files', 1, {
    storage: memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!file.mimetype.startsWith('image/')) return cb(new Error('Hanya berkas gambar.'), false);
      cb(null, true);
    },
  }))
  async uploadQris(@CurrentUser('id') _userId: string, @UploadedFiles() files: Express.Multer.File[]) {
    if (!files?.length) throw new BadRequestException('Tidak ada berkas.');
    const dir = join(process.cwd(), 'public', 'uploads', 'market-pay');
    mkdirSync(dir, { recursive: true });
    const buf = await sharp(files[0].buffer).rotate().jpeg({ quality: 88 }).toBuffer();
    const name = `${Date.now()}-${randomBytes(6).toString('hex')}.jpg`;
    writeFileSync(join(dir, name), buf);
    return { url: `/api/uploads/market-pay/${name}` };
  }

  @Post('deals/:id/payment')
  markPayment(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: never) {
    return this.market.markPayment(userId, id, body);
  }

  @Post('deals/:id/payment/confirm')
  confirmPayment(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body?: { amount?: number; note?: string }) {
    return this.market.confirmPayment(userId, id, body);
  }

  @Post('deals/:id/payment/reject')
  rejectPayment(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { reason?: string }) {
    return this.market.rejectPayment(userId, id, body);
  }

  @Post('deals/:id/payment-proof')
  @UseInterceptors(FilesInterceptor('files', 1, {
    storage: memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!file.mimetype.startsWith('image/')) return cb(new Error('Hanya berkas gambar.'), false);
      cb(null, true);
    },
  }))
  async uploadPaymentProof(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    if (!files?.length) throw new BadRequestException('Tidak ada berkas.');
    // pastikan pihak dalam kesepakatan — gunakan jalur baca yang sama
    await this.market.getDeal(userId, id);
    const dir = join(process.cwd(), 'public', 'uploads', 'market-pay');
    mkdirSync(dir, { recursive: true });
    const buf = await sharp(files[0].buffer).rotate().jpeg({ quality: 85 }).toBuffer();
    const name = `${Date.now()}-${randomBytes(6).toString('hex')}.jpg`;
    writeFileSync(join(dir, name), buf);
    return { url: `/api/uploads/market-pay/${name}` };
  }

  @Get('deals/:id/certificate')
  @ApiOperation({ summary: 'Bukti kesepakatan — snapshot final bernomor unik (MK-06)' })
  certificate(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.dealCertificate(userId, id);
  }

  @Post('deals/:id/thanks')
  sendThanks(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { message: string; isPublic?: boolean }) {
    return this.market.sendThanks(userId, id, body ?? { message: '' });
  }

  // ─── MK-12: musyawarah ────────────────────────────────────────────────

  @Post('deals/:id/mediation')
  @ApiOperation({ summary: 'Buka musyawarah dengan penengah keluarga yang dipilih' })
  openMediation(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { mediatorId: string; note?: string }) {
    return this.market.openMediation(userId, id, body ?? { mediatorId: '' });
  }

  @Post('deals/:id/mediation/notes')
  addMediationNote(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { text: string }) {
    return this.market.addMediationNote(userId, id, body?.text ?? '');
  }

  @Post('deals/:id/mediation/close')
  closeMediation(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { outcome: 'SELESAI' | 'DIADMIN'; resolution: string }) {
    return this.market.closeMediation(userId, id, body?.outcome, body?.resolution ?? '');
  }

  @Get('deals/:id/as-mediator')
  @ApiOperation({ summary: 'Baca kesepakatan sebagai penengah yang ditunjuk' })
  asMediator(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.market.getDealForMediator(userId, id);
  }

  // ─── MK-11: reputasi fakta ────────────────────────────────────────────

  @Get('users/:id/reputation')
  reputation(@Param('id') id: string) {
    return this.market.reputationOf(id);
  }
}
