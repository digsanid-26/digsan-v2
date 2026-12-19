'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuthApi } from '@/lib/hooks';
import { Bot, Loader2, Send, ShieldCheck, Trash2, Plus, GitBranch, BookOpen } from 'lucide-react';

type Fact = { personId: string; nama: string; label: string };
type Msg = { id: string; role: 'user' | 'assistant'; content: string; facts?: Fact[] | null };
type Thread = { id: string; title: string; updatedAt: string };
type Estimate = { creditsNeeded: number; balance: number; sufficient: boolean; consented: boolean };

const TASK = 'member.assistant';
const unwrap = <T,>(r: unknown): T => ((r as { data?: T }).data ?? r) as T;

const SUGGESTIONS = [
  'Bagaimana cara menambahkan ibu tiri?',
  'Apa hubungan saya dengan …?',
  'Bagaimana cara mengundang keluarga?',
  'Apa bedanya privasi Keluarga dan Pribadi?',
];

export default function AsistenPage() {
  const { request } = useAuthApi();
  const [eligible, setEligible] = useState<boolean | null>(null);
  const [ineligibleMsg, setIneligibleMsg] = useState('');
  const [est, setEst] = useState<Estimate | null>(null);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const loadEstimate = useCallback(async () => {
    try { setEst(unwrap<Estimate>(await request(`/ai/estimate/${TASK}`))); } catch { setEst(null); }
  }, [request]);
  const loadThreads = useCallback(async () => {
    try { setThreads(unwrap<Thread[]>(await request('/ai/assistant/threads'))); } catch { /* kosong */ }
  }, [request]);

  useEffect(() => {
    (async () => {
      try {
        const e = unwrap<{ eligible: boolean; message?: string }>(await request('/ai/assistant/eligibility'));
        setEligible(e.eligible); setIneligibleMsg(e.message ?? '');
      } catch { setEligible(false); }
    })();
    loadEstimate(); loadThreads();
  }, [request, loadEstimate, loadThreads]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  const openThread = async (id: string) => {
    setThreadId(id); setError(''); setSources([]);
    try { setMsgs(unwrap<Msg[]>(await request(`/ai/assistant/threads/${id}`))); } catch (e) { setError((e as Error).message); }
  };

  const newThread = () => { setThreadId(null); setMsgs([]); setSources([]); setError(''); };

  const consent = async () => {
    try { await request('/ai/consent', { method: 'POST', body: JSON.stringify({ taskKey: TASK }) }); await loadEstimate(); }
    catch (e) { setError((e as Error).message); }
  };

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setBusy(true); setError(''); setInput('');
    setMsgs((m) => [...m, { id: `tmp-${Date.now()}`, role: 'user', content: message }]);
    try {
      const r = unwrap<{ threadId: string; reply: string; facts: Fact[]; sources: string[] }>(
        await request('/ai/assistant/chat', { method: 'POST', body: JSON.stringify({ threadId, message }) }),
      );
      setThreadId(r.threadId);
      setMsgs((m) => [...m, { id: `a-${Date.now()}`, role: 'assistant', content: r.reply, facts: r.facts }]);
      setSources(r.sources ?? []);
      loadThreads(); loadEstimate();
    } catch (e) {
      setError((e as Error).message);
      setMsgs((m) => m.slice(0, -1));
      setInput(message);
    } finally { setBusy(false); }
  };

  const removeThread = async (id: string) => {
    if (!confirm('Hapus percakapan ini?')) return;
    await request(`/ai/assistant/threads/${id}`, { method: 'DELETE' }).catch(() => {});
    if (id === threadId) newThread();
    loadThreads();
  };

  const removeAll = async () => {
    if (!confirm('Hapus seluruh riwayat percakapan dengan Asisten?')) return;
    await request('/ai/assistant/threads', { method: 'DELETE' }).catch(() => {});
    newThread(); loadThreads();
  };

  if (eligible === false) {
    return (
      <div className="mx-auto max-w-xl p-6 text-center">
        <Bot className="mx-auto mb-3 text-slate-400" size={36} />
        <p className="text-sm text-slate-600 dark:text-white/60">{ineligibleMsg || 'Asisten Digsan belum tersedia untuk akun Anda.'}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-5rem)] max-w-5xl gap-4 p-4">
      {/* Riwayat */}
      <aside className="hidden w-60 shrink-0 flex-col rounded-xl border border-slate-200 bg-white p-3 md:flex dark:border-white/10 dark:bg-white/5">
        <button onClick={newThread} className="mb-3 flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white">
          <Plus size={13} /> Percakapan baru
        </button>
        <div className="flex-1 space-y-1 overflow-y-auto">
          {threads.map((t) => (
            <div key={t.id} className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs ${t.id === threadId ? 'bg-slate-100 dark:bg-white/10' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
              <button onClick={() => openThread(t.id)} className="flex-1 truncate text-left text-slate-700 dark:text-white/80">{t.title}</button>
              <button onClick={() => removeThread(t.id)} aria-label="Hapus percakapan" className="opacity-0 group-hover:opacity-100"><Trash2 size={12} className="text-slate-400 hover:text-rose-500" /></button>
            </div>
          ))}
          {!threads.length && <p className="px-2 text-[11px] text-slate-400">Belum ada percakapan.</p>}
        </div>
        {threads.length > 0 && (
          <button onClick={removeAll} className="mt-2 text-[11px] text-slate-400 underline hover:text-rose-500">Hapus semua riwayat</button>
        )}
      </aside>

      {/* Percakapan */}
      <section className="flex flex-1 flex-col rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-white/5">
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-white/5">
          <div className="flex items-center gap-2">
            <Bot size={18} className="text-emerald-600" />
            <div>
              <h1 className="text-sm font-semibold text-slate-900 dark:text-white">Asisten Digsan</h1>
              <p className="text-[11px] text-slate-500 dark:text-white/50">Bantuan aplikasi dan teman silsilah — hubungan dihitung dari pohon Anda, bukan ditebak.</p>
            </div>
          </div>
          {est && <span className="text-[11px] text-amber-600 dark:text-amber-300">{est.creditsNeeded} kredit/pesan · saldo {est.balance}</span>}
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {!msgs.length && (
            <div className="mx-auto max-w-md pt-8 text-center">
              <p className="mb-3 text-sm text-slate-600 dark:text-white/60">Tanyakan cara memakai Digsan atau tentang keluarga Anda.</p>
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => (s.includes('…') ? setInput(s.replace('…?', '')) : send(s))} disabled={!est?.consented}
                    className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-white/70">{s}</button>
                ))}
              </div>
              <p className="mt-4 text-[11px] text-slate-400">Asisten tidak memberi fatwa atau ajaran agama.</p>
            </div>
          )}
          {msgs.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${m.role === 'user' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-800 dark:bg-white/10 dark:text-white/90'}`}>
                <p className="whitespace-pre-wrap">{m.content}</p>
                {!!m.facts?.length && (
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-200 pt-2 dark:border-white/10">
                    {m.facts.map((f) => (
                      <span key={f.personId} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] text-emerald-700 dark:bg-black/30 dark:text-emerald-300">
                        <GitBranch size={10} /> {f.nama}: {f.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && <div className="flex items-center gap-2 text-xs text-slate-400"><Loader2 size={12} className="animate-spin" /> Asisten sedang menjawab…</div>}
          {sources.length > 0 && !busy && (
            <p className="flex items-center gap-1 text-[11px] text-slate-400"><BookOpen size={11} /> Dari panduan: {sources.join(' · ')}</p>
          )}
          <div ref={endRef} />
        </div>

        {error && <div className="mx-4 mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</div>}

        {est && !est.consented ? (
          <div className="border-t border-slate-100 p-4 dark:border-white/5">
            <p className="mb-2 text-xs text-slate-600 dark:text-white/60">
              Pesan Anda dan data silsilah yang relevan diproses oleh penyedia AI pihak ketiga dalam mode tanpa penyimpanan.
              Riwayat percakapan tersimpan di Digsan dan bisa Anda hapus kapan saja.
            </p>
            <button onClick={consent} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white">
              <ShieldCheck size={13} /> Setujui dan mulai
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-end gap-2 border-t border-slate-100 p-3 dark:border-white/5">
            <textarea
              value={input} onChange={(e) => setInput(e.target.value)} rows={1} maxLength={1000}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Tulis pertanyaan…"
              className="max-h-32 flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/10 dark:bg-black/20 dark:text-white"
            />
            <button type="submit" disabled={busy || !input.trim() || (est !== null && !est.sufficient)} className="rounded-lg bg-emerald-600 p-2.5 text-white disabled:opacity-50" aria-label="Kirim">
              <Send size={15} />
            </button>
          </form>
        )}
        {est && est.consented && !est.sufficient && (
          <p className="px-4 pb-3 text-[11px] text-amber-600">Kredit AI tidak cukup — <Link href="/kredit-ai" className="underline">isi di dompet Kredit AI</Link>.</p>
        )}
      </section>
    </div>
  );
}
