'use client';

/**
 * TJ-01/10/11/14 — Lab Tanya Digsan: korpus publik, batas laju, set uji,
 * evaluasi batch per susunan K1–K6 dengan ekspor CSV, dan pertanyaan terbaru.
 * Kriteria penerimaan (K6): 100% kutipan terverifikasi, dokumen tepat ≥ 18/25,
 * ≥ 4/5 pertanyaan di luar cakupan dijawab «belum ditemukan».
 */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Loader2, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useAuthApi } from '@/lib/hooks';
import { authedFetch } from '@/lib/session';
import { useAuth } from '@/components/providers/auth-provider';
import FaqPanel from './faq-panel';

type Limits = { perMinute: number; perDay: number; globalPerDay: number };
type Stats = { today: number; notFound: number; monthCostUsd: number; chunks: number; embedded: number; openTickets: number; limits: Limits };
type Ticket = { id: string; question: string; contact: string | null; status: string; adminNote: string | null; createdAt: string; resolvedAt: string | null; qaLog: { id: string; answer: string; status: string } | null };
type Notify = { wa: string; email: string };
type Item = { id: string; question: string; answerable: boolean; expectedDoc: string | null; isActive: boolean };
type ConfigSummary = {
  config: string; label: string; total: number; errors: number;
  citationVerified: { pass: number; of: number }; docHit: { hit: number; of: number }; outOfScope: { notFound: number; of: number };
  avgLatencyMs: number; costUsd: number;
};
type Summary = { runId: string; running: boolean; planned: number; done: number; configs: ConfigSummary[] };
type Run = { runId: string; rows: number; startedAt: string; costUsd: number };
type Log = { id: string; channel: string; question: string; status: string; answer: string; citationVerified: boolean; createdAt: string };

const CONFIGS = ['K1', 'K2', 'K3', 'K4', 'K5', 'K6'];
const DOCS = ['/faq', '/kebijakan-refund', '/syarat-ketentuan', '/privasi', '/hapus-akun', '/kontak'];
const card = 'bg-white dark:bg-white/[0.03] rounded-xl border border-slate-200 dark:border-white/[0.06] p-5';

/** Ambang proporsional dari kriteria portfolio (18/25 dan 4/5). */
const pct = (a: number, b: number) => (b ? a / b : 1);
const okDoc = (s: ConfigSummary) => pct(s.docHit.hit, s.docHit.of) >= 18 / 25;
const okOut = (s: ConfigSummary) => pct(s.outOfScope.notFound, s.outOfScope.of) >= 4 / 5;
const okCite = (s: ConfigSummary) => s.citationVerified.pass === s.citationVerified.of;

