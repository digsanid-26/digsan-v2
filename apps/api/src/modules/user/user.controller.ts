import { Controller, Get, Put, Post, Delete, Body, Param, Query, UseGuards, UseInterceptors, UploadedFile, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { randomBytes } from 'crypto';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import * as sharp from 'sharp';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserService } from './user.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@ApiTags('User')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('search')
  @ApiOperation({ summary: 'Search users by name, email, or username' })
  @ApiQuery({ name: 'q', description: 'Search query' })
  @ApiQuery({ name: 'limit', required: false, description: 'Max results (default 20)' })
  async searchUsers(@Query('q') q: string, @Query('limit') limit?: string) {
    return this.userService.searchUsers(q, limit ? parseInt(limit, 10) : 20);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  async getProfile(@CurrentUser('id') userId: string) {
    return this.userService.getProfile(userId);
  }

  @Put('me')
  @ApiOperation({ summary: 'Update current user profile' })
  async updateProfile(@CurrentUser('id') userId: string, @Body() dto: UpdateProfileDto) {
    return this.userService.updateProfile(userId, dto);
  }

  @Delete('me')
  @ApiOperation({ summary: 'Delete own account (anonymised). Body: confirmText "HAPUS AKUN SAYA" + password if the account has one' })
  async deleteAccount(
    @CurrentUser('id') userId: string,
    @Body() body: { password?: string; confirmText?: string },
  ) {
    return this.userService.deleteAccount(userId, body ?? {});
  }

  @Post('me/change-password')
  @ApiOperation({ summary: 'Change password' })
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body() body: { currentPassword: string; newPassword: string },
  ) {
    return this.userService.changePassword(userId, body.currentPassword, body.newPassword);
  }

  @Get('me/app-preferences')
  @ApiOperation({ summary: 'List apps with enabled state merged with defaults — no row means enabled (AKUN-05)' })
  async getAppPreferences(@CurrentUser('id') userId: string) {
    return this.userService.getAppPreferences(userId);
  }

  @Put('me/app-preferences')
  @ApiOperation({ summary: 'Enable/disable an app. Tree can never be disabled — enforced server-side. Data is never deleted, only hidden from navigation (AKUN-05)' })
  async setAppPreference(@CurrentUser('id') userId: string, @Body() body: { appKey?: string; enabled?: boolean }) {
    if (!body?.appKey || typeof body.enabled !== 'boolean') throw new BadRequestException('appKey dan enabled wajib');
    return this.userService.setAppPreference(userId, body.appKey, body.enabled);
  }

  @Post('me/avatar')
  @ApiOperation({ summary: 'Upload profile photo — EXIF stripped by sharp re-encode, 512px square crop (AKUN-02)' })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  async uploadAvatar(@CurrentUser('id') userId: string, @UploadedFile() file: { buffer: Buffer; mimetype: string }) {
    if (!file) throw new BadRequestException('Berkas wajib');
    const dir = join(process.cwd(), 'public', 'uploads', 'avatars');
    mkdirSync(dir, { recursive: true });
    // re-encode: EXIF (lokasi GPS, perangkat) hilang — hanya piksel yang tersimpan
    const buf = await sharp(file.buffer).rotate().resize(512, 512, { fit: 'cover' }).jpeg({ quality: 85 }).toBuffer();
    const name = `${userId}-${Date.now()}-${randomBytes(4).toString('hex')}.jpg`;
    writeFileSync(join(dir, name), buf);
    return this.userService.updateProfile(userId, { avatar: `/api/uploads/avatars/${name}` });
  }

  @Post('me/request-super-user')
  @ApiOperation({ summary: 'Request upgrade to super_user role (notifies super_admins)' })
  async requestSuperUserUpgrade(
    @CurrentUser('id') userId: string,
    @Body() body: { reason: string },
  ) {
    return this.userService.requestSuperUserUpgrade(userId, body.reason);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get public user profile by ID' })
  async getPublicProfile(@Param('id') id: string) {
    return this.userService.getPublicProfile(id);
  }

  @Post('feedback')
  @ApiOperation({ summary: 'Submit beta app feedback (saran/bug/pertanyaan)' })
  async submitFeedback(
    @CurrentUser('id') userId: string,
    @Body() body: { category: string; message: string },
  ) {
    return this.userService.submitFeedback(userId, body.category, body.message);
  }
}
