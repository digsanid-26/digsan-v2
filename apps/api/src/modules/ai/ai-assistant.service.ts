import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import { GenealogyService } from '../genealogy/genealogy.service';
import { GraphRepository } from '../genealogy/graph.repository';
import { relationOf } from '../genealogy/graph-rules.util';
import { AiGatewayService } from './ai-gateway.service';
import { AiChatTurn, AiToolDef, EMBEDDING_MODEL, embedTexts, resolveApiKey } from './openrouter.adapter';
import {
  RELIGIOUS_REDIRECT, RelationFact, assistantEligibility, chunkMarkdown, ensureRelationQuoted,
  extractCitationBlock, isReligiousRuling, threadTitle, wrapUserMessage,
} from './ai-assistant.util';
import { bm25Rank, rrfFuse, vectorRank, verifyQuote } from './tanya-pipeline.util';

export const ASSISTANT_TASK = 'member.assistant';
const HISTORY_TURNS = 8;
const KNOWLEDGE_DIR = join(process.cwd(), 'prisma', 'knowledge');

/** Alat yang boleh dipanggil asisten — semuanya BACA-SAJA. */
export const ASSISTANT_TOOLS: AiToolDef[] = [
  {
    type: 'function',
    function: {
      name: 'cari_kerabat',
      description: 'Cari orang di silsilah keluarga penanya berdasarkan nama. Mengembalikan id, nama, dan hubungan dengan penanya yang dihitung sistem silsilah.',
      parameters: { type: 'object', properties: { nama: { type: 'string', description: 'Nama atau sebagian nama' } }, required: ['nama'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hubungan_dengan',
      description: 'Hubungan kekerabatan penanya dengan satu orang (id dari cari_kerabat), dihitung oleh sistem silsilah. Kutip labelnya apa adanya.',
      parameters: { type: 'object', properties: { personId: { type: 'string' } }, required: ['personId'] },
    },
  },
];

@Injectable()
export class AiAssistantService {
  private readonly logger = new Logger(AiAssistantService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: AiGatewayService,
    private readonly genealogy: GenealogyService,
    private readonly graph: GraphRepository,
  ) {}

  async assertEligible(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { birthDate: true } });
    const person = await this.prisma.person.findUnique({ where: { userId }, select: { birthDate: true } });
    const v = assistantEligibility(user?.birthDate ?? person?.birthDate ?? null);
    if (!v.ok) throw new ForbiddenException(v.message);
  }

  // ─── Percakapan ─────────────────────────────────────────────
  async chat(userId: string, body: { threadId?: string; message?: string }) {
    await this.assertEligible(userId);
    const message = wrapUserMessage(String(body.message ?? ''));
    if (!message) throw new BadRequestException('Pesan kosong');

    const thread = body.threadId
      ? await this.prisma.aiChatThread.findFirst({ where: { id: body.threadId, userId } })
      : null;
    if (body.threadId && !thread) throw new NotFoundException('Percakapan tidak ditemukan');

    // Pertanyaan hukum/ajaran agama: dialihkan tanpa memanggil AI, tanpa kredit.
    if (isReligiousRuling(message)) {
      const t = thread ?? await this.prisma.aiChatThread.create({ data: { userId, title: threadTitle(message) } });
      await this.saveTurn(t.id, message, RELIGIOUS_REDIRECT, null);
      return { threadId: t.id, reply: RELIGIOUS_REDIRECT, facts: [], sources: [], redirected: true };
    }

    // Semua gerbang tanpa biaya sebelum embedding kueri (yang sudah berbiaya).
    const actor = { userId, isAdmin: false, tier: null };
    await this.gateway.preflight(ASSISTANT_TASK, actor);

    const { chunks, costUsd: embedCost } = await this.retrieve(message);
    const history: AiChatTurn[] = thread
      ? (await this.prisma.aiChatMessage.findMany({ where: { threadId: thread.id }, orderBy: { createdAt: 'desc' }, take: HISTORY_TURNS }))
        .reverse().map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }) as AiChatTurn)
      : [];

    const facts: RelationFact[] = [];
    const r = await this.gateway.run(ASSISTANT_TASK, {
      vars: {
        pertanyaan: message,
        panduan: chunks.length
          ? chunks.map((c) => `### ${c.title}\n${c.content}`).join('\n\n')
          : '(tidak ada bagian panduan yang cocok)',
      },
      history,
      tools: ASSISTANT_TOOLS,
      executeTool: (name, args) => this.executeTool(userId, name, args, facts),
      extraCostUsd: embedCost,
    }, actor);

    // TJ-15: blok kutipan tidak pernah tampil ke anggota. Sumber panduan hanya
    // diakui bila kutipannya benar-benar ada kata-demi-kata di potongan asli —
    // klaim sumber yang tidak terverifikasi dibuang, bukan ditampilkan.
    const raw = r.kind === 'text' ? r.text : '';
    const { text: withoutBlock, quotes } = extractCitationBlock(raw);
    const verified = quotes.length
      ? [...new Set(
          chunks.filter((c) => quotes.some((q) => verifyQuote(q, c.content))).map((c) => c.title),
        )]
      : [];
    if (quotes.length && !verified.length) {
      this.logger.warn(`asisten mengutip panduan tetapi tidak satu pun terverifikasi (thread ${thread?.id ?? 'baru'})`);
    }
    const reply = ensureRelationQuoted(withoutBlock, facts);
    const t = thread ?? await this.prisma.aiChatThread.create({ data: { userId, title: threadTitle(message) } });
    await this.saveTurn(t.id, message, reply, facts.length ? facts : null);
    return { threadId: t.id, reply, facts, sources: verified, redirected: false };
  }

  private async saveTurn(threadId: string, question: string, answer: string, facts: RelationFact[] | null) {
    await this.prisma.aiChatMessage.create({ data: { threadId, role: 'user', content: question } });
    await this.prisma.aiChatMessage.create({ data: { threadId, role: 'assistant', content: answer, facts: facts ? (facts as unknown as Prisma.InputJsonValue) : undefined } });
    await this.prisma.aiChatThread.update({ where: { id: threadId }, data: { updatedAt: new Date() } });
  }

  async threads(userId: string) {
    return this.prisma.aiChatThread.findMany({
      where: { userId }, orderBy: { updatedAt: 'desc' }, take: 50,
      select: { id: true, title: true, updatedAt: true },
    });
  }

  async messages(userId: string, threadId: string) {
    const t = await this.prisma.aiChatThread.findFirst({ where: { id: threadId, userId } });
    if (!t) throw new NotFoundException('Percakapan tidak ditemukan');
    return this.prisma.aiChatMessage.findMany({
      where: { threadId }, orderBy: { createdAt: 'asc' },
      select: { id: true, role: true, content: true, facts: true, createdAt: true },
    });
  }

  async deleteThread(userId: string, threadId: string) {
    const { count } = await this.prisma.aiChatThread.deleteMany({ where: { id: threadId, userId } });
    if (!count) throw new NotFoundException('Percakapan tidak ditemukan');
    return { deleted: count };
  }

  async deleteAll(userId: string) {
    const { count } = await this.prisma.aiChatThread.deleteMany({ where: { userId } });
    return { deleted: count };
  }

  // ─── Alat baca-saja: SELALU dibatasi lingkup keluarga penanya ──
  async executeTool(userId: string, name: string, args: Record<string, unknown>, facts: RelationFact[]): Promise<unknown> {
    const scope = await this.genealogy.scopeOf(userId);
    const ego = await this.prisma.person.findUnique({ where: { userId }, select: { id: true } });
    if (!ego || scope.size === 0) return { hasil: [], catatan: 'Penanya belum punya silsilah di Digsan.' };

    if (name === 'cari_kerabat') {
      const nama = typeof args.nama === 'string' ? args.nama.trim().substring(0, 100) : '';
      if (nama.length < 2) return { galat: 'nama minimal 2 huruf' };
      const persons = await this.prisma.person.findMany({
        where: {
          id: { in: [...scope].filter((id) => id !== ego.id) },
          mergedIntoId: null, isPlaceholder: false,
          displayName: { contains: nama, mode: 'insensitive' },
        },
        select: { id: true, displayName: true, vitalStatus: true, birthDate: true },
        take: 8,
      });
      if (!persons.length) return { hasil: [], catatan: `Tidak ada "${nama}" di silsilah keluarga penanya.` };
      const g = await this.graph.loadGraph([ego.id, ...persons.map((p) => p.id)]);
      const hasil = persons.map((p) => ({
        id: p.id, nama: p.displayName,
        hubungan: relationOf(g, ego.id, p.id)?.label ?? 'belum terhitung',
        status: p.vitalStatus === 'DECEASED' ? 'wafat' : 'hidup',
        tahunLahir: p.birthDate ? new Date(p.birthDate).getUTCFullYear() : null,
      }));
      if (hasil.length === 1 && hasil[0].hubungan !== 'belum terhitung') {
        facts.push({ personId: hasil[0].id, nama: hasil[0].nama, label: hasil[0].hubungan });
      }
      return { hasil };
    }

    if (name === 'hubungan_dengan') {
      const personId = typeof args.personId === 'string' ? args.personId.trim() : '';
      // Dicek ulang di server: id di luar lingkup tidak pernah dibaca, apa pun isi prompt.
      if (!personId || personId === ego.id || !scope.has(personId)) {
        return { ditemukan: false, pesan: 'Orang ini tidak ada dalam silsilah keluarga penanya.' };
      }
      try {
        const rel = await this.genealogy.relationToMe(userId, personId);
        const label = rel.relation.label;
        facts.push({ personId, nama: rel.person.displayName, label });
        return { ditemukan: true, nama: rel.person.displayName, hubungan: label, semuaHubungan: rel.relations.map((x) => x.label) };
      } catch {
        return { ditemukan: false, pesan: 'Belum ditemukan hubungan keluarga dengan orang ini.' };
      }
    }

    return { galat: `alat tidak dikenal: ${name}` };
  }

  // ─── RAG ────────────────────────────────────────────────────
  /**
   * TJ-15: pencarian panduan memakai alur yang sama dengan Tanya Digsan —
   * BM25 dan vektor digabung RRF (bukan skor campuran ad-hoc). Tanpa vektor,
   * peringkat jatuh ke urutan BM25 murni — tetap bekerja.
   */
  private async retrieve(query: string) {
    const rows = await this.prisma.aiKnowledgeChunk.findMany({ where: { audience: 'member' }, select: { id: true, title: true, content: true, source: true, embedding: true } });
    const chunks = rows.map((r) => ({ ...r, docTitle: r.title, url: null, anchor: null }));
    let queryVec: number[] | null = null;
    let costUsd = 0;
    const indexed = rows.length > 0 && rows.every((r) => r.embedding.length > 0);
    const apiKey = resolveApiKey(process.env, 'member');
    if (indexed && apiKey) {
      try {
        const e = await embedTexts(apiKey, { input: [query], zdr: true });
        queryVec = e.vectors[0];
        costUsd = e.costUsd ?? 0;
      } catch (err) {
        this.logger.warn(`embedding kueri gagal, memakai pencarian leksikal: ${(err as Error).message}`);
      }
    }
    const bm = bm25Rank(query, chunks);
    const vec = queryVec ? vectorRank(queryVec, chunks) : [];
    const fused = rrfFuse([bm, vec].filter((l) => l.length));
    const byId = new Map(chunks.map((c) => [c.id, c]));
    const picked = fused.slice(0, 5).map((f) => byId.get(f.id)!).filter(Boolean);
    return { chunks: picked, costUsd };
  }

  /** Muat ulang panduan dari `prisma/knowledge/*.md`; embedding bila kunci admin tersedia. */
  async reindexKnowledge(): Promise<{ chunks: number; embedded: boolean }> {
    if (!existsSync(KNOWLEDGE_DIR)) throw new BadRequestException('Folder panduan tidak ditemukan');
    const chunks = readdirSync(KNOWLEDGE_DIR).filter((f) => f.endsWith('.md'))
      .flatMap((f) => chunkMarkdown(f.replace(/\.md$/, ''), readFileSync(join(KNOWLEDGE_DIR, f), 'utf8')));
    let vectors: number[][] | null = null;
    const apiKey = resolveApiKey(process.env, 'admin');
    if (apiKey && chunks.length) {
      try {
        vectors = (await embedTexts(apiKey, { input: chunks.map((c) => `${c.title}\n${c.content}`), zdr: false })).vectors;
      } catch (err) {
        this.logger.warn(`embedding panduan gagal, disimpan tanpa vektor: ${(err as Error).message}`);
      }
    }
    await this.prisma.$transaction([
      // Hanya panduan anggota — korpus publik Tanya Digsan (TJ-01) dikelola terpisah.
      this.prisma.aiKnowledgeChunk.deleteMany({ where: { audience: 'member' } }),
      this.prisma.aiKnowledgeChunk.createMany({
        data: chunks.map((c, i) => ({
          source: c.source, title: c.title, content: c.content,
          embedding: vectors?.[i] ?? [], embeddingModel: vectors ? EMBEDDING_MODEL : null,
        })),
      }),
    ]);
    return { chunks: chunks.length, embedded: !!vectors };
  }
}
