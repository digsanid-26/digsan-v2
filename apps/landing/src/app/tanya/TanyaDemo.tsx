'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, CircleSlash, AlertTriangle, Scale, XCircle } from 'lucide-react';
import TanyaChat, { ChatEntry } from '../components/TanyaChat';
import { tanyaInfo, TanyaConfig, TanyaTraceStep } from '../../lib/tanya';

const STEP_LABEL: Record<string, string> = {
  validate: '1 · Validasi',
  rewrite: '2 · Tulis ulang pertanyaan',
  bm25: '3 · Cari kata kunci (BM25)',
  vector: '4 · Cari vektor',
  fuse: '5 · Gabung (RRF)',
  grade: '6 · Nilai relevansi',
  answer: '7 · Jawab berkutipan',
  check: '8 · Periksa kutipan',
  format: '9 · Format & log',
  A1: 'Aturan A1 · minta perjelas',
  A2: 'Aturan A2 · ulang cari diperluas',
  A3: 'Aturan A3 · belum ditemukan',
  A4: 'Aturan A4 · susun ulang kutipan',
  A5: 'Aturan A5 · langkah dilompati',
};

const RULES = [
  ['A1', 'Pertanyaan kosong/terlalu pendek → minta diperjelas tanpa mencari.'],
  ['A2', 'Tidak ada potongan relevan → ulangi pencarian sekali dengan kueri diperluas.'],
  ['A3', 'Tetap tidak ada → jawab «belum ditemukan» dan hubungkan ke tim.'],
  ['A4', 'Kutipan tidak ada di teks asli → susun ulang sekali; gagal lagi → «belum ditemukan».'],
  ['A5', 'Langkah dimatikan di susunan → dilompati dan dicatat di jejak.'],
];

function StepIcon({ s }: { s: TanyaTraceStep['status'] }) {
  if (s === 'ran') return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
  if (s === 'skipped') return <CircleSlash className="w-4 h-4 text-white/30 shrink-0" />;
  if (s === 'failed') return <XCircle className="w-4 h-4 text-red-400 shrink-0" />;
  return <Scale className="w-4 h-4 text-amber-300 shrink-0" />;
}

