import { Controller, Get, Post, Delete, Param, Query, Body, UseGuards, UseInterceptors, UploadedFile, BadRequestException, NotFoundException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { existsSync, mkdirSync, unlinkSync } from 'fs';
import { join, extname } from 'path';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/database/prisma.service';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

/**
 * Media Manager — the shared image/file library. Every admin upload flow
 * (CMS, banners, and later AI assets) records here so files are never orphans:
 * they can be searched, reused across modules, and cleaned up.
 */
@ApiTags('admin/media')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/media')
export class MediaAdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'List media assets (newest first), optional mime/search filter' })
  async list(@Query('q') q?: string, @Query('mime') mime?: string, @Query('page') page?: string) {
    const take = 48;
    const p = Math.max(1, Number(page) || 1);
    const where = {
      ...(mime ? { mimeType: { startsWith: mime } } : {}),
      ...(q ? { originalName: { contains: q, mode: 'insensitive' as const } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.mediaAsset.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (p - 1) * take, take,
        include: { uploadedBy: { select: { name: true } } },
      }),
      this.prisma.mediaAsset.count({ where }),
    ]);
    return { items, total, page: p, pages: Math.max(1, Math.ceil(total / take)) };
  }

  @Post('uploads')
  @ApiOperation({ summary: 'Upload an image into the library (max 5MB)' })
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: (() => {
        const dir = join(process.cwd(), 'public', 'uploads', 'media');
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        return dir;
      })(),
      filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ok = file.mimetype.startsWith('image/');
      cb(ok ? null : new BadRequestException('Hanya gambar') as never, ok);
    },
  }))
  async upload(@CurrentUser('id') userId: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Berkas tidak diterima');
    const asset = await this.prisma.mediaAsset.create({
      data: {
        fileName: file.filename,
        originalName: Buffer.from(file.originalname, 'latin1').toString('utf8'),
        url: `/api/uploads/media/${file.filename}`,
        mimeType: file.mimetype,
        size: file.size,
        uploadedById: userId,
      },
    });
    return asset;
  }

  /** Register a file that already lives under /api/uploads (e.g. an AI-generated
      banner) as a library asset — no re-upload, no copy. */
  @Post('register')
  @ApiOperation({ summary: 'Register an existing /api/uploads file as a library asset' })
  async register(@CurrentUser('id') userId: string, @Body() body: { url: string; originalName?: string; mimeType?: string; size?: number }) {
    if (!body.url?.startsWith('/api/uploads/')) throw new BadRequestException('Hanya berkas di /api/uploads yang bisa didaftarkan');
    const exists = await this.prisma.mediaAsset.findFirst({ where: { url: body.url } });
    if (exists) return exists;
    const fileName = body.url.split('/').pop()!;
    const abs = join(process.cwd(), 'public', 'uploads', body.url.replace('/api/uploads/', ''));
    if (!existsSync(abs)) throw new NotFoundException('Berkas tidak ada di server');
    return this.prisma.mediaAsset.create({
      data: {
        fileName,
        originalName: body.originalName || fileName,
        url: body.url,
        mimeType: body.mimeType || 'image/png',
        size: body.size || 0,
        uploadedById: userId,
      },
    });
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an asset and its file' })
  async remove(@Param('id') id: string) {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset) throw new NotFoundException('Media tidak ditemukan');
    const abs = join(process.cwd(), 'public', 'uploads', asset.url.replace('/api/uploads/', ''));
    try { unlinkSync(abs); } catch { /* file may already be gone — the record is the truth */ }
    await this.prisma.mediaAsset.delete({ where: { id } });
    return { ok: true };
  }
}
