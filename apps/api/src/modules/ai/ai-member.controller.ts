import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Logger, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { existsSync, mkdirSync, readFileSync, unlinkSync } from 'fs';
import { join, extname } from 'path';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/database/prisma.service';
import { AiCreditService } from './ai-credit.service';
import { AiGatewayService } from './ai-gateway.service';
import { estimateCostUsd, priceForTask } from './ai-credit.util';
import { isFaceManipulation, mayProcessPhoto } from './ai-policy.util';
import { buildStoryFacts } from './ai-story.util';
import { GenealogyService } from '../genealogy/genealogy.service';
import { GraphRepository } from '../genealogy/graph.repository';
import { relationOf } from '../genealogy/graph-rules.util';
import { transcribeAudio, resolveApiKey } from './openrouter.adapter';
import { writeFileSync } from 'fs';
import { ServiceUnavailableException } from '@nestjs/common';

const TRANSCRIBE_MODEL = 'openai/whisper-large-v3';
const TRANSCRIBE_KEY = 'member.oral.history.transcribe';
const AVATAR_STYLES: Record<string, string> = {
  ilustrasi: 'clean flat illustration',
  cat_air: 'soft watercolor painting',
  batik: 'elegant portrait framed with subtle Indonesian batik motifs',
  kartun: 'friendly 3D cartoon',
};

/**
 * Endpoint Kredit AI untuk ANGGOTA (AI-14..17). Terpisah dari /admin/ai:
 * tidak ada isAdmin di sini — aktor selalu anggota biasa, sehingga kredit
 * selalu dicadangkan/dipotong sesuai aturan.
 */
@ApiTags('AI Member')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('ai')
export class AiMemberController {
  private readonly logger = new Logger(AiMemberController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credits: AiCreditService,
    private readonly gateway: AiGatewayService,
    private readonly genealogy: GenealogyService,
    private readonly graph: GraphRepository,
  ) {}

  // ─── Dompet ──────────────────────────────────────────────────
  @Get('wallet')
  @ApiOperation({ summary: 'Saldo + riwayat Kredit AI + kurs tukar yang berlaku' })
  async wallet(@CurrentUser('id') userId: string) {
    await this.credits.ensureQuota(userId); // pengisian kuota malas — tanpa cron
    const [balance, history, exchange, quota] = await Promise.all([
      this.credits.balance(userId),
      this.credits.history(userId),
      this.credits.exchangeConfig(),
      this.credits.quotaConfig(),
    ]);
    return {
      balance,
      history: history.map((h) => ({
        id: h.id, amount: h.amount, kind: h.kind, taskKey: h.taskKey,
        expiresAt: h.expiresAt, createdAt: h.createdAt, meta: h.meta,
      })),
      exchange: { pointsPerCredit: exchange.pointsPerCredit, dailyLimit: exchange.dailyLimit, monthlyLimit: exchange.monthlyLimit },
      quota,
    };
  }

  @Post('wallet/exchange')
  @ApiOperation({ summary: 'Tukar poin menjadi Kredit AI — satu arah, tidak bisa kembali' })
  async exchange(@CurrentUser('id') userId: string, @Body() body: { points: number }) {
    if (!body.points || typeof body.points !== 'number') throw new BadRequestException('points wajib diisi');
    return this.credits.exchangePoints(userId, body.points);
  }

  // ─── Estimasi biaya SEBELUM tombol ditekan (DoD AI-17) ──────
  @Get('estimate/:taskKey')
  @ApiOperation({ summary: 'Perkiraan kredit untuk satu tugas + saldo + status persetujuan' })
  async estimate(@CurrentUser('id') userId: string, @Param('taskKey') taskKey: string) {
    const task = await this.prisma.aiTask.findUnique({ where: { key: taskKey } });
    if (!task || !task.isEnabled) throw new BadRequestException('Tugas tidak tersedia');
    const [modelRow, cfg, balance, memberRow] = await Promise.all([
      this.prisma.aiModel.findFirst({ where: { slug: task.primaryModelSlug }, select: { pricing: true } }),
      this.credits.creditConfig(),
      this.credits.balance(userId),
      this.prisma.user.findUnique({ where: { id: userId }, select: { aiConsents: true } }),
    ]);
    const estimated = estimateCostUsd(task.modality, modelRow?.pricing);
    const creditsNeeded = priceForTask(task, estimated, cfg);
    const consents = (memberRow?.aiConsents as Record<string, string> | null) ?? {};
    return {
      taskKey, creditsNeeded, balance,
      sufficient: balance >= creditsNeeded,
      consented: Boolean(consents[taskKey]),
      audience: task.audience,
      modality: task.modality,
    };
  }