export default function TanyaDemo() {
  const [configs, setConfigs] = useState<TanyaConfig[]>([]);
  const [config, setConfig] = useState('K6');
  const [last, setLast] = useState<ChatEntry | null>(null);

  useEffect(() => { tanyaInfo().then((i) => setConfigs(i.configs)).catch(() => {}); }, []);

  const r = last?.result;

  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-6xl mx-auto px-5 py-10">
        <a href="/" className="text-sm text-white/40 hover:text-white">&larr; Beranda</a>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-4">Tanya Digsan</h1>
        <p className="mt-3 max-w-3xl text-white/65 leading-relaxed">
          Chatbot tanya jawab berbahasa Indonesia yang <strong className="text-white/85">hanya menjawab dari halaman resmi Digsan</strong>.
          Setiap jawaban membawa kutipan yang dicocokkan ulang oleh mesin dengan teks aslinya — bila sumbernya tidak ada,
          ia menjawab «belum ditemukan» alih-alih mengarang. Halaman ini memperlihatkan isi dapurnya: sembilan langkah,
          lima aturan, dan enam susunan pembanding.
        </p>

        <div className="mt-8 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6">
          <section className="rounded-2xl border border-white/10 bg-white/[0.02] flex flex-col h-[640px] overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-white/10">
              <label htmlFor="cfg" className="text-xs text-white/50">Susunan</label>
              <select
                id="cfg" value={config} onChange={(e) => setConfig(e.target.value)}
                className="min-w-0 max-w-full flex-1 sm:flex-none rounded-lg bg-white/5 border border-white/10 px-2 py-1 text-sm text-white"
              >
                {(configs?.length ? configs : [{ key: 'K6', label: 'Lengkap', steps: {} }]).map((c) => (
                  <option key={c.key} value={c.key} className="bg-[#0b0b1a]">{c.key} — {c.label}</option>
                ))}
              </select>
              {config !== 'K6' && <span className="text-[11px] text-amber-300/80">susunan pembanding — produksi memakai K6</span>}
            </div>
            <div className="flex-1 min-h-0"><TanyaChat demo config={config} onResult={setLast} /></div>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 h-[640px] overflow-y-auto">
            <h2 className="font-semibold">Jejak langkah</h2>
            {!last && <p className="mt-3 text-sm text-white/50">Ajukan pertanyaan untuk melihat bagaimana jawabannya disusun.</p>}
            {last?.error && <p className="mt-3 text-sm text-amber-200 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" /> {last.error}</p>}
            {r && (
              <>
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <Stat k="Status" v={r.status.replace('_', ' ')} />
                  <Stat k="Kutipan" v={r.sources.length ? (r.citationVerified ? 'terverifikasi' : 'TIDAK terverifikasi') : '—'} />
                  <Stat k="Latensi" v={`${(r.latencyMs / 1000).toFixed(1)} dtk`} />
                  <Stat k="Biaya" v={r.costUsd != null ? `$${r.costUsd.toFixed(5)}` : '—'} />
                </div>
                {r.rewrittenQuery && <p className="mt-3 text-xs text-white/55">Kueri tulis ulang: <span className="text-white/85">{r.rewrittenQuery}</span></p>}
                <ol className="mt-4 space-y-2">
                  {(r.trace ?? []).map((t, i) => (
                    <li key={i} className="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2">
                      <div className="flex items-center gap-2 text-sm">
                        <StepIcon s={t.status} />
                        <span className={t.status === 'skipped' ? 'text-white/40' : 'text-white/90'}>{STEP_LABEL[t.step] ?? t.step}</span>
                        {t.ms != null && <span className="ml-auto text-[11px] text-white/35">{t.ms} ms</span>}
                      </div>
                      {t.note && <p className="mt-1 text-xs text-white/50">{t.note}</p>}
                      {t.data && <TraceData step={t.step} data={t.data} />}
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        </div>

        <section className="mt-10 grid md:grid-cols-2 gap-6 text-sm text-white/65 leading-relaxed">
          <div>
            <h2 className="text-lg font-semibold text-white">Lima aturan jika-maka</h2>
            <ul className="mt-3 space-y-2">
              {RULES.map(([k, v]) => <li key={k}><strong className="text-amber-300">{k}</strong> — {v}</li>)}
            </ul>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-white">Tentang proyek ini</h2>
            <p className="mt-3">
              Penerapan produksi dari rancangan prototipe RAG riset berbahasa Indonesia: pencarian hibrida
              BM25 + vektor multibahasa digabung dengan <em>Reciprocal Rank Fusion</em>, penilaian relevansi, dan
              verifikasi kutipan programatik. Tiap langkah dapat dimatikan sehingga enam susunan (K1–K6) bisa
              dibandingkan pada set 30 pertanyaan uji dengan ekspor CSV. Korpusnya diambil langsung dari halaman
              publik yang tayang, jadi tidak pernah menyimpang dari isi situs.
            </p>
            <p className="mt-3 text-white/45 text-xs">
              Pertanyaan Anda dicatat tanpa alamat IP mentah, disimpan paling lama 90 hari, dan diproses penyedia AI
              dengan mode tanpa retensi data. Jangan menuliskan data pribadi di sini.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-lg bg-white/5 px-2.5 py-2">
      <p className="text-white/40">{k}</p>
      <p className="text-white/90 font-medium capitalize">{v}</p>
    </div>
  );
}

function TraceData({ step, data }: { step: string; data: Record<string, unknown> }) {
  const rows = (x: unknown) => (Array.isArray(x) ? (x as Record<string, unknown>[]) : []);
  if (step === 'bm25' || step === 'vector') {
    const hits = rows(data.hits);
    if (!hits.length) return <p className="mt-1 text-xs text-white/40">tidak ada hasil</p>;
    return <p className="mt-1 text-xs text-white/50 break-all">{hits.map((h) => `${String(h.id)} (${h.score})`).join(' · ')}</p>;
  }
  if (step === 'fuse') {
    return (
      <table className="mt-2 w-full text-[11px] text-white/60">
        <thead><tr className="text-white/35 text-left"><th className="font-normal">Potongan</th><th className="font-normal">BM25</th><th className="font-normal">Vektor</th><th className="font-normal">RRF</th></tr></thead>
        <tbody>
          {rows(data.top).map((r) => (
            <tr key={String(r.id)}><td className="pr-2 py-0.5">{String(r.title ?? r.id)}</td><td>{String(r.bm25Rank ?? '—')}</td><td>{String(r.vectorRank ?? '—')}</td><td>{r.rrf == null ? '—' : String(r.rrf)}</td></tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (step === 'grade') {
    return <p className="mt-1 text-xs text-white/50 break-all">ambang {String(data.threshold)} · {rows(data.scores).map((s) => `${String(s.id)}: ${s.score}`).join(' · ')}</p>;
  }
  if (step === 'check') {
    const bad = rows(data.invalid);
    return (
      <p className="mt-1 text-xs text-white/50">
        {String(data.valid)} kutipan sah{bad.length ? ` · ${bad.length} ditolak: ${bad.map((b) => String(b.reason)).join('; ')}` : ''}
      </p>
    );
  }
  if (step === 'rewrite') return <p className="mt-1 text-xs text-white/50">{String(data.query)}{data.expand ? ' (diperluas)' : ''}</p>;
  return null;
}
