import {
  Controller, Get, Post, Param, Body, UseGuards, Patch,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { MarketModerationService } from './market-moderation.service';

@ApiTags('Market Moderation')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('market')
export class MarketModerationController {
  constructor(private readonly moderation: MarketModerationService) {}

  @Post('listings/:id/report')
  @ApiOperation({ summary: 'Laporkan tawaran — satu laporan per pengguna per tawaran' })
  report(
    @CurrentUser('id') userId: string,
    @Param('id') listingId: string,
    @Body() body: { reason?: string; note?: string },
  ) {
    return this.moderation.report(userId, listingId, {
      reason: body?.reason ?? '',
      note: body?.note,
    });
  }
}

@ApiTags('Admin Market Moderation')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/market')
export class AdminMarketModerationController {
  constructor(private readonly moderation: MarketModerationService) {}

  @Get('reports')
  @ApiOperation({ summary: 'Antrean laporan yang menunggu tinjauan' })
  queue() {
    return this.moderation.queue();
  }

  @Post('reports/:id/dismiss')
  @ApiOperation({ summary: 'Tolak laporan (tawaran tidak bersalah) — wajib catatan' })
  dismiss(@CurrentUser('id') adminId: string, @Param('id') id: string, @Body() body: { note?: string }) {
    return this.moderation.review(adminId, id, 'dismiss', body?.note);
  }

  @Post('reports/:id/freeze')
  @ApiOperation({ summary: 'Bekukan tawaran yang dilaporkan — wajib catatan' })
  freezeViaReport(@CurrentUser('id') adminId: string, @Param('id') id: string, @Body() body: { note?: string }) {
    return this.moderation.review(adminId, id, 'freeze', body?.note);
  }

  @Get('frozen')
  @ApiOperation({ summary: 'Tawaran yang sedang dibekukan' })
  frozen() {
    return this.moderation.frozenListings();
  }

  @Post('listings/:id/freeze')
  freezeListing(@CurrentUser('id') adminId: string, @Param('id') id: string, @Body() body: { note?: string }) {
    return this.moderation.freezeListing(adminId, id, body?.note ?? '');
  }

  @Post('listings/:id/unfreeze')
  unfreezeListing(@CurrentUser('id') adminId: string, @Param('id') id: string, @Body() body?: { note?: string }) {
    return this.moderation.unfreezeListing(adminId, id, body?.note);
  }

  @Post('users/:id/suspend')
  @ApiOperation({ summary: 'Tangguhkan akun — semua tawarannya hilang dari pasar. Wajib catatan.' })
  suspend(@CurrentUser('id') adminId: string, @Param('id') id: string, @Body() body: { note?: string }) {
    return this.moderation.suspendUser(adminId, id, body?.note);
  }

  @Post('users/:id/unsuspend')
  unsuspend(@CurrentUser('id') adminId: string, @Param('id') id: string) {
    return this.moderation.unsuspendUser(adminId, id);
  }

  @Get('categories')
  categories() {
    return this.moderation.categories();
  }

  @Post('categories')
  createCategory(@Body() body: { name: string; slug?: string; forbidden?: boolean; sortOrder?: number }) {
    return this.moderation.upsertCategory(body);
  }

  @Patch('categories/:id')
  updateCategory(@Param('id') id: string, @Body() body: { name?: string; forbidden?: boolean; sortOrder?: number }) {
    return this.moderation.upsertCategory({ ...body, id });
  }
}