  // ─── Persetujuan pemrosesan AI pihak ketiga (UU PDP) ────────
  @Post('consent')
  @ApiOperation({ summary: 'Beri persetujuan pemrosesan AI pihak ketiga untuk satu tugas' })
  async consent(@CurrentUser('id') userId: string, @Body() body: { taskKey: string }) {
    const task = await this.prisma.aiTask.findUnique({ where: { key: body.taskKey } });
    if (!task) throw new BadRequestException('Tugas tidak dikenal');
    const row = await this.prisma.user.findUnique({ where: { id: userId }, select: { aiConsents: true } });
    const consents = { ...((row?.aiConsents as Record<string, string> | null) ?? {}) };
    consents[task.key] = new Date().toISOString();
    await this.prisma.user.update({ where: { id: userId }, data: { aiConsents: consents } });
    return { consented: true, taskKey: task.key };
  }

  @Delete('consent/:taskKey')
  @ApiOperation({ summary: 'Cabut persetujuan — fitur terkait berhenti memproses data Anda' })
  async revokeConsent(@CurrentUser('id') userId: string, @Param('taskKey') taskKey: string) {
    const row = await this.prisma.user.findUnique({ where: { id: userId }, select: { aiConsents: true } });
    const consents = { ...((row?.aiConsents as Record<string, string> | null) ?? {}) };
    delete consents[taskKey];
    await this.prisma.user.update({ where: { id: userId }, data: { aiConsents: consents } });
    return { consented: false, taskKey };
  }

