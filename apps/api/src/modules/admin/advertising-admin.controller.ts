import type { AdBrief, AdOverlayText, TextSpace } from '../ai/ai-prompt-builder.util';
import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, UseInterceptors, UploadedFiles } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AdvertisingAdminService } from './advertising-admin.service';

@ApiTags('Admin/Advertising')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/ads')
export class AdvertisingAdminController {
  constructor(private readonly adsService: AdvertisingAdminService) {}

  // ─── DASHBOARD ────────────────────────────────────────────

  @Get('stats')
  @ApiOperation({ summary: 'Get advertising dashboard stats' })
  async getStats() {
    return this.adsService.getStats();
  }

  // ─── SPOTS ────────────────────────────────────────────────

  @Get('spots')
  @ApiOperation({ summary: 'List all ad spots' })
  async listSpots() {
    return this.adsService.listSpots();
  }

  @Post('spots')
  @ApiOperation({ summary: 'Create a new ad spot' })
  async createSpot(@Body() data: { key: string; label: string; description?: string; page?: string; position?: string; aspectRatio?: string; maxSlots?: number }) {
    return this.adsService.createSpot(data);
  }

  @Put('spots/:id')
  @ApiOperation({ summary: 'Update an ad spot' })
  async updateSpot(@Param('id') id: string, @Body() data: { label?: string; description?: string; page?: string; position?: string; aspectRatio?: string; maxSlots?: number; isActive?: boolean }) {
    return this.adsService.updateSpot(id, data);
  }

  @Delete('spots/:id')
  @ApiOperation({ summary: 'Delete an ad spot' })
  async deleteSpot(@Param('id') id: string) {
    return this.adsService.deleteSpot(id);
  }

  // ─── BANNERS ──────────────────────────────────────────────

  @Get('banners')
  @ApiOperation({ summary: 'List all ad banners' })
  async listBanners() {
    return this.adsService.listBanners();
  }

  @Post('banners')
  @ApiOperation({ summary: 'Create a new ad banner' })
  async createBanner(@CurrentUser('id') userId: string, @Body() data: { title: string; imageUrl: string; linkUrl?: string; aspectRatio?: string; width?: number; height?: number; isAiGenerated?: boolean; aiPrompt?: string }) {
    return this.adsService.createBanner(userId, data);
  }

  @Put('banners/:id')
  @ApiOperation({ summary: 'Update an ad banner' })
  async updateBanner(@Param('id') id: string, @Body() data: { title?: string; imageUrl?: string; linkUrl?: string; aspectRatio?: string; width?: number; height?: number }) {
    return this.adsService.updateBanner(id, data);
  }

  @Delete('banners/:id')
  @ApiOperation({ summary: 'Delete an ad banner' })
  async deleteBanner(@Param('id') id: string) {
    return this.adsService.deleteBanner(id);
  }

  // ─── ASSIGNMENTS ──────────────────────────────────────────

  @Get('assignments')
  @ApiOperation({ summary: 'List all ad assignments' })
  async listAssignments() {
    return this.adsService.listAssignments();
  }

  @Post('assignments')
  @ApiOperation({ summary: 'Assign a banner to a spot' })
  async assignBanner(@CurrentUser('id') userId: string, @Body() data: { spotId: string; bannerId: string; startDate?: string; endDate?: string; rate?: number; discountRole?: string }) {
    return this.adsService.assignBanner(userId, data);
  }

  @Put('assignments/:id')
  @ApiOperation({ summary: 'Update an ad assignment' })
  async updateAssignment(@Param('id') id: string, @Body() data: { startDate?: string; endDate?: string; rate?: number; discountRole?: string; isActive?: boolean }) {
    return this.adsService.updateAssignment(id, data);
  }

  @Delete('assignments/:id')
  @ApiOperation({ summary: 'Delete an ad assignment' })
  async deleteAssignment(@Param('id') id: string) {
    return this.adsService.deleteAssignment(id);
  }

  // ─── AI IMAGE GENERATION ──────────────────────────────────

  @Post('ai-generate')
  @ApiOperation({ summary: 'Generate an ad banner image using AI (OpenRouter)' })
  async generateAiImage(@CurrentUser('id') userId: string, @Body() data: { prompt?: string; includeText?: boolean; textContent?: string; fontFamily?: string; colorScheme?: string; aspectRatio?: string; style?: string; model?: string; attachments?: string[]; brief?: AdBrief; spotId?: string; promptOverride?: string }) {
    return this.adsService.generateAiImage(userId, data);
  }

  // ─── PROMPT BUILDER (AI-27/29/31) ─────────────────────────