export default function TanyaLabPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { request } = useAuthApi();
  const isAdmin = user?.roles?.includes('admin') || user?.roles?.includes('super_admin');

  const [stats, setStats] = useState<Stats | null>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [picked, setPicked] = useState<string[]>(['K6']);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState({ question: '', answerable: true, expectedDoc: '/faq' });
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [ticketFilter, setTicketFilter] = useState('open');
  const [notify, setNotify] = useState<Notify>({ wa: '', email: '' });

  useEffect(() => { if (user && !isAdmin) router.replace('/dashboard'); }, [user, isAdmin, router]);

  const load = useCallback(async () => {
    try {
      const [s, it, r, l] = await Promise.all([
        request<Stats>('/admin/ai/tanya/stats'), request<Item[]>('/admin/ai/tanya/eval/items'),
        request<Run[]>('/admin/ai/tanya/eval/runs'), request<Log[]>('/admin/ai/tanya/logs'),
      ]);
      setStats(s); setLimits(s.limits); setItems(it); setRuns(r); setLogs(l);
      const [t, n] = await Promise.all([request<Ticket[]>('/admin/ai/tanya/tickets?status=' + ticketFilter), request<Notify>('/admin/ai/tanya/notify')]);
      setTickets(t); setNotify(n);
    } catch (e) { setMsg((e as Error).message); }
  }, [request]);

  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  const loadTickets = useCallback(async () => {
    try { setTickets(await request<Ticket[]>('/admin/ai/tanya/tickets?status=' + ticketFilter)); } catch { /* ditampilkan kosong */ }
  }, [request, ticketFilter]);
  useEffect(() => { loadTickets(); }, [loadTickets]);
  if (!isAdmin) return null;

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setMsg('');
    try { await fn(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(''); }
  };

  const reindex = () => act('reindex', async () => {
    const r = await request<{ pages: number; chunks: number; embedded: number; reused: number; removed: number; failedPages: { path: string; error: string }[] }>('/admin/ai/tanya/reindex', { method: 'POST', body: '{}' });
    setMsg(`Korpus: ${r.pages} halaman, ${r.chunks} potongan (${r.embedded} di-embed, ${r.reused} dipakai ulang, ${r.removed} dihapus)` +
      (r.failedPages.length ? ` — GAGAL: ${r.failedPages.map((f) => `${f.path} (${f.error})`).join(', ')}` : ''));
    await load();
  });

  const saveLimits = () => act('limits', async () => {
    setLimits(await request<Limits>('/admin/ai/tanya/limits', { method: 'PUT', body: JSON.stringify(limits) }));
    setMsg('Batas tersimpan.');
  });

  const addItem = () => act('add', async () => {
    await request('/admin/ai/tanya/eval/items', { method: 'POST', body: JSON.stringify({ ...draft, expectedDoc: draft.answerable ? draft.expectedDoc : null }) });
    setDraft({ ...draft, question: '' });
    await load();
  });

  const toggleItem = (it: Item) => act(it.id, async () => {
    await request(`/admin/ai/tanya/eval/items/${it.id}`, { method: 'PUT', body: JSON.stringify({ ...it, isActive: !it.isActive }) });
    await load();
  });

  const removeItem = (it: Item) => act(it.id, async () => {
    if (!confirm(`Hapus pertanyaan uji «${it.question}»?`)) return;
    await request(`/admin/ai/tanya/eval/items/${it.id}`, { method: 'DELETE' });
    await load();
  });

  const active = items.filter((i) => i.isActive).length;
  const run = () => act('run', async () => {
    if (!confirm(`Menjalankan ${active} pertanyaan × ${picked.length} susunan = ${active * picked.length} pertanyaan ke model (hingga ±4 panggilan per pertanyaan), dibebankan ke anggaran AI admin. Lanjutkan?`)) return;
    let s = await request<Summary>('/admin/ai/tanya/eval/run', { method: 'POST', body: JSON.stringify({ configs: picked }) });
    setSummary(s);
    // Putaran berjalan di latar server — pantau progresnya.
    while (s.running) {
      await new Promise((r) => setTimeout(r, 3000));
      s = await request<Summary>(`/admin/ai/tanya/eval/runs/${encodeURIComponent(s.runId)}`);
      setSummary(s);
    }
    await load();
  });

  const openRun = (runId: string) => act(runId, async () => setSummary(await request<Summary>(`/admin/ai/tanya/eval/runs/${encodeURIComponent(runId)}`)));

  const csv = (runId: string) => act(`csv-${runId}`, async () => {
    const res = await authedFetch(`/admin/ai/tanya/eval/runs/${encodeURIComponent(runId)}/csv`);
    if (!res.ok) throw new Error('Gagal mengunduh CSV');
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: `tanya-${runId}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  });

  const saveNotify = () => act('notify', async () => {
    setNotify(await request<Notify>('/admin/ai/tanya/notify', { method: 'PUT', body: JSON.stringify(notify) }));
    setMsg('Penerima notifikasi eskalasi tersimpan.');
  });

  const setTicket = (t: Ticket, status: string) => act(`t-${t.id}`, async () => {
    await request(`/admin/ai/tanya/tickets/${t.id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    await loadTickets();
  });

  const saveNote = (t: Ticket, adminNote: string) => act(`t-${t.id}`, async () => {
    await request(`/admin/ai/tanya/tickets/${t.id}`, { method: 'PUT', body: JSON.stringify({ adminNote }) });
    await loadTickets();
  });

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Tanya Digsan — Lab</h1>
        <p className="text-sm text-slate-500 dark:text-white/50 mt-1">
          Chatbox publik yang menjawab hanya dari halaman resmi. Agen Customer Support (roadmap #7). Saklar darurat AI di{' '}
          <a href="/admin/ai" className="text-blue-600 dark:text-blue-400 underline">Panel AI</a> ikut menghentikannya.
        </p>
      </div>

      {msg && <div className="rounded-lg bg-blue-50 dark:bg-blue-500/10 text-blue-800 dark:text-blue-200 text-sm px-4 py-2">{msg}</div>}

      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {[
          ['Pertanyaan 24 jam', stats?.today ?? '—'],
          ['Belum ditemukan', stats ? `${stats.notFound} (${stats.today ? Math.round((stats.notFound / stats.today) * 100) : 0}%)` : '—'],
          ['Biaya bulan ini', stats ? `$${stats.monthCostUsd.toFixed(4)}` : '—'],
          ['Potongan korpus', stats?.chunks ?? '—'],
          ['Ber-vektor', stats ? `${stats.embedded}/${stats.chunks}` : '—'],
          ['Tiket terbuka', stats?.openTickets ?? '—'],
        ].map(([k, v]) => (
          <div key={String(k)} className={card}><p className="text-xs text-slate-500 dark:text-white/40">{k}</p><p className="text-lg font-semibold text-slate-900 dark:text-white">{v}</p></div>
        ))}
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className={card}>
          <h2 className="font-semibold text-slate-900 dark:text-white">Korpus publik</h2>
          <p className="text-sm text-slate-500 dark:text-white/50 mt-1">Diambil dari halaman yang tayang (FAQ, refund, S&amp;K, privasi, hapus akun, kontak). Jalankan ulang setelah mengubah halaman-halaman tersebut; bagian yang tidak berubah tidak di-embed ulang.</p>
          <button onClick={reindex} disabled={!!busy} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm px-4 py-2">
            {busy === 'reindex' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Indeks ulang
          </button>
        </div>
        <div className={card}>
          <h2 className="font-semibold text-slate-900 dark:text-white">Batas laju</h2>
          {limits && (
            <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
              {([['perMinute', 'per menit / pengunjung'], ['perDay', 'per hari / pengunjung'], ['globalPerDay', 'per hari / total']] as const).map(([k, label]) => (
                <label key={k} className="text-xs text-slate-500 dark:text-white/50">{label}
                  <input type="number" min={0} value={limits[k]} onChange={(e) => setLimits({ ...limits, [k]: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1 text-slate-900 dark:text-white" />
                </label>
              ))}
            </div>
          )}
          <button onClick={saveLimits} disabled={!!busy} className="mt-3 rounded-lg border border-slate-300 dark:border-white/15 text-sm px-4 py-2 text-slate-700 dark:text-white/80">Simpan batas</button>
        </div>
      </div>

      <div className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white mr-auto">Evaluasi batch</h2>
          {CONFIGS.map((k) => (
            <label key={k} className="flex items-center gap-1 text-sm text-slate-700 dark:text-white/80">
              <input type="checkbox" checked={picked.includes(k)} onChange={(e) => setPicked(e.target.checked ? [...picked, k] : picked.filter((x) => x !== k))} /> {k}
            </label>
          ))}
          <button onClick={run} disabled={!!busy || !picked.length || !active} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm px-4 py-2">
            {busy === 'run' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />} Jalankan {active} × {picked.length}
          </button>
        </div>
        {summary?.running && <p className="mt-2 text-xs text-slate-500">Berjalan di server: {summary.done}/{summary.planned} pertanyaan. Menutup halaman tidak menghentikan putaran — buka lagi dari «Putaran sebelumnya».</p>}

        {summary && (
          <div className="mt-4 overflow-x-auto">
            <p className="text-xs text-slate-500 dark:text-white/40 mb-2">Putaran {summary.runId}</p>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500 dark:text-white/40">
                <th className="py-1">Susunan</th><th>Kutipan sah</th><th>Dokumen tepat</th><th>Luar cakupan ditolak</th><th>Galat</th><th>Latensi</th><th>Biaya</th>
              </tr></thead>
              <tbody>
                {summary.configs.map((s) => (
                  <tr key={s.config} className="border-t border-slate-100 dark:border-white/5 text-slate-800 dark:text-white/85">
                    <td className="py-1.5"><strong>{s.config}</strong> <span className="text-xs text-slate-500 dark:text-white/40">{s.label}</span></td>
                    <td className={okCite(s) ? 'text-emerald-600' : 'text-red-600'}>{s.citationVerified.pass}/{s.citationVerified.of}</td>
                    <td className={okDoc(s) ? 'text-emerald-600' : 'text-red-600'}>{s.docHit.hit}/{s.docHit.of}</td>
                    <td className={okOut(s) ? 'text-emerald-600' : 'text-red-600'}>{s.outOfScope.notFound}/{s.outOfScope.of}</td>
                    <td>{s.errors}</td><td>{(s.avgLatencyMs / 1000).toFixed(1)} dtk</td><td>${s.costUsd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button onClick={() => csv(summary.runId)} className="mt-3 inline-flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400"><Download className="w-4 h-4" /> Unduh CSV</button>
          </div>
        )}

        {runs.length > 0 && (
          <div className="mt-4">
            <p className="text-xs text-slate-500 dark:text-white/40">Putaran sebelumnya</p>
            <ul className="mt-1 space-y-1 text-sm">
              {runs.map((r) => (
                <li key={r.runId} className="flex items-center gap-3 text-slate-700 dark:text-white/75">
                  <button onClick={() => openRun(r.runId)} className="underline">{r.runId}</button>
                  <span className="text-xs text-slate-500">{r.rows} baris · ${r.costUsd.toFixed(4)} · {new Date(r.startedAt).toLocaleString('id-ID')}</span>
                  <button onClick={() => csv(r.runId)} aria-label="Unduh CSV"><Download className="w-4 h-4" /></button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className={card}>
        <h2 className="font-semibold text-slate-900 dark:text-white">Set pertanyaan uji ({active} aktif)</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <input value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} placeholder="Pertanyaan uji (parafrasekan, jangan menyalin judul halaman)"
            className="flex-1 min-w-[240px] rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-sm text-slate-900 dark:text-white" />
          <select value={draft.answerable ? draft.expectedDoc : ''} onChange={(e) => setDraft({ ...draft, answerable: !!e.target.value, expectedDoc: e.target.value || draft.expectedDoc })}
            className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-2 text-sm text-slate-900 dark:text-white">
            {DOCS.map((d) => <option key={d} value={d}>{d}</option>)}
            <option value="">di luar cakupan</option>
          </select>
          <button onClick={addItem} disabled={!!busy || !draft.question.trim()} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 text-white text-sm px-3 py-2 disabled:opacity-50"><Plus className="w-4 h-4" /> Tambah</button>
        </div>
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-white/5 text-sm">
          {items.map((it) => (
            <li key={it.id} className={`flex items-center gap-3 py-1.5 ${it.isActive ? '' : 'opacity-40'}`}>
              <input type="checkbox" checked={it.isActive} onChange={() => toggleItem(it)} aria-label="Aktif" />
              <span className="flex-1 text-slate-800 dark:text-white/85">{it.question}</span>
              <span className="text-xs text-slate-500 dark:text-white/40">{it.answerable ? it.expectedDoc : 'di luar cakupan'}</span>
              <button onClick={() => removeItem(it)} aria-label="Hapus" className="text-slate-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      </div>

      <div className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white mr-auto">Tiket eskalasi (TJ-12)</h2>
          {(['open', 'in_progress', 'resolved', 'closed', 'all'] as const).map((f) => (
            <button key={f} onClick={() => setTicketFilter(f)} className={`text-xs rounded-full px-3 py-1 border ${ticketFilter === f ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 dark:border-white/15 text-slate-600 dark:text-white/60'}`}>
              {{ open: 'Terbuka', in_progress: 'Diproses', resolved: 'Terjawab', closed: 'Ditutup', all: 'Semua' }[f]}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-white/40 mt-1">Kontak pelapor hanya tersimpan bila ia mencentang persetujuan. Balas langsung ke kontaknya — sistem tidak mengirim balasan otomatis ke pelapor.</p>
        <ul className="mt-3 space-y-3 text-sm">
          {tickets.map((t) => (
            <li key={t.id} className="rounded-lg border border-slate-200 dark:border-white/10 p-3 space-y-2">
              <div className="flex flex-wrap gap-2 items-baseline">
                <span className={`text-[11px] rounded px-1.5 ${t.status === 'open' ? 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300' : t.status === 'in_progress' ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'}`}>{t.status.replace('_', ' ')}</span>
                <span className="text-slate-800 dark:text-white/85 font-medium">{t.question}</span>
                <span className="ml-auto text-[11px] text-slate-400">{new Date(t.createdAt).toLocaleString('id-ID')}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-white/50">
                {t.contact ? <>Kontak: <strong className="text-slate-700 dark:text-white/80">{t.contact}</strong></> : '(tanpa kontak — tercatat sebagai sinyal saja)'}
                {t.qaLog && <> · jawaban AI saat itu: <em>«{t.qaLog.answer.slice(0, 120)}{t.qaLog.answer.length > 120 ? '…' : ''}»</em></>}
              </p>
              <div className="flex flex-wrap gap-2 items-center">
                <input defaultValue={t.adminNote ?? ''} placeholder="Catatan penanganan…" onBlur={(e) => { if (e.target.value !== (t.adminNote ?? '')) saveNote(t, e.target.value); }}
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1 text-xs text-slate-900 dark:text-white" />
                {t.status !== 'in_progress' && <button onClick={() => setTicket(t, 'in_progress')} disabled={!!busy} className="text-xs rounded border border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-300 px-2 py-1">Proses</button>}
                {t.status !== 'resolved' && <button onClick={() => setTicket(t, 'resolved')} disabled={!!busy} className="text-xs rounded border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 px-2 py-1">Terjawab</button>}
                {t.status !== 'closed' && <button onClick={() => setTicket(t, 'closed')} disabled={!!busy} className="text-xs rounded border border-slate-300 dark:border-white/20 text-slate-600 dark:text-white/60 px-2 py-1">Tutup</button>}
                {t.status !== 'open' && <button onClick={() => setTicket(t, 'open')} disabled={!!busy} className="text-xs text-slate-400 underline">buka lagi</button>}
              </div>
            </li>
          ))}
          {!tickets.length && <li className="text-slate-500 dark:text-white/40">Tidak ada tiket pada filter ini.</li>}
        </ul>

        <div className="mt-5 border-t border-slate-100 dark:border-white/5 pt-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Notifikasi tiket baru</h3>
          <p className="text-xs text-slate-500 dark:text-white/40 mt-1">Penerima pemberitahuan saat pengunjung mengirim tiket. Kosongkan keduanya untuk mematikan — tiket tetap tercatat di inbox ini. WhatsApp memakai Fonnte; tanpa kunci aktif, pesan hanya tercatat di log server.</p>
          <div className="mt-2 flex flex-wrap gap-2 items-center">
            <input value={notify.wa} onChange={(e) => setNotify({ ...notify, wa: e.target.value })} placeholder="WA admin, mis. 0853…"
              className="w-56 rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-sm text-slate-900 dark:text-white" />
            <input value={notify.email} onChange={(e) => setNotify({ ...notify, email: e.target.value })} placeholder="email admin"
              className="w-56 rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-sm text-slate-900 dark:text-white" />
            <button onClick={saveNotify} disabled={!!busy} className="rounded-lg bg-blue-600 text-white text-sm px-4 py-2 disabled:opacity-50">Simpan</button>
          </div>
        </div>
      </div>

      <div className={card}>
        <h2 className="font-semibold text-slate-900 dark:text-white">50 pertanyaan publik terakhir</h2>
        <p className="text-xs text-slate-500 dark:text-white/40 mt-1">Bahan FAQ dinamis: pertanyaan «belum ditemukan» yang berulang layak dijawab di halaman FAQ, lalu indeks ulang. Tidak ada yang terbit otomatis.</p>
        <ul className="mt-3 space-y-2 text-sm">
          {logs.map((l) => (
            <li key={l.id} className="border-t border-slate-100 dark:border-white/5 pt-2">
              <div className="flex gap-2 items-baseline">
                <span className={`text-[11px] rounded px-1.5 ${l.status === 'dijawab' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'}`}>{l.status.replace('_', ' ')}</span>
                <span className="text-slate-800 dark:text-white/85">{l.question}</span>
                <span className="ml-auto text-[11px] text-slate-400">{l.channel} · {new Date(l.createdAt).toLocaleString('id-ID')}</span>
              </div>
            </li>
          ))}
          {!logs.length && <li className="text-slate-500 dark:text-white/40">Belum ada pertanyaan.</li>}
        </ul>
      </div>

      <FaqPanel />
    </div>
  );
}
