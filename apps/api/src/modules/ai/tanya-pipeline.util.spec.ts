import {
  QA_CONFIGS, QaChunk, QaPorts, bm25Rank, checkCitations, resolveQaConfig, rrfFuse, runQaPipeline, verifyQuote,
  NOT_FOUND_TEXT, CLARIFY_TEXT,
} from './tanya-pipeline.util';
import { htmlToChunks, textFragment } from './tanya-corpus.util';

const chunks: QaChunk[] = [
  { id: '/faq#daftar', docTitle: 'FAQ', title: 'Akun › Bagaimana cara mendaftar?', url: 'https://digsan.id/faq', anchor: ':~:text=daftar',
    content: 'Tiga cara: email dengan verifikasi tautan, akun Google, atau nomor WhatsApp dengan kode OTP.', embedding: [1, 0, 0] },
  { id: '/kebijakan-refund#waktu', docTitle: 'Refund', title: 'Waktu proses', url: 'https://digsan.id/kebijakan-refund', anchor: null,
    content: 'Refund diproses dalam 3 sampai 14 hari kerja setelah pengajuan disetujui.', embedding: [0, 1, 0] },
  { id: '/kontak#jam', docTitle: 'Kontak', title: 'Jam layanan', url: 'https://digsan.id/kontak', anchor: null,
    content: 'Senin sampai Jumat pukul 09.00 hingga 17.00 WIB.', embedding: [0, 0, 1] },
];

function ports(over: Partial<QaPorts> = {}): QaPorts & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    rewrite: async ({ question, expand }) => { calls.push(expand ? 'rewrite+' : 'rewrite'); return { query: question, costUsd: 0.001 }; },
    embed: async () => { calls.push('embed'); return { vector: [1, 0, 0], costUsd: 0.0001 }; },
    grade: async ({ chunks: cs }) => { calls.push('grade'); return { scores: cs.map((c) => ({ id: c.id, score: c.id === '/faq#daftar' ? 0.9 : 0.1 })) }; },
    answer: async () => {
      calls.push('answer');
      return { text: 'Anda bisa mendaftar lewat email, Google, atau WhatsApp.', notFound: false,
        citations: [{ chunkId: '/faq#daftar', quote: 'akun Google, atau nomor WhatsApp dengan kode OTP' }] };
    },
    ...over,
  };
}

const run = (question: string, p: QaPorts, key = 'K6') => runQaPipeline({ question, chunks, config: resolveQaConfig(key), ports: p });

describe('verifikasi kutipan', () => {
  it('kutipan persis lolos, beda spasi/kapital tetap lolos', () => {
    expect(verifyQuote('akun Google, atau nomor WhatsApp', chunks[0].content)).toBe(true);
    expect(verifyQuote('AKUN   google, atau Nomor whatsapp', chunks[0].content)).toBe(true);
  });
  it('kutipan karangan ditolak', () => {
    expect(verifyQuote('akun Facebook atau nomor WhatsApp', chunks[0].content)).toBe(false);
  });
  it('kutipan terlalu pendek ditolak', () => {
    expect(verifyQuote('Google', chunks[0].content)).toBe(false);
  });
  it('elipsis: segmen harus ada dan berurutan', () => {
    expect(verifyQuote('Tiga cara: email … kode OTP dan seterusnya', chunks[0].content)).toBe(false);
    expect(verifyQuote('Tiga cara: email dengan … nomor WhatsApp dengan kode', chunks[0].content)).toBe(true);
    expect(verifyQuote('nomor WhatsApp dengan kode … Tiga cara: email dengan', chunks[0].content)).toBe(false);
  });
  it('ID potongan di luar hasil pencarian ditolak', () => {
    const r = checkCitations([{ chunkId: '/rahasia', quote: 'apa saja yang cukup panjang' }], chunks);
    expect(r[0]).toMatchObject({ valid: false, reason: 'potongan di luar hasil pencarian' });
  });
});

describe('pencarian', () => {
  it('BM25 menemukan potongan yang tepat, skor 0 tidak dikembalikan', () => {
    const r = bm25Rank('berapa lama refund diproses', chunks);
    expect(r[0].id).toBe('/kebijakan-refund#waktu');
    expect(r.find((x) => x.id === '/kontak#jam')).toBeUndefined();
  });
  it('RRF menggabungkan peringkat tanpa peduli skala skor', () => {
    const f = rrfFuse([[{ id: 'a', score: 100 }, { id: 'b', score: 1 }], [{ id: 'b', score: 0.9 }, { id: 'c', score: 0.8 }]], 60);
    expect(f[0].id).toBe('b');
    expect(f.map((x) => x.id).sort()).toEqual(['a', 'b', 'c']);
  });
  it('susunan tanpa pencarian dipaksa memakai BM25', () => {
    expect(resolveQaConfig('K6', { steps: { bm25: false, vector: false } as never }).steps.bm25).toBe(true);
  });
  it('enam susunan K1–K6 tersedia; kunci tak dikenal jatuh ke K6', () => {
    expect(Object.keys(QA_CONFIGS)).toEqual(['K1', 'K2', 'K3', 'K4', 'K5', 'K6']);
    expect(resolveQaConfig('ngawur').key).toBe('K6');
  });
});

