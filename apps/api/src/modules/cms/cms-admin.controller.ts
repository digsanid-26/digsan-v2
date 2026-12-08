import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CmsService } from './cms.service';

@ApiTags('Admin/CMS')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/cms')
export class CmsAdminController {
  constructor(private readonly cms: CmsService) {}

  // ─── Hero slides ─────────────────────────────────────────
  @Get('hero-slides') listSlides() { return this.cms.listSlides(); }
  @Post('hero-slides') createSlide(@Body() body: { imageUrl: string; title?: string; subtitle?: string; ctaLabel?: string; ctaUrl?: string; sortOrder?: number; isActive?: boolean }) {
    return this.cms.createSlide(body);
  }
  @Patch('hero-slides/:id') updateSlide(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.cms.updateSlide(id, body);
  }
  @Delete('hero-slides/:id') deleteSlide(@Param('id') id: string) { return this.cms.deleteSlide(id); }

  // ─── Counters ────────────────────────────────────────────
  @Get('counters') listCounters() { return this.cms.listCounters(); }
  @Post('counters') createCounter(@Body() body: { label: string; mode: string; staticValue?: string; dynamicSource?: string; suffix?: string; sortOrder?: number; isActive?: boolean }) {
    return this.cms.createCounter(body);
  }
  @Patch('counters/:id') updateCounter(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.cms.updateCounter(id, body);
  }
  @Delete('counters/:id') deleteCounter(@Param('id') id: string) { return this.cms.deleteCounter(id); }

  // ─── Testimonials ────────────────────────────────────────
  @Get('testimonials') listTestimonials() { return this.cms.listTestimonials(); }
  @Post('testimonials') createTestimonial(@Body() body: { name: string; role?: string; text: string; rating?: number; photoUrl?: string; sortOrder?: number; isActive?: boolean }) {
    return this.cms.createTestimonial(body);
  }
  @Patch('testimonials/:id') updateTestimonial(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.cms.updateTestimonial(id, body);
  }
  @Delete('testimonials/:id') deleteTestimonial(@Param('id') id: string) { return this.cms.deleteTestimonial(id); }

  // ─── Articles ────────────────────────────────────────────
  @Get('articles') listArticles(@Query('type') type?: string, @Query('status') status?: string) {
    return this.cms.listArticles({ type, status });
  }
  @Post('articles') createArticle(@CurrentUser('id') userId: string, @Body() body: {
    type: string; title: string; slug?: string; excerpt?: string; body: string; coverUrl?: string;
    eventStartAt?: string; eventEndAt?: string; eventLocation?: string; eventUrl?: string;
  }) {
    return this.cms.createArticle(userId, body);
  }
  @Patch('articles/:id') updateArticle(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.cms.updateArticle(id, body);
  }
  @Post('articles/:id/status') @ApiOperation({ summary: 'publish | unpublish | archive' })
  setArticleStatus(@Param('id') id: string, @Body() body: { action: 'publish' | 'unpublish' | 'archive' }) {
    if (!['publish', 'unpublish', 'archive'].includes(body.action)) throw new BadRequestException('Aksi tidak dikenal');
    return this.cms.setArticleStatus(id, body.action);
  }
  @Delete('articles/:id') deleteArticle(@Param('id') id: string) { return this.cms.deleteArticle(id); }

  // ─── Uploads (CMS-04, same multer pattern as advertising) ──
  @Post('uploads')
  @ApiOperation({ summary: 'Upload a CMS image (max 5MB)' })
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: (() => {
        const dir = join(process.cwd(), 'public', 'uploads', 'cms');
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        return dir;
      })(),
      filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${extname(file.originalname)}`),
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ok = file.mimetype.startsWith('image/');
      cb(ok ? null : new BadRequestException('Hanya gambar') as never, ok);
    },
  }))
  upload(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Berkas tidak diterima');
    return { url: `/api/uploads/cms/${file.filename}` };
  }
}
