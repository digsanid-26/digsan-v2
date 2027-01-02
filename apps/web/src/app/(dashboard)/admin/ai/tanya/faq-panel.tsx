'use client';

/**
 * TJ-13 — Panel FAQ dinamis di dalam lab Tanya Digsan:
 * 1. Usulan dari pengelompokan pertanyaan «belum ditemukan» — mesin menyusun
 *    draf berbasis sumber terverifikasi, tetapi yang menerbitkan selalu admin.
 * 2. Editor butir FAQ — konten halaman /faq landing kini digerakkan data.
 */

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Sparkles, Trash2 } from 'lucide-react';
import { useAuthApi } from '@/lib/hooks';

type FaqItem = { id: string; groupTitle: string; question: string; answer: string; sortOrder: number; isPublished: boolean };
type DraftSource = { quote: string; url: string | null; docTitle: string; heading: string };
type Suggestion = {
  id: string; representative: string; examples: string[]; questionCount: number; status: string;
  draftAnswer: string | null; draftSources: DraftSource[] | null;
};

const card = 'rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-5';
const input = 'w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-white/5 px-3 py-2 text-sm text-slate-900 dark:text-white';
const btn = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-500`;
const btnGhost = `${btn} border border-slate-300 dark:border-white/15 text-slate-700 dark:text-white/70 hover:border-slate-400`;

export default function FaqPanel() {
  const { request } = useAuthApi();
  const [items, setItems] = useState<FaqItem[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [newItem, setNewItem] = useState({ groupTitle: '', question: '', answer: '' });
  const [editing, setEditing] = useState<FaqItem | null>(null);
  const [publish, setPublish] = useState<{ id: string; groupTitle: string; question: string; answer: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [it, sg] = await Promise.all([
        request<FaqItem[]>('/admin/ai/tanya/faq/items'),
        request<Suggestion[]>('/admin/ai/tanya/faq/suggestions'),
      ]);
      setItems(it); setSuggestions(sg);
    } catch (e) { setMsg((e as Error).message); }
  }, [request]);
  useEffect(() => { load(); }, [load]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setMsg('');
    try { await fn(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(''); }
  };

  const analyze = () => act('analyze', async () => {
    const r = await request<{ suggestions: number; analyzed: number; embedded?: number; note?: string }>('/admin/ai/tanya/faq/suggestions/analyze', { method: 'POST', body: '{}' });
    setMsg(r.note ?? `Analisis ${r.analyzed} pertanyaan unik → ${r.suggestions} usulan baru (yang sudah ditindak tidak disentuh).`);
    await load();
  });

  const draft = (s: Suggestion) => act(`d-${s.id}`, async () => {
    const r = await request<{ drafted: boolean; reason?: string }>(`/admin/ai/tanya/faq/suggestions/${s.id}/draft`, { method: 'POST', body: '{}' });
    if (!r.drafted) setMsg(`Draf tidak dibuat: ${r.reason}`);
    else setMsg('Draf tersusun — periksa dan sunting sebelum menerbitkan.');
    await load();
  });

  const doPublish = () => act('pub', async () => {
    if (!publish) return;
    await request(`/admin/ai/tanya/faq/suggestions/${publish.id}/publish`, {
      method: 'POST',
      body: JSON.stringify({ groupTitle: publish.groupTitle, question: publish.question, answer: publish.answer, isPublished: true }),
    });
    setPublish(null);
    setMsg('Butir FAQ diterbitkan. Halaman /faq termuat ulang dalam ±5 menit (ISR); korpus chatbox ikut memperbaruinya pada indeks ulang berikutnya.');
    await load();
  });

  const dismiss = (s: Suggestion) => act(`x-${s.id}`, async () => {
    await request(`/admin/ai/tanya/faq/suggestions/${s.id}/dismiss`, { method: 'POST', body: '{}' });
    await load();
  });

  const saveItem = () => act('saveitem', async () => {
    if (editing?.id) {
      await request(`/admin/ai/tanya/faq/items/${editing.id}`, { method: 'PUT', body: JSON.stringify(editing) });
    } else if (editing) {
      await request('/admin/ai/tanya/faq/items', { method: 'POST', body: JSON.stringify(editing) });
    }
    setEditing(null);
    await load();
  });

  const togglePublish = (it: FaqItem) => act(`p-${it.id}`, async () => {
    await request(`/admin/ai/tanya/faq/items/${it.id}`, { method: 'PUT', body: JSON.stringify({ isPublished: !it.isPublished }) });
    await load();
  });

  const removeItem = (it: FaqItem) => act(`r-${it.id}`, async () => {
    if (!confirm(`Hapus butir «${it.question}»?`)) return;
    await request(`/admin/ai/tanya/faq/items/${it.id}`, { method: 'DELETE' });
    await load();
  });

  const pending = suggestions.filter((s) => s.status === 'pending');
  const done = suggestions.filter((s) => s.status !== 'pending');

  return (
    <div className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-white">FAQ dinamis</h2>
          <p className="text-xs text-slate-500 dark:text-white/40 mt-1 max-w-2xl">
            Pertanyaan «belum ditemukan» yang berulang dikelompokkan menjadi usulan. Mesin boleh menyusun draf — hanya dari sumber
            resmi dengan kutipan terverifikasi — tetapi tidak ada yang terbit tanpa tangan admin. Butir terbit tampil di halaman /faq dalam ±5 menit.
          </p>
        </div>
        <button onClick={analyze} disabled={!!busy} className={`${btnPrimary} ml-auto`}>
          {busy === 'analyze' ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Analisis pertanyaan belum-ditemukan
        </button>
      </div>
      {msg && <p className="mt-3 text-sm text-blue-700 dark:text-blue-300">{msg}</p>}

      {/* ── Usulan ── */}
      <div className="mt-5">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-white/85">Usulan ({pending.length} menunggu{done.length ? ` · ${done.length} sudah ditindak` : ''})</h3>
        <ul className="mt-2 space-y-3">
          {pending.map((s) => (
            <li key={s.id} className="rounded-lg border border-slate-200 dark:border-white/10 p-3">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-medium text-sm text-slate-900 dark:text-white">{s.representative}</span>
                <span className="text-[11px] rounded bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 px-1.5">{s.questionCount}× ditanyakan</span>
                <span className="ml-auto flex gap-1.5">
                  <button onClick={() => draft(s)} disabled={!!busy} className={btnGhost}>
                    {busy === `d-${s.id}` ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} Susun draf
                  </button>
                  <button
                    onClick={() => setPublish({ id: s.id, groupTitle: '', question: s.representative, answer: s.draftAnswer ?? '' })}
                    className={btnPrimary}
                  >
                    Terbitkan…
                  </button>
                  <button onClick={() => dismiss(s)} disabled={!!busy} className={btnGhost}>Abaikan</button>
                </span>
              </div>
              {!!s.examples.length && (
                <p className="mt-1 text-xs text-slate-500 dark:text-white/40">Senada: {s.examples.slice(0, 4).join(' · ')}{s.examples.length > 4 ? ` (+${s.examples.length - 4})` : ''}</p>
              )}
              {s.draftAnswer && (
                <div className="mt-2 rounded bg-slate-50 dark:bg-white/5 p-2.5 text-sm text-slate-700 dark:text-white/75">
                  <p className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-white/35 mb-1">Draf AI — belum terbit, wajib diperiksa</p>
                  {s.draftAnswer}
                  {!!s.draftSources?.length && (
                    <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-400 dark:text-white/40">
                      {s.draftSources.map((src, i) => (
                        <li key={i}>«{src.quote.length > 90 ? `${src.quote.slice(0, 90)}…` : src.quote}» — {src.docTitle}{src.url ? ` (${src.url})` : ''}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          ))}
          {!pending.length && <li className="text-sm text-slate-500 dark:text-white/40">Tidak ada usulan menunggu. Jalankan analisis setelah ada pertanyaan belum-ditemukan yang menumpuk.</li>}
        </ul>
      </div>

      {/* ── Form terbit dari usulan ── */}
      {publish && (
        <div className="mt-4 rounded-lg border border-blue-300 dark:border-blue-500/30 bg-blue-50/50 dark:bg-blue-500/5 p-4 space-y-2">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Terbitkan sebagai butir FAQ — periksa dan sunting dulu</h4>
          <input className={input} placeholder="Kelompok (mis. Umum, Akun, Market)" value={publish.groupTitle} onChange={(e) => setPublish({ ...publish, groupTitle: e.target.value })} />
          <input className={input} placeholder="Pertanyaan" value={publish.question} onChange={(e) => setPublish({ ...publish, question: e.target.value })} />
          <textarea className={`${input} h-28`} placeholder="Jawaban (paragraf dipisah baris kosong)" value={publish.answer} onChange={(e) => setPublish({ ...publish, answer: e.target.value })} />
          <div className="flex gap-2">
            <button onClick={doPublish} disabled={!!busy || !publish.groupTitle.trim() || !publish.question.trim() || !publish.answer.trim()} className={btnPrimary}>
              {busy === 'pub' ? <Loader2 size={13} className="animate-spin" /> : null} Terbitkan
            </button>
            <button onClick={() => setPublish(null)} className={btnGhost}>Batal</button>
          </div>
        </div>
      )}

      {/* ── Butir FAQ ── */}
      <div className="mt-6">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-white/85">Butir FAQ ({items.filter((i) => i.isPublished).length} terbit / {items.length})</h3>
          <button onClick={() => setEditing({ id: '', groupTitle: '', question: '', answer: '', sortOrder: 0, isPublished: true })} className={`${btnGhost} ml-auto`}>+ Tambah butir</button>
        </div>

        {editing && (
          <div className="mt-3 rounded-lg border border-slate-300 dark:border-white/15 p-4 space-y-2">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{editing.id ? 'Sunting butir' : 'Butir baru'}</h4>
            <input className={input} placeholder="Kelompok" value={editing.groupTitle} onChange={(e) => setEditing({ ...editing, groupTitle: e.target.value })} />
            <input className={input} placeholder="Pertanyaan" value={editing.question} onChange={(e) => setEditing({ ...editing, question: e.target.value })} />
            <textarea className={`${input} h-28`} placeholder="Jawaban (paragraf dipisah baris kosong)" value={editing.answer} onChange={(e) => setEditing({ ...editing, answer: e.target.value })} />
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-white/70">
              <input type="checkbox" checked={editing.isPublished} onChange={(e) => setEditing({ ...editing, isPublished: e.target.checked })} />
              Terbit (tampil di halaman /faq)
            </label>
            <div className="flex gap-2">
              <button onClick={saveItem} disabled={!!busy || !editing.groupTitle.trim() || !editing.question.trim() || !editing.answer.trim()} className={btnPrimary}>
                {busy === 'saveitem' ? <Loader2 size={13} className="animate-spin" /> : null} Simpan
              </button>
              <button onClick={() => setEditing(null)} className={btnGhost}>Batal</button>
            </div>
          </div>
        )}

        <ul className="mt-3 space-y-2 text-sm">
          {items.map((it) => (
            <li key={it.id} className="flex flex-wrap items-baseline gap-2 border-t border-slate-100 dark:border-white/5 pt-2">
              <span className="text-[11px] rounded bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-white/50 px-1.5">{it.groupTitle}</span>
              <span className="text-slate-800 dark:text-white/85">{it.question}</span>
              <span className="ml-auto flex gap-1.5 items-center">
                <button onClick={() => togglePublish(it)} disabled={!!busy} className={`${btnGhost} ${it.isPublished ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                  {it.isPublished ? 'Terbit' : 'Draf'}
                </button>
                <button onClick={() => setEditing(it)} className={btnGhost}>Sunting</button>
                <button onClick={() => removeItem(it)} disabled={!!busy} className={btnGhost}><Trash2 size={12} /></button>
              </span>
            </li>
          ))}
          {!items.length && <li className="text-slate-500 dark:text-white/40">Belum ada butir — jalankan seed-faq untuk mengisi konten awal.</li>}
        </ul>
      </div>
    </div>
  );
}
