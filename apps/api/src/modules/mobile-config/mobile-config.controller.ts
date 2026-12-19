import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/database/prisma.service';

/**
 * MA-08 — endpoint publik untuk aplikasi mobile. Tanpa autentikasi:
 * konfigurasi versi (pembaruan paksa) dan berkas asosiasi deep link.
 * Nilai diambil dari AppConfig agar admin dapat mengubah tanpa deploy;
 * bila kunci belum ada, dipakai bawaan aman (tanpa pembaruan paksa).
 */
@ApiTags('Mobile Config')
@Controller('mobile-config')
export class MobileConfigController {
  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  private async configValue(key: string): Promise<string | null> {
    const row = await this.prisma.appConfig.findUnique({ where: { key } });
    return row?.value ?? null;
  }

  /**
   * Versi aplikasi. Kunci AppConfig (kategori 'mobile'):
   * - mobile.min_version   — versi minimum yang masih boleh dipakai (mis. "2.0.0")
   * - mobile.latest_version — versi terbaru di toko (untuk pengingat lunak)
   * - mobile.store_url_android / mobile.store_url_ios — tautan toko
   * Semua opsional: tanpa kunci, aplikasi tidak pernah memaksa pembaruan.
   */
  @Get('version')
  @ApiOperation({ summary: 'Versi minimum/terbaru aplikasi untuk pembaruan paksa (publik)' })
  async version() {
    const [minVersion, latestVersion, storeAndroid, storeIos] = await Promise.all([
      this.configValue('mobile.min_version'),
      this.configValue('mobile.latest_version'),
      this.configValue('mobile.store_url_android'),
      this.configValue('mobile.store_url_ios'),
    ]);
    return {
      minVersion: minVersion ?? null,
      latestVersion: latestVersion ?? null,
      storeUrlAndroid: storeAndroid ?? 'https://play.google.com/store/apps/details?id=id.digsan.app',
      storeUrlIos: storeIos ?? 'https://apps.apple.com/app/id000000000',
    };
  }

}
