import {
  Controller, Get, Post, Body, Param, UseGuards, UseInterceptors, UploadedFile,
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
    private readonly prisma: PrismaService,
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
}