  @Get('ai-builder/options')
  @ApiOperation({ summary: 'Pilihan form brief, tips, spot aktif, dan palet merek' })
  async builderOptions() {
    return this.adsService.builderOptions();
  }

  @Post('ai-builder/compile')
  @ApiOperation({ summary: 'Pratinjau prompt final + hasil pemeriksa (tanpa memanggil AI)' })
  async compileBrief(@Body() body: { brief: AdBrief; spotId?: string }) {
    return this.adsService.compileBrief(body.brief, body.spotId);
  }

  @Post('ai-overlay')
  @ApiOperation({ summary: 'Tempel ulang teks di atas gambar dasar — tanpa generate ulang, tanpa biaya AI' })
  async reOverlay(@CurrentUser('id') userId: string, @Body() body: { baseImageUrl: string; textSpace?: TextSpace; overlay?: AdOverlayText; palette?: string[] }) {
    return this.adsService.reOverlay(userId, body);
  }

  // ─── AI-30: sempurnakan brief + variasi ────────────────────

  @Post('ai-builder/enhance')
  @ApiOperation({ summary: 'Ubah ide singkat/perintah perbaikan menjadi brief terstruktur (AI)' })
  async enhanceBrief(@CurrentUser('id') userId: string, @Body() body: { idea: string; currentBrief?: AdBrief }) {
    return this.adsService.enhanceBrief(userId, body);
  }

  @Post('ai-generate-variations')
  @ApiOperation({ summary: 'Generate 2-3 variasi gambar dari brief yang sama' })
  async generateVariations(@CurrentUser('id') userId: string, @Body() data: { brief: AdBrief; spotId?: string; model?: string; attachments?: string[]; count?: number }) {
    return this.adsService.generateVariations(userId, data);
  }

  // ─── AI-28: pustaka preset ────────────────────────────────

  @Get('ai-presets')
  @ApiOperation({ summary: 'Daftar seluruh preset Prompt Builder' })
  async listPresets() {
    return this.adsService.listPresets();
  }

  @Post('ai-presets')
  @ApiOperation({ summary: 'Buat/perbarui preset Prompt Builder' })
  async upsertPreset(@Body() body: { id?: string; key?: string; category: string; label: string; fragment?: string; briefPatch?: Record<string, unknown>; exampleUrl?: string | null; sortOrder?: number; isActive?: boolean }) {
    return this.adsService.upsertPreset(body);
  }

  // ─── AI-32: resep + feedback ───────────────────────────────

  @Post('ai-recipes')
  @ApiOperation({ summary: 'Simpan brief + gambar hasil sebagai resep' })
  async saveRecipe(@CurrentUser('id') userId: string, @Body() body: { name: string; brief: AdBrief; imageUrl: string; model?: string }) {
    return this.adsService.saveRecipe(userId, body);
  }

  @Get('ai-recipes')
  @ApiOperation({ summary: 'Daftar resep tersimpan' })
  async listRecipes() {
    return this.adsService.listRecipes();
  }

  @Post('ai-generations/:id/feedback')
  @ApiOperation({ summary: 'Feedback jempol pada generasi' })
  async setGenerationFeedback(@Param('id') id: string, @Body() body: { feedback: number }) {
    return this.adsService.setGenerationFeedback(id, body.feedback);
  }

  @Get('ai-gallery')
  @ApiOperation({ summary: 'Galeri hasil generate iklan' })
  async gallery() {
    return this.adsService.gallery();
  }

  @Delete('ai-presets/:id')
  @ApiOperation({ summary: 'Hapus preset Prompt Builder' })
  async deletePreset(@Param('id') id: string) {
    return this.adsService.deletePreset(id);
  }

  @Post('upload-attachments')
  @ApiOperation({ summary: 'Upload attachment images for AI generation' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @UseInterceptors(
    FilesInterceptor('files', 3, {
      storage: diskStorage({
        destination: join(process.cwd(), 'public', 'uploads', 'ads'),
        filename: (_req, file, cb) => {
          const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}${extname(file.originalname)}`;
          cb(null, unique);
        },
      }),
      limits: { fileSize: 5 * 1024 * 1024 }, // 5MB per file
      fileFilter: (_req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
          return cb(new Error('Only image files are allowed'), false);
        }
        cb(null, true);
      },
    }),
  )
  async uploadAttachments(@UploadedFiles() files: Express.Multer.File[]) {
    if (!files || files.length === 0) {
      return { urls: [] };
    }
    const urls = files.map((f) => `/api/uploads/ads/${f.filename}`);
    return { urls };
  }
}