describe('alur 9 langkah + aturan', () => {
  it('jalur bahagia K6: dijawab, sumber terverifikasi, tertaut ke halaman', async () => {
    const p = ports();
    const r = await run('Bagaimana cara mendaftar di Digsan?', p);
    expect(r.status).toBe('dijawab');
    expect(r.citationVerified).toBe(true);
    expect(r.sources[0]).toMatchObject({ chunkId: '/faq#daftar', url: 'https://digsan.id/faq#:~:text=daftar' });
    expect(p.calls).toEqual(['rewrite', 'embed', 'grade', 'answer']);
    expect(r.costUsd).toBeCloseTo(0.0011);
  });

  it('A1: pertanyaan terlalu pendek → perjelas, tanpa memanggil apa pun', async () => {
    const p = ports();
    const r = await run('hai?', p);
    expect(r).toMatchObject({ status: 'perjelas', answer: CLARIFY_TEXT });
    expect(p.calls).toEqual([]);
    expect(r.trace.some((t) => t.step === 'A1')).toBe(true);
  });

  it('pertanyaan fatwa dialihkan tanpa memanggil model', async () => {
    const p = ports();
    const r = await run('Apa hukum waris menurut islam untuk anak angkat?', p);
    expect(r.status).toBe('dialihkan');
    expect(p.calls).toEqual([]);
  });

  it('A2 + A3: tidak ada yang relevan → ulang cari diperluas sekali, lalu belum ditemukan', async () => {
    const p = ports({ grade: async ({ chunks: cs }) => ({ scores: cs.map((c) => ({ id: c.id, score: 0.1 })) }) });
    const r = await run('Berapa harga saham Digsan hari ini?', p);
    expect(r).toMatchObject({ status: 'belum_ditemukan', answer: NOT_FOUND_TEXT });
    expect(p.calls.filter((c) => c === 'rewrite+')).toHaveLength(1);
    expect(p.calls).not.toContain('answer');
    expect(r.trace.map((t) => t.step)).toEqual(expect.arrayContaining(['A2', 'A3']));
  });

  it('model menyatakan sumber tidak memuat jawaban → belum ditemukan', async () => {
    const p = ports({ answer: async () => ({ text: '', citations: [], notFound: true }) });
    expect((await run('Bagaimana cara mendaftar di Digsan?', p)).status).toBe('belum_ditemukan');
  });

  it('A4: kutipan karangan → susun ulang sekali, sukses dari kutipan valid', async () => {
    let n = 0;
    const p = ports({
      answer: async () => {
        n++;
        return n === 1
          ? { text: 'x', notFound: false, citations: [
            { chunkId: '/faq#daftar', quote: 'akun Google, atau nomor WhatsApp' },
            { chunkId: '/faq#daftar', quote: 'daftar lewat Facebook juga bisa' }] }
          : { text: 'Lewat email, Google, atau WhatsApp.', notFound: false, citations: [{ chunkId: '/faq#daftar', quote: 'email dengan verifikasi tautan' }] };
      },
    });
    const r = await run('Bagaimana cara mendaftar di Digsan?', p);
    expect(n).toBe(2);
    expect(r.status).toBe('dijawab');
    expect(r.sources).toHaveLength(1);
    expect(r.citationVerified).toBe(true);
    expect(r.trace.some((t) => t.step === 'A4')).toBe(true);
  });

  it('A4: susun ulang tetap gagal → belum ditemukan, kutipan palsu tidak pernah tampil', async () => {
    let n = 0;
    const p = ports({
      answer: async () => {
        n++;
        return n === 1
          ? { text: 'x', notFound: false, citations: [{ chunkId: '/faq#daftar', quote: 'akun Google, atau nomor WhatsApp' }, { chunkId: '/faq#daftar', quote: 'karangan bebas yang panjang sekali' }] }
          : { text: 'y', notFound: false, citations: [{ chunkId: '/faq#daftar', quote: 'masih karangan yang panjang sekali' }] };
      },
    });
    const r = await run('Bagaimana cara mendaftar di Digsan?', p);
    expect(r.status).toBe('belum_ditemukan');
    expect(r.sources).toEqual([]);
  });

  it('A5: K1 melompati tulis ulang, vektor, penilaian, periksa — dan mencatatnya', async () => {
    const p = ports();
    const r = await run('Bagaimana cara mendaftar di Digsan?', p, 'K1');
    expect(p.calls).toEqual(['answer']);
    const skipped = r.trace.filter((t) => t.status === 'skipped').map((t) => t.step);
    expect(skipped).toEqual(expect.arrayContaining(['rewrite', 'vector', 'grade', 'check']));
    expect(r.trace.filter((t) => t.step === 'A5').length).toBeGreaterThanOrEqual(4);
  });

  it('tanpa langkah periksa, kutipan karangan tetap tampil TAPI tercatat citationVerified=false', async () => {
    const p = ports({ answer: async () => ({ text: 'x', notFound: false, citations: [{ chunkId: '/faq#daftar', quote: 'karangan bebas yang panjang sekali' }] }) });
    const r = await run('Bagaimana cara mendaftar di Digsan?', p, 'K5');
    expect(r.status).toBe('dijawab');
    expect(r.citationVerified).toBe(false);
  });

  it('penilai gagal → tidak menjawab tanpa saringan', async () => {
    const p = ports({ grade: async () => { throw new Error('timeout'); } });
    const r = await run('Bagaimana cara mendaftar di Digsan?', p);
    expect(r.status).toBe('belum_ditemukan');
    expect(p.calls).not.toContain('answer');
  });

  it('vektor gagal → tetap menjawab dari BM25, kegagalan tercatat', async () => {
    const p = ports({ embed: async () => { throw new Error('402'); } });
    const r = await run('Bagaimana cara mendaftar di Digsan?', p);
    expect(r.status).toBe('dijawab');
    expect(r.trace.find((t) => t.step === 'vector')?.status).toBe('failed');
  });
});

