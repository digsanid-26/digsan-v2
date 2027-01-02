import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { embedTexts, resolveApiKey } from './openrouter.adapter';
import { TanyaService } from './tanya.service';
import { clusterQuestions, dedupeQuestions, MIN_CLUSTER_SIZE } from './faq-cluster.util';

@Injectable()
export class FaqService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tanya: TanyaService,
  ) {}

  /* ---------- Publik ---------- */

  async publicList() {
    const items = await this.prisma.faqItem.findMany({
      where: { isPublished: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    const groups = new Map<string, { title: string; items: { question: string; answer: string }[] }>();
    for (const it of items) {
      if (!groups.has(it.groupTitle)) groups.set(it.groupTitle, { title: it.groupTitle, items: [] });
      groups.get(it.groupTitle)!.items.push({ question: it.question, answer: it.answer });
    }
    return { groups: [...groups.values()] };
  }

  /* ---------- Admin: kelola butir ---------- */

  adminListItems() {
    return this.prisma.faqItem.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }

  async createItem(input: { groupTitle: string; question: string; answer: string; isPublished?: boolean }) {
    if (!input.groupTitle?.trim() || !input.question?.trim() || !input.answer?.trim()) {
      throw new BadRequestException('Kelompok, pertanyaan, dan jawaban wajib diisi.');
    }
    const max = await this.prisma.faqItem.aggregate({ _max: { sortOrder: true } });
    return this.prisma.faqItem.create({
      data: {
        groupTitle: input.groupTitle.trim(), question: input.question.trim(), answer: input.answer.trim(),
        isPublished: input.isPublished ?? false, sortOrder: (max._max.sortOrder ?? 0) + 1,
      },
    });
  }

  async updateItem(id: string, input: Partial<{ groupTitle: string; question: string; answer: string; isPublished: boolean; sortOrder: number }>) {
    const item = await this.prisma.faqItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Butir FAQ tidak ditemukan.');
    return this.prisma.faqItem.update({
      where: { id },
      data: {
        ...(input.groupTitle !== undefined && { groupTitle: input.groupTitle.trim() }),
        ...(input.question !== undefined && { question: input.question.trim() }),
        ...(input.answer !== undefined && { answer: input.answer.trim() }),
        ...(input.isPublished !== undefined && { isPublished: input.isPublished }),
        ...(input.sortOrder !== undefined && { sortOrder: input.sortOrder }),
      },
    });
  }

  async deleteItem(id: string) {
    const item = await this.prisma.faqItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Butir FAQ tidak ditemukan.');
    await this.prisma.faqSuggestion.updateMany({ where: { faqItemId: id }, data: { faqItemId: null } });
    await this.prisma.faqItem.delete({ where: { id } });
    return { deleted: true };
  }

  /* ---------- Usulan dari pertanyaan belum-ditemukan ---------- */

  async listSuggestions(status?: string) {
    const where: Record<string, unknown> = {};
    if (status && ['pending', 'published', 'dismissed'].includes(status)) where.status = status;
    return this.prisma.faqSuggestion.findMany({ where, orderBy: [{ status: 'asc' }, { questionCount: 'desc' }] });
  }

  /**
   * Analisis ulang: kelompokkan pertanyaan belum-ditemukan 90 hari terakhir.
   * Usulan yang masih pending diganti total (analisis adalah potret ulang);
   * yang sudah published/dismissed tidak disentuh — keputusan admin tidak
   * pernah ditimpa mesin.
   */
  async analyze() {
    const since = new Date(Date.now() - 90 * 24 * 3600e3);
    const logs = await this.prisma.aiQaLog.findMany({
      where: { status: 'belum_ditemukan', channel: { in: ['widget', 'demo'] }, createdAt: { gte: since } },
      select: { question: true },
    });
    const deduped = dedupeQuestions(logs.map((l) => l.question));
    if (!deduped.length) {
      return { suggestions: 0, analyzed: 0, note: 'Tidak ada pertanyaan belum-ditemukan dalam 90 hari terakhir.' };
    }

    const apiKey = resolveApiKey(process.env, 'public');
    if (!apiKey) throw new BadRequestException('Kunci OpenRouter untuk audiens publik belum diatur — pengelompokan memerlukan embedding.');

    // Satu panggilan batch untuk semua pertanyaan — hemat dan cepat.
    // Pertanyaan yang gagal di-embed dilompati, bukan menggagalkan seluruh analisis.
    let vectors: (number[] | null)[] = [];
    try {
      const e = await embedTexts(apiKey, { input: deduped.map((d) => d.question), zdr: true });
      vectors = e.vectors;
    } catch {
      vectors = [];
    }
    const withVec = deduped
      .map((d, i) => ({ question: d.question, vector: vectors[i] ?? [], count: d.count }))
      .filter((d) => d.vector.length > 0);
    const clusters = clusterQuestions(withVec).filter((c) => c.examples.length + 1 >= MIN_CLUSTER_SIZE);

    await this.prisma.faqSuggestion.deleteMany({ where: { status: 'pending' } });
    for (const c of clusters) {
      await this.prisma.faqSuggestion.create({
        data: { representative: c.representative, examples: c.examples, questionCount: c.count },
      });
    }
    return { suggestions: clusters.length, analyzed: deduped.length, embedded: withVec.length };
  }

  /**
   * Susun draf jawaban untuk satu usulan — memakai pipeline K6 yang sama
   * persis dengan chatbox: retrieval, grading, dan verifikasi kutipan
   * kata-demi-kata. Bila pipeline menyatakan tidak ditemukan atau kutipan
   * tidak sah, draf tidak dibuat — jawaban tanpa sumber bukan draf,
   * melainkan karangan.
   */
  async draftAnswer(id: string) {
    const s = await this.prisma.faqSuggestion.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Usulan tidak ditemukan.');
    if (s.status !== 'pending') throw new BadRequestException('Usulan ini sudah ditindak.');

    let r;
    try {
      r = await this.tanya.answerInternal(s.representative);
    } catch (e) {
      return { drafted: false as const, reason: `Pipeline gagal: ${(e as Error).message}` };
    }
    if (r.status !== 'dijawab' || !r.answer) {
      return { drafted: false as const, reason: 'Sumber resmi untuk pertanyaan ini tidak ditemukan di korpus — draf tidak dibuat. Tambahkan halaman sumber dulu, atau tulis jawaban manual lewat editor butir.' };
    }
    if (!r.citationVerified || !r.sources.length) {
      return { drafted: false as const, reason: 'Jawaban tidak memiliki satu pun kutipan yang sah terhadap sumber — draf tidak dibuat (jawaban tanpa bukti tidak layak jadi FAQ).' };
    }
    const sources = r.sources.map((src) => ({ quote: src.quote, url: src.url, docTitle: src.docTitle, heading: src.title }));
    await this.prisma.faqSuggestion.update({ where: { id }, data: { draftAnswer: r.answer, draftSources: sources } });
    return { drafted: true as const, answer: r.answer, sources };
  }

  /**
   * Terbitkan usulan menjadi butir FAQ — selalu tindakan admin, tidak pernah
   * otomatis. Isi butir datang dari editor admin (yang mungkin menyunting
   * draf), bukan mentah dari AI.
   */
  async publishSuggestion(id: string, input: { groupTitle: string; question: string; answer: string; isPublished?: boolean }) {
    const s = await this.prisma.faqSuggestion.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Usulan tidak ditemukan.');
    if (s.status !== 'pending') throw new BadRequestException('Usulan ini sudah ditindak.');
    const item = await this.createItem(input);
    await this.prisma.faqSuggestion.update({ where: { id }, data: { status: 'published', faqItemId: item.id } });
    return { item, suggestionId: id };
  }

  async dismissSuggestion(id: string) {
    const s = await this.prisma.faqSuggestion.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Usulan tidak ditemukan.');
    if (s.status !== 'pending') throw new BadRequestException('Usulan ini sudah ditindak.');
    return this.prisma.faqSuggestion.update({ where: { id }, data: { status: 'dismissed' } });
  }
}