  // ─── Pemulihan foto (AI-19) ──────────────────────────────────
  @Post('photo/upload')
  @ApiOperation({ summary: 'Unggah foto untuk dipulihkan — hanya gambar, maks 5MB' })
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: (() => {
        const dir = join(process.cwd(), 'public', 'uploads', 'media');
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        return dir;
      })(),
      filename: (_req, file, cb) => cb(null, `member-${Date.now()}-${Math.round(Math.random() * 1e9)}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ok = file.mimetype.startsWith('image/');
      cb(ok ? null : new BadRequestException('Hanya gambar') as never, ok);
    },
  }))
  async photoUpload(@CurrentUser('id') userId: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Berkas tidak diterima');
    return this.prisma.mediaAsset.create({
      data: {
        fileName: file.filename,
        originalName: Buffer.from(file.originalname, 'latin1').toString('utf8'),
        url: `/api/uploads/media/${file.filename}`,
        mimeType: file.mimetype, size: file.size, uploadedById: userId,
      },
    });
  }

  @Post('photo/restore')
  @ApiOperation({ summary: 'Pulihkan foto lama — asli tidak pernah diubah, hasil berlabel AI' })
  async photoRestore(@CurrentUser('id') userId: string, @Body() body: {
    mediaAssetId: string;
    subject: 'self' | 'child_in_custody' | 'managed_person' | 'other_person';
    personId?: string;
    instruction?: string;
  }) {
    // ── kebijakan foto: hanya diri/anak walian/Person yang dikelola ──
    if (!body.subject) throw new BadRequestException('subjek foto wajib diisi');
    if (body.subject !== 'self' && !body.personId) throw new BadRequestException('personId wajib untuk subjek selain diri');
    // Stewardship: pengelola Person = userId akun, dibuat oleh guardian-nya, atau steward tercatat.
    const manages = (personId: string): boolean => {
      // diverifikasi async di bawah — closure sinkron untuk fungsi murni diisi setelah query
      return managedIds.has(personId);
    };
    const managedIds = new Set<string>();
    if (body.personId) {
      const person = await this.prisma.person.findUnique({ where: { id: body.personId }, select: { userId: true, stewards: { select: { userId: true } } } });
      if (person && (person.userId === userId || person.stewards.some((st) => st.userId === userId))) managedIds.add(body.personId);
    }
    const verdict = mayProcessPhoto(
      body.subject === 'self' ? { kind: 'self' } : { kind: body.subject, personId: body.personId! } as never,
      { managesPerson: manages },
    );
    if (!verdict.ok) throw new ForbiddenException(verdict.message);

    // ── tukar wajah/deepfake ditolak kata per kata ──
    if (body.instruction && isFaceManipulation(body.instruction)) {
      throw new BadRequestException('Tukar wajah atau manipulasi identitas tidak tersedia — fitur ini hanya memulihkan foto');
    }

    // ── berkas milik sendiri ──
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: body.mediaAssetId } });
    if (!asset || asset.uploadedById !== userId) throw new ForbiddenException('Berkas tidak dikenal');

    const abs = join(process.cwd(), 'public', 'uploads', asset.url.replace('/api/uploads/', ''));
    if (!existsSync(abs)) throw new BadRequestException('Berkas tidak ada di server');
    const dataUrl = `data:${asset.mimeType};base64,${readFileSync(abs).toString('base64')}`;

    const promptExtra = body.instruction ? ` Additional member request: ${body.instruction.substring(0, 300)}` : '';
    const r = await this.gateway.run('member.photo.restore', {
      vars: { prompt: '' },
      inputReferences: [dataUrl],
      instruction: promptExtra,
    }, { userId, isAdmin: false, tier: null });

    if (r.kind !== 'image') throw new BadRequestException('Keluaran bukan gambar');
    // label "dipulihkan dengan AI" pada aset hasil — asli tidak pernah disentuh
    await this.prisma.aiAsset.updateMany({
      where: { url: r.url },
      data: { meta: { restoredWithAi: true, sourceMediaAssetId: asset.id, label: 'Dipulihkan dengan AI' } },
    });
    return { url: r.url, originalUrl: asset.url, label: 'Dipulihkan dengan AI' };
  }

  // ─── Avatar bergaya (AI-19) — hanya foto diri sendiri ─────────
  @Post('photo/avatar')
  @ApiOperation({ summary: 'Avatar bergaya dari foto diri sendiri — tidak pernah dari foto orang lain' })
  async photoAvatar(@CurrentUser('id') userId: string, @Body() body: { mediaAssetId: string; style?: string }) {
    const style = AVATAR_STYLES[body.style ?? 'ilustrasi'];
    if (!style) throw new BadRequestException(`Gaya tidak dikenal — pilih: ${Object.keys(AVATAR_STYLES).join(', ')}`);
    const verdict = mayProcessPhoto({ kind: 'self' }, { managesPerson: () => false });
    if (!verdict.ok) throw new ForbiddenException(verdict.message);
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: body.mediaAssetId } });
    if (!asset || asset.uploadedById !== userId) throw new ForbiddenException('Berkas tidak dikenal');
    const abs = join(process.cwd(), 'public', 'uploads', asset.url.replace('/api/uploads/', ''));
    if (!existsSync(abs)) throw new BadRequestException('Berkas tidak ada di server');
    const r = await this.gateway.run('member.avatar.style', {
      vars: { style },
      inputReferences: [`data:${asset.mimeType};base64,${readFileSync(abs).toString('base64')}`],
    }, { userId, isAdmin: false, tier: null });
    if (r.kind !== 'image') throw new BadRequestException('Keluaran bukan gambar');
    await this.prisma.aiAsset.updateMany({
      where: { url: r.url },
      data: { meta: { avatarStyle: body.style ?? 'ilustrasi', sourceMediaAssetId: asset.id, label: 'Dibuat dengan AI' } },
    });
    return { url: r.url, originalUrl: asset.url, label: 'Dibuat dengan AI' };
  }

  // ─── Kisah keluarga (AI-20) ──────────────────────────────────
  @Post('story')
  @ApiOperation({ summary: 'Kisah keluarga dari silsilah sendiri — hubungan dari graph, bukan tebakan AI' })
  async familyStory(@CurrentUser('id') userId: string) {
    const ego = await this.prisma.person.findUnique({ where: { userId } });
    if (!ego) throw new BadRequestException('Profil silsilah Anda belum ada — lengkapi dulu pohon keluarga');

    // Lingkup keluarga sendiri, batu nisan dan placeholder tidak ikut.
    const scope = [...(await this.genealogy.scopeOf(userId))].filter((id) => id !== ego.id);
    if (scope.length === 0) throw new BadRequestException('Belum ada kerabat di pohon Anda — tambahkan dulu');
    const persons = await this.prisma.person.findMany({
      where: { id: { in: scope }, mergedIntoId: null, isPlaceholder: false },
      select: { id: true, displayName: true, sex: true, privacy: true, vitalStatus: true, birthDate: true, deathDate: true },
      take: 60,
    });
    const g = await this.graph.loadGraph([ego.id, ...persons.map((p) => p.id)]);

    // Hanya kerabat dekat (≤2 derajat naik/turun atau pasangan), maksimal 20 —
    // prompt kecil, biaya kecil, dan tidak ada orang jauh yang ikut terkirim.
    const relatives = [];
    for (const p of persons) {
      const kin = relationOf(g, ego.id, p.id) as { up?: number; down?: number; label?: string; code?: string } | null;
      if (!kin || kin.code === 'SELF') continue;
      const depth = (kin.up ?? 0) + (kin.down ?? 0);
      const isSpouse = (kin.label ?? '').toLowerCase().includes('pasangan') || (kin.code ?? '') === 'SPOUSE';
      if (!isSpouse && depth > 2) continue;
      relatives.push({
        id: p.id, displayName: p.displayName, sex: p.sex,
        vitalStatus: p.vitalStatus, privacy: p.privacy,
        birthYear: p.birthDate ? new Date(p.birthDate).getUTCFullYear() : null,
        deathYear: p.deathDate ? new Date(p.deathDate).getUTCFullYear() : null,
        relationLabel: kin.label?.toLowerCase() ?? null,
      });
      if (relatives.length >= 20) break;
    }

    // Penanya adalah ego sendiri — semua subjek adalah keluarganya (viewerIsFamily true).
    // Lapisan kedua: buildStoryFacts tetap menyaring PRIVATE bila konteks berubah kelak.
    const data = buildStoryFacts(
      {
        id: ego.id, displayName: ego.displayName, sex: ego.sex,
        vitalStatus: ego.vitalStatus, privacy: ego.privacy,
        birthYear: ego.birthDate ? new Date(ego.birthDate).getUTCFullYear() : null,
        deathYear: ego.deathDate ? new Date(ego.deathDate).getUTCFullYear() : null,
      },
      relatives,
      { viewerIsFamily: true },
    );

    const r = await this.gateway.run('member.family.story', { vars: { data } }, { userId, isAdmin: false, tier: null });
    return { story: r.kind === 'text' ? r.text : '', peopleCount: relatives.length };
  }

  // ─── Sejarah lisan (AI-21) ───────────────────────────────────
  @Post('oral-history')
  @ApiOperation({ summary: 'Rekaman cerita → transkripsi → catatan rapi di profil Person; audio asli tersimpan' })
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: (() => {
        const dir = join(process.cwd(), 'public', 'uploads', 'media');
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        return dir;
      })(),
      filename: (_req, file, cb) => cb(null, `oral-${Date.now()}-${Math.round(Math.random() * 1e9)}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: 25 * 1024 * 1024 }, // ± 25 menit rekaman telepon
    fileFilter: (_req, file, cb) => {
      const ok = file.mimetype.startsWith('audio/') || file.mimetype === 'video/mp4';
      cb(ok ? null : new BadRequestException('Hanya berkas audio') as never, ok);
    },
  }))
  async oralHistory(
    @CurrentUser('id') userId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { personId?: string; storyteller?: string },
  ) {
    if (!file) throw new BadRequestException('Berkas audio tidak diterima');
    const filePath = join(process.cwd(), 'public', 'uploads', 'media', file.filename);
    const actor = { userId, isAdmin: false, tier: null };
    try {
      if (!body.personId) throw new BadRequestException('personId wajib diisi');
      // ── hanya akun Person itu sendiri atau pengelolanya (steward) ──
      const person = await this.prisma.person.findUnique({
        where: { id: body.personId },
        select: { id: true, userId: true, stewards: { select: { userId: true } } },
      });
      if (!person) throw new BadRequestException('Person tidak ditemukan');
      if (person.userId !== userId && !person.stewards.some((st) => st.userId === userId)) {
        throw new ForbiddenException('Hanya pemilik akun atau pengelola profil yang bisa menambahkan cerita');
      }
      // ── semua gerbang tanpa biaya (persetujuan, saklar, laju, anggaran, kunci, saldo)
      //    SEBELUM transkripsi — transkripsi sudah memakan biaya nyata ──
      await this.gateway.preflight('member.oral.history', actor);
    } catch (err) {
      try { unlinkSync(filePath); } catch { /* sudah tidak ada */ }
      throw err;
    }
    const person = (await this.prisma.person.findUnique({ where: { id: body.personId! }, select: { id: true, displayName: true } }))!;
    const apiKey = resolveApiKey(process.env, 'member')!;
    const audioAsset = await this.prisma.mediaAsset.create({
      data: {
        fileName: file.filename,
        originalName: Buffer.from(file.originalname, 'latin1').toString('utf8'),
        url: `/api/uploads/media/${file.filename}`,
        mimeType: file.mimetype, size: file.size, uploadedById: userId,
      },
    });
    const task = (await this.prisma.aiTask.findUnique({ where: { key: 'member.oral.history' } }))!;
    let transcription;
    try {
      transcription = await transcribeAudio(apiKey, {
        model: TRANSCRIBE_MODEL, file: readFileSync(filePath), fileName: file.filename, mimeType: file.mimetype, zdr: true,
      });
    } catch (err) {
      await this.prisma.aiGeneration.create({
        data: {
          taskId: task.id, taskKey: TRANSCRIBE_KEY, audience: 'member', modelSlug: TRANSCRIBE_MODEL,
          actorUserId: userId, status: 'failed', error: (err as Error).message?.substring(0, 500),
        },
      });
      throw new ServiceUnavailableException(`Transkripsi gagal: ${(err as Error).message?.substring(0, 200)}`);
    }
    // taskKey terpisah: biaya masuk anggaran tugas (taskId sama) tetapi tidak
    // ikut dihitung batas laju perapian di gateway.
    await this.prisma.aiGeneration.create({
      data: {
        taskId: task.id, taskKey: TRANSCRIBE_KEY, audience: 'member', modelSlug: TRANSCRIBE_MODEL,
        actorUserId: userId, status: 'success', costUsd: transcription.costUsd,
        inputSummary: `transkripsi audio ${file.filename}`,
      },
    });

    // ── rapikan lewat gateway; biaya transkripsi ikut dipotong saat settle ──
    let text = transcription.text;
    let tidied = true;
    try {
      const r = await this.gateway.run('member.oral.history', {
        vars: {
          pencerita: body.storyteller || 'seorang anggota keluarga',
          subjek: person.displayName,
          transkripsi: transcription.text.substring(0, 12000),
        },
        extraCostUsd: transcription.costUsd ?? 0,
      }, actor);
      if (r.kind === 'text') text = r.text;
    } catch (err) {
      // Transkrip yang sudah dibayar tidak boleh hilang — simpan mentah.
      this.logger.warn(`perapian sejarah lisan gagal, transkrip mentah disimpan: ${(err as Error).message}`);
      tidied = false;
    }

    // ── simpan sebagai catatan tertaut ke Person; audio asli tetap dapat diputar ──
    const note = await this.prisma.personNote.create({
      data: { personId: person.id, authorUserId: userId, kind: 'oral_history', text, audioUrl: audioAsset.url },
    });
    return { note, audioUrl: audioAsset.url, rawTranscript: transcription.text, tidied };
  }

  /** Catatan sejarah lisan milik satu Person — pembaca dibatasi keluarga/pengelola. */
  @Get('oral-history/:personId')
  async oralHistoryList(@CurrentUser('id') userId: string, @Param('personId') personId: string) {
    const person = await this.prisma.person.findUnique({
      where: { id: personId },
      select: { userId: true, stewards: { select: { userId: true } } },
    });
    if (!person) throw new BadRequestException('Person tidak ditemukan');
    const allowed = person.userId === userId || person.stewards.some((st) => st.userId === userId);
    if (!allowed) throw new ForbiddenException('Bukan pengelola profil ini');
    return this.prisma.personNote.findMany({ where: { personId }, orderBy: { createdAt: 'desc' } });
  }

  // ─── Menjalankan tugas anggota ───────────────────────────────
  @Post('run')
  @ApiOperation({ summary: 'Jalankan tugas audience member — memotong Kredit AI sesuai biaya nyata' })
  async run(@CurrentUser('id') userId: string, @Body() body: { taskKey: string; vars?: Record<string, unknown>; instruction?: string }) {
    if (!body.taskKey) throw new BadRequestException('taskKey wajib diisi');
    const task = await this.prisma.aiTask.findUnique({ where: { key: body.taskKey } });
    if (!task) throw new BadRequestException('Tugas tidak dikenal');
    if (task.audience !== 'member') throw new BadRequestException('Tugas ini bukan untuk anggota');
    return this.gateway.run(body.taskKey, { vars: body.vars, instruction: body.instruction }, {
      userId, isAdmin: false, tier: null,
    });
  }
}