describe('korpus dari HTML halaman', () => {
  const html = `<html><body><nav>Menu Beranda</nav><main>
    <a href="/">&larr; Beranda</a><h1 class="x">Pertanyaan Umum</h1><p>Belum menemukan jawaban? Hubungi kami.</p>
    <section><h2>Akun</h2><div><h3>Bagaimana cara mendaftar?</h3><p>Tiga cara: email &amp; Google.</p></div>
    <div><h3>Bagaimana cara menghapus akun?</h3><p>Lihat halaman Hapus Akun.</p></div></section>
    <aside data-qa-ignore><p>Tanya Digsan widget</p></aside><script>var x="<h2>jahat</h2>"</script>
  </main><footer>Hak cipta</footer></body></html>`;
  const { chunks: cs, pageText } = htmlToChunks(html, { path: '/faq', docTitle: 'FAQ', baseUrl: 'https://digsan.id/' });

  it('memotong per judul dengan konteks h2 › h3 dan entitas terdekode', () => {
    expect(cs.map((c) => c.title)).toEqual(['Pertanyaan Umum', 'Akun › Bagaimana cara mendaftar?', 'Akun › Bagaimana cara menghapus akun?']);
    expect(cs[1].content).toBe('Tiga cara: email & Google.');
    expect(cs[1].url).toBe('https://digsan.id/faq');
    expect(cs[1].anchor).toBe(textFragment('Bagaimana cara mendaftar?'));
  });
  it('nav, footer, skrip, dan widget (aside) tidak masuk korpus', () => {
    expect(pageText).not.toMatch(/Menu Beranda|Hak cipta|widget|jahat/);
  });
  it('offset karakter menunjuk teks yang sama persis; id & hash stabil', () => {
    for (const c of cs) expect(pageText.slice(c.charStart, c.charEnd)).toBe(c.content);
    const again = htmlToChunks(html, { path: '/faq', docTitle: 'FAQ', baseUrl: 'https://digsan.id' }).chunks;
    expect(again.map((c) => [c.id, c.contentHash])).toEqual(cs.map((c) => [c.id, c.contentHash]));
    expect(new Set(cs.map((c) => c.id)).size).toBe(cs.length);
  });
});

import { effectivePrivacy, mayRunTask } from './ai-policy.util';

describe('kebijakan audiens public', () => {
  const t = { key: 'public.qa.answer', audience: 'public', isEnabled: true, privacy: 'standard', minTier: null, limits: null };
  it('tugas public tanpa ZDR tidak pernah sampai ke penyedia', () => {
    expect(effectivePrivacy(t)).toBeNull();
    expect(effectivePrivacy({ ...t, privacy: 'zdr' })).toBe('zdr');
  });
  it('saklar darurat ikut menghentikan tugas public; pengunjung tanpa login boleh menjalankan', () => {
    const anon = { userId: null, isAdmin: false, tier: null };
    expect(mayRunTask(t, anon, { memberAiKilled: true }).ok).toBe(false);
    expect(mayRunTask(t, anon, { memberAiKilled: false }).ok).toBe(true);
  });
});
