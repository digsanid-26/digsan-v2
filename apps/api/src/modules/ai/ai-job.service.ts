import { ServiceUnavailableException, BadRequestException } from '@nestjs/common';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { writeFileSync, mkdirSync } from 'fs';
import { PrismaService } from '../../common/database/prisma.service';
import { submitVideoJob, pollVideoJob, generateSpeech } from './openrouter.adapter';
import { resolveApiKey } from './openrouter.adapter';
import { effectivePrivacy } from './ai-policy.util';

/**
 * Async AI jobs (AI-12, rancangan §8). Video generation takes minutes, so the
 * gateway cannot hold a request open: POST /admin/ai/video creates an AiJob,
 * this worker polls OpenRouter on an interval, downloads the result into the
 * media library, and marks the job done — failed/expired jobs never hang
 * (attempts are capped and the cost log is written either way).
 *
 * Intentionally a simple in-process interval worker: Redis exists for
 * sessions but a dedicated queue (BullMQ) is only worth it at volume.
 */
const POLL_MS = 30_000;
const MAX_ATTEMPTS = 40; // ~20 minutes at 30s — then the job is failed, not left hanging
const JOB_TIMEOUT_MS = 25 * 60_000;

@Injectable()
export class AiJobService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiJobService.name);
  private timer: NodeJS.Timeout | null = null;
  private working = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.timer = setInterval(() => this.tick().catch((e) => this.logger.warn(`job tick: ${e.message}`)), POLL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Create a video job after a synchronous policy/key check. */
  async createVideoJob(actor: { userId: string | null }, input: {
    prompt: string; seconds?: number; aspectRatio?: string; referenceImageUrl?: string;
  }): Promise<{ jobId: string }> {
    const task = await this.prisma.aiTask.findUnique({ where: { key: 'social.video.short' } });
    if (!task || !task.isEnabled) throw new BadRequestException('Tugas video belum diaktifkan — tambahkan/aktifkan social.video.short di panel AI');
    const apiKey = resolveApiKey(process.env, 'admin');
    if (!apiKey) throw new ServiceUnavailableException('Kunci AI belum diatur — pasang OPENROUTER_API_KEY_ADMIN di server');

    const privacy = effectivePrivacy({ key: task.key, audience: task.audience, isEnabled: task.isEnabled, privacy: task.privacy, minTier: task.minTier, limits: null }) ?? 'standard';
    const submitted = await submitVideoJob(apiKey, {
      model: task.primaryModelSlug,
      prompt: input.prompt,
      seconds: input.seconds,
      aspectRatio: input.aspectRatio,
      referenceImageUrl: input.referenceImageUrl,
      zdr: privacy === 'zdr',
    });
    const job = await this.prisma.aiJob.create({
      data: {
        taskId: task.id, taskKey: task.key, kind: 'video', status: 'pending',
        input: input as object, actorUserId: actor.userId,
        result: { providerJobId: submitted.providerJobId },
      },
    });
    return { jobId: job.id };
  }

  async tick(): Promise<void> {
    if (this.working) return;
    this.working = true;
    try {
      const due = await this.prisma.aiJob.findMany({
        where: { status: { in: ['pending', 'running'] }, runAfter: { lte: new Date() } },
        take: 5,
      });
      for (const job of due) {
        await this.process(job).catch(async (err) => {
          this.logger.warn(`job ${job.id} failed: ${err.message}`);
          await this.prisma.aiJob.update({
            where: { id: job.id },
            data: { status: 'failed', error: String(err.message).substring(0, 500), attempts: { increment: 1 } },
          });
        });
      }
    } finally {
      this.working = false;
    }
  }

  private async process(job: { id: string; taskKey: string; input: unknown; result: unknown; attempts: number; createdAt: Date; actorUserId: string | null }): Promise<void> {
    const task = await this.prisma.aiTask.findUnique({ where: { key: job.taskKey } });
    if (!task) throw new Error('task hilang');
    const apiKey = resolveApiKey(process.env, task.audience);
    if (!apiKey) throw new Error('kunci tidak tersedia');

    // Never hang: cap attempts and total age.
    const age = Date.now() - job.createdAt.getTime();
    if (job.attempts >= MAX_ATTEMPTS || age > JOB_TIMEOUT_MS) {
      await this.prisma.aiJob.update({
        where: { id: job.id },
        data: { status: 'failed', error: 'kedaluwarsa — video tidak selesai tepat waktu', attempts: { increment: 1 } },
      });
      return;
    }

    const providerJobId = (job.result as { providerJobId?: string })?.providerJobId;
    if (!providerJobId) throw new Error('providerJobId hilang');
    const privacy = effectivePrivacy({ key: task.key, audience: task.audience, isEnabled: task.isEnabled, privacy: task.privacy, minTier: task.minTier, limits: null }) ?? 'standard';
    const status = await pollVideoJob(apiKey, providerJobId, privacy === 'zdr');

    if (status.state === 'pending') {
      await this.prisma.aiJob.update({
        where: { id: job.id },
        data: { status: 'running', attempts: { increment: 1 }, runAfter: new Date(Date.now() + POLL_MS) },
      });
      return;
    }
    if (status.state === 'failed' || !status.videoUrl) {
      throw new Error(status.error ?? 'video gagal tanpa pesan');
    }

    // Done: download into the media library.
    const videoRes = await fetch(status.videoUrl);
    if (!videoRes.ok) throw new Error(`unduh video gagal (${videoRes.status})`);
    const buffer = Buffer.from(await videoRes.arrayBuffer());
    const fileName = `ai-video-${Date.now()}-${Math.round(Math.random() * 1e9)}.mp4`;
    mkdirSync(`${process.cwd()}/public/uploads/media`, { recursive: true });
    writeFileSync(`${process.cwd()}/public/uploads/media/${fileName}`, buffer);
    const url = `/api/uploads/media/${fileName}`;

    const media = await this.prisma.mediaAsset.create({
      data: {
        fileName, originalName: fileName, url,
        mimeType: 'video/mp4', size: buffer.length, uploadedById: job.actorUserId,
      },
    });
    await this.prisma.aiAsset.create({
      data: {
        mediaAssetId: media.id, url, kind: 'video', taskKey: job.taskKey,
        prompt: ((job.input as { prompt?: string })?.prompt ?? '').substring(0, 2000),
        modelSlug: task.primaryModelSlug, createdById: job.actorUserId, status: 'draft',
      },
    });
    await this.prisma.aiJob.update({
      where: { id: job.id },
      data: { status: 'done', result: { providerJobId, url, mediaAssetId: media.id }, attempts: { increment: 1 } },
    });
    this.logger.log(`video job ${job.id} selesai -> ${url}`);
  }

  /** Speech is fast enough to stay synchronous. */
  async generateVoiceover(actor: { userId: string | null }, input: { text: string; voice?: string }): Promise<{ url: string }> {
    const task = await this.prisma.aiTask.findUnique({ where: { key: 'social.voiceover' } });
    if (!task || !task.isEnabled) throw new BadRequestException('Tugas voiceover belum diaktifkan — tambahkan/aktifkan social.voiceover di panel AI');
    const apiKey = resolveApiKey(process.env, 'admin');
    if (!apiKey) throw new ServiceUnavailableException('Kunci AI belum diatur — pasang OPENROUTER_API_KEY_ADMIN di server');
    const privacy = effectivePrivacy({ key: task.key, audience: task.audience, isEnabled: task.isEnabled, privacy: task.privacy, minTier: task.minTier, limits: null }) ?? 'standard';
    const r = await generateSpeech(apiKey, {
      model: task.primaryModelSlug, text: input.text, voice: input.voice, zdr: privacy === 'zdr',
    });
    const ext = r.mediaType.includes('wav') ? 'wav' : r.mediaType.includes('ogg') ? 'ogg' : 'mp3';
    const fileName = `ai-voice-${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`;
    mkdirSync(`${process.cwd()}/public/uploads/media`, { recursive: true });
    writeFileSync(`${process.cwd()}/public/uploads/media/${fileName}`, r.buffer);
    const url = `/api/uploads/media/${fileName}`;
    const media = await this.prisma.mediaAsset.create({
      data: {
        fileName, originalName: fileName, url,
        mimeType: r.mediaType, size: r.buffer.length, uploadedById: actor.userId,
      },
    });
    await this.prisma.aiAsset.create({
      data: {
        mediaAssetId: media.id, url, kind: 'audio', taskKey: task.key,
        prompt: input.text.substring(0, 2000), modelSlug: task.primaryModelSlug,
        costUsd: r.costUsd, createdById: actor.userId, status: 'draft',
      },
    });
    return { url };
  }
}
