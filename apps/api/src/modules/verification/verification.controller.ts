import {
  Controller, Get, Post, Param, Body, UseGuards, UseInterceptors, UploadedFiles,
  BadRequestException, Res,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { VerificationService } from './verification.service';

const imageUpload = FilesInterceptor('files', 2, {
  storage: memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Hanya berkas gambar.'), false);
    cb(null, true);
  },
});

@ApiTags('Verification')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('verification')
export class VerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Get('status')
  @ApiOperation({ summary: 'Status verifikasi identitas saya' })
  status(@CurrentUser('id') userId: string) {
    return this.verification.status(userId);
  }

  @Post('otp/request')
  @ApiOperation({ summary: 'Minta kode OTP WhatsApp untuk verifikasi' })
  requestOtp(@CurrentUser('id') userId: string) {
    return this.verification.requestOtp(userId);
  }

  @Post('otp/confirm')
  @ApiOperation({ summary: 'Konfirmasi kode OTP WhatsApp' })
  confirmOtp(@CurrentUser('id') userId: string, @Body() body: { otp?: string }) {
    return this.verification.confirmOtp(userId, body?.otp ?? '');
  }

  @Post('submit')
  @UseInterceptors(imageUpload)
  @ApiOperation({ summary: 'Ajukan verifikasi: KTP + swafoto (terenkripsi, di luar public/)' })
  submit(
    @CurrentUser('id') userId: string,
    @Body() body: { fullName?: string; nik?: string },
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    if (!files || files.length < 2)
      throw new BadRequestException('Unggah dua berkas: foto KTP dan swafoto memegang KTP (urutan bebas, dua-duanya wajib).');
    return this.verification.submit(
      userId,
      { fullName: body.fullName ?? '', nik: body.nik },
      files[0].buffer,
      files[1].buffer,
    );
  }
}

@ApiTags('Admin Verification')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/verification')
export class AdminVerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Get('queue')
  @ApiOperation({ summary: 'Antrean peninjauan verifikasi identitas' })
  queue() {
    return this.verification.queue();
  }

  @Get(':id/file/:kind')
  @ApiOperation({ summary: 'Buka berkas terenkripsi — hanya admin peninjau, didekripsi di memori' })
  async openFile(@Param('id') id: string, @Param('kind') kind: string, @Res() res: Response) {
    if (kind !== 'ktp' && kind !== 'selfie') throw new BadRequestException('Jenis berkas tidak dikenal.');
    const buf = await this.verification.openFile(id, kind);
    res.set({
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'no-store', // tidak boleh menempel di cache perantara
    });
    res.send(buf);
  }

  @Post(':id/approve')
  approve(@CurrentUser('id') adminId: string, @Param('id') id: string, @Body() body?: { note?: string }) {
    return this.verification.review(adminId, id, 'approve', body?.note);
  }

  @Post(':id/reject')
  reject(@CurrentUser('id') adminId: string, @Param('id') id: string, @Body() body: { note?: string }) {
    return this.verification.review(adminId, id, 'reject', body?.note);
  }
}
