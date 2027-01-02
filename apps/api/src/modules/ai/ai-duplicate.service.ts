import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { GraphRepository } from '../genealogy/graph.repository';
import { MergeService } from '../genealogy/merge.service';
import type { MergePerson } from '../genealogy/merge-rules.util';
import { EMBEDDING_MODEL, embedTexts, resolveApiKey } from './openrouter.adapter';
import { demoUserIds } from '../genealogy/demo-family.util';
import { embedWorthy, personEmbedText, scanSummary, semanticCandidatePairs, type SemanticItem } from './ai-duplicate.util';

export const DUPLICATE_TASK = 'ops.duplicate.hint';
const BATCH = 100;

/**
 * AI-24 — deteksi duplikat semantik. Memindai seluruh Person non-tombstone,
 * meng-embed teks minimal (nama + tahun + tempat lahir) dengan key ZDR,
 * lalu mengusulkan pasangan yang sangat mirip ke antrean merge. Kandidat
 * melewati mergeBlocker yang sama dengan deteksi struktural dan aturan
 * Fase 2 tidak berubah: tidak pernah menggabung otomatis, tidak pernah
 * mengusulkan ulang yang sudah ditolak/digabung.
 *
 * Sengaja stateless (embedding tidak disimpan): data pribadi tidak
 * meninggalkan jejak vektor di basis data, dan biaya pemindaian tetap
 * kecil pada skala Digsan saat ini. Dicatat dalam panduan admin (AI-26).
 */
@Injectable()
export class AiDuplicateService {
  private readonly logger = new Logger(AiDuplicateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: GraphRepository,
    private readonly merge: MergeService,
  ) {}

  async scan(actorUserId: string): Promise<{ scanned: number; embedded: number; proposed: number; created: number; costUsd: number | null }> {
    const apiKey = resolveApiKey(process.env, 'member'); // data pribadi → selalu ZDR
    if (!apiKey) throw new ServiceUnavailableException('Kunci OpenRouter anggota (ZDR) belum diatur — embedding data pribadi tidak boleh memakai key admin.');

    // Keluarga demo fiktif tidak ikut di-embed (hemat biaya, dan tidak pernah dipasangkan dengan orang nyata).
    const demoUsers = await demoUserIds(this.prisma);
    const persons = await this.prisma.person.findMany({
      where: { mergedIntoId: null, ...(demoUsers.length ? { createdById: { notIn: demoUsers } } : {}) },
      select: { id: true, displayName: true, sex: true, birthDate: true, birthDatePrecision: true, birthPlace: true, userId: true, mergedIntoId: true, isPlaceholder: true },
    });
    const worthy = persons.filter(embedWorthy);
    if (worthy.length < 2) return { scanned: persons.length, embedded: worthy.length, proposed: 0, created: 0, costUsd: 0 };

    let costUsd = 0;
    let costKnown = true;
    const items: SemanticItem[] = [];
    for (let i = 0; i < worthy.length; i += BATCH) {
      const batch = worthy.slice(i, i + BATCH);
      const r = await embedTexts(apiKey, { input: batch.map(personEmbedText), zdr: true });
      if (r.costUsd == null) costKnown = false; else costUsd += r.costUsd;
      batch.forEach((p, k) => items.push({ id: p.id, vector: r.vectors[k] }));
    }

    const g = await this.graph.loadAll();
    const mergePersons = new Map<string, MergePerson>(persons.map((p) => [p.id, p as MergePerson]));
    const pairs = semanticCandidatePairs(items, g, mergePersons);
    const { created } = await this.merge.proposeSemantic(pairs);

    const cost = costKnown ? costUsd : null;
    await this.prisma.aiGeneration.create({
      data: {
        taskKey: DUPLICATE_TASK,
        audience: 'admin',
        modelSlug: EMBEDDING_MODEL,
        actorUserId,
        status: 'success',
        costUsd: cost,
        inputSummary: scanSummary(persons.length, worthy.length, pairs.length, cost),
      },
    });
    this.logger.log(`Semantic duplicate scan: ${scanSummary(persons.length, worthy.length, pairs.length, cost)} → ${created} kandidat baru`);
    return { scanned: persons.length, embedded: worthy.length, proposed: pairs.length, created, costUsd: cost };
  }
}
