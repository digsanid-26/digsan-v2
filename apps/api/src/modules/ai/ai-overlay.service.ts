import { BadRequestException, Injectable } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import sharp = require('sharp');
import { PrismaService } from '../../common/database/prisma.service';
import { buildOverlaySvg, type OverlayOptions } from './ai-overlay.util';

const UPLOAD_ROOT = join(process.cwd(), 'public', 'uploads');

/**
 * AI-31 — menempelkan teks (SVG dari ai-overlay.util) di atas gambar dasar.
 * Gambar dasar tidak pernah diubah: hasil overlay adalah berkas baru, sehingga
 * teks bisa disunting ulang kapan pun tanpa generate ulang (tanpa biaya AI).
 */
@Injectable()
export class AiOverlayService {
  constructor(private readonly prisma: PrismaService) {}

  /** Path lokal dari URL publik `/api/uploads/...` — hanya di dalam folder uploads. */
  private localPath(url: string): string {
    const rel = url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/api\/uploads\//, '');
    if (!rel || rel === url || rel.includes('..')) throw new BadRequestException('Gambar dasar bukan berkas unggahan Digsan');
    const abs = join(UPLOAD_ROOT, rel);
    if (!abs.startsWith(UPLOAD_ROOT) || !existsSync(abs)) throw new BadRequestException('Gambar dasar tidak ditemukan');
    return abs;
  }

  async compose(baseUrl: string, opts: Omit<OverlayOptions, 'width' | 'height'>, userId: string): Promise<{ url: string; mediaAssetId: string; width: number; height: number }> {
    const input = readFileSync(this.localPath(baseUrl));
    const meta = await sharp(input).metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (!width || !height) throw new BadRequestException('Gambar dasar tidak terbaca');

    const svg = buildOverlaySvg({ ...opts, width, height });
    const buffer = await sharp(input).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toBuffer();

    const fileName = `ai-overlay-${Date.now()}-${Math.round(Math.random() * 1e9)}.png`;
    mkdirSync(join(UPLOAD_ROOT, 'media'), { recursive: true });
    writeFileSync(join(UPLOAD_ROOT, 'media', fileName), buffer);
    const url = `/api/uploads/media/${fileName}`;
    const media = await this.prisma.mediaAsset.create({
      data: { fileName, originalName: fileName, url, mimeType: 'image/png', size: buffer.length, uploadedById: userId },
    });
    await this.prisma.aiAsset.create({
      data: {
        mediaAssetId: media.id, url, kind: 'image', taskKey: 'ads.banner.overlay', createdById: userId, status: 'draft',
        meta: { overlay: true, baseUrl, text: opts.text as object, textSpace: opts.textSpace, label: 'Dibuat dengan AI' },
      },
    });
    return { url, mediaAssetId: media.id, width, height };
  }
}
