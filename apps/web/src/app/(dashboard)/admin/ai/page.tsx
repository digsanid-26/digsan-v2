'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import AdPromptBuilder, { EMPTY_BRIEF, type AdBrief } from '@/app/components/AdPromptBuilder';
import { mediaUrl } from '@/lib/media';
import {
  Bot, Coins, ListChecks, ScrollText, Boxes, Palette, Images, Wallet, Power,
  Play, RotateCcw, RefreshCw, Loader2, Check, X,
} from 'lucide-react';

const inputCls = 'w-full px-3 py-2 rounded-lg text-sm outline-none border bg-white border-slate-200 text-slate-900 focus:border-blue-400 dark:bg-[#0a0e1a] dark:border-white/15 dark:text-white';
const cardCls = 'rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-4';
const btnPrimary = 'px-3 py-1.5 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50 flex items-center gap-1.5';
const btnGhostSm = 'px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/15 text-slate-600 dark:text-white/60 hover:bg-slate-50 dark:hover:bg-white/5 flex items-center gap-1';

type Task = {
  id: string; key: string; label: string; modality: string; audience: string;
  primaryModelSlug: string; fallbackModels: string[]; isEnabled: boolean;
  privacy: string; budgetMonthlyUsd: number | null; creditCost: number | null;
  activePrompt: { id: string; version: number } | null;
};
type ModelRow = { id: string; slug: string; name: string; outputKind: string; isEnabled: boolean; isStale: boolean; contextLength: number | null };
type Generation = { id: string; taskKey: string; modelSlug: string; status: string; costUsd: number | null; durationMs: number | null; createdAt: string; error: string | null; actor: { name: string } | null };
type Asset = { id: string; url: string; kind: string; taskKey: string; status: string; costUsd: number | null; createdAt: string; usages: unknown[]; createdBy: { name: string } | null };
type PromptVersion = { id: string; version: number; systemTemplate: string; userTemplate: string; note: string | null; createdAt: string; createdBy: { name: string } | null };

const tabs = [
  { key: 'biaya', label: 'Biaya', icon: Coins },
  { key: 'tugas', label: 'Tugas', icon: ListChecks },
  { key: 'model', label: 'Model', icon: Boxes },
  { key: 'brand', label: 'Brand Kit', icon: Palette },
  { key: 'aset', label: 'Aset', icon: Images },
  { key: 'sosial', label: 'Media Sosial', icon: ScrollText },
  { key: 'anggaran', label: 'Anggaran', icon: Wallet },
] as const;

export default function AdminAiPage() {
  const { request } = useAuthApi();
  const [tab, setTab] = useState<(typeof tabs)[number]['key']>('biaya');
  const [error, setError] = useState('');

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-500/15 flex items-center justify-center">
          <Bot size={20} className="text-violet-600 dark:text-violet-400" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Digsan AI</h1>
          <p className="text-sm text-slate-500 dark:text-white/50">Konfigurasi AI terpusat — semua fitur memanggil tugas, bukan model.</p>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-white/10">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${
              tab === key
                ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 dark:text-white/50 hover:text-slate-700 dark:hover:text-white/70'
            }`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-rose-500">{error}</p>}
      {tab === 'biaya' && <BiayaTab request={request} setError={setError} />}
      {tab === 'tugas' && <TugasTab request={request} setError={setError} />}
      {tab === 'model' && <ModelTab request={request} setError={setError} />}
      {tab === 'brand' && <BrandTab request={request} setError={setError} />}
      {tab === 'aset' && <AsetTab request={request} setError={setError} />}
      {tab === 'sosial' && <SosialTab request={request} setError={setError} />}
      {tab === 'anggaran' && <AnggaranTab request={request} setError={setError} />}
    </div>
  );
}

type RequestFn = <T = any>(endpoint: string, options?: RequestInit) => Promise<T>;

// ─── Biaya: monthly summary + cost log ───────────────────────────
function BiayaTab({ request, setError }: { request: RequestFn; setError: (s: string) => void }) {
  const [data, setData] = useState<{ items: Generation[]; month: { audience: string; _sum: { costUsd: number | null } }[] } | null>(null);
  useEffect(() => {
    request('/admin/ai/generations').then(setData).catch((e) => setError(e.message));
  }, [request, setError]);
  if (!data) return <p className="text-sm text-slate-400">Memuat…</p>;
  const total = data.month.reduce((a, m) => a + (m._sum.costUsd ?? 0), 0);
  const fmt = (n: number | null) => (n == null ? '—' : n < 0.01 ? `$${(n * 1000).toFixed(2)}m` : `$${n.toFixed(4)}`);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className={cardCls}>
          <p className="text-xs text-slate-500 dark:text-white/50">Total bulan ini</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">${total.toFixed(4)}</p>
        </div>
        {data.month.map((m) => (
          <div key={m.audience} className={cardCls}>
            <p className="text-xs text-slate-500 dark:text-white/50">Audiens {m.audience}</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">${(m._sum.costUsd ?? 0).toFixed(4)}</p>
          </div>
        ))}
      </div>
      <div className={cardCls}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">Log generasi terbaru</h3>
        {data.items.length === 0 && <p className="text-sm text-slate-400">Belum ada panggilan tercatat.</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-100 dark:border-white/5">
                <th className="py-1.5 pr-3">Waktu</th><th className="pr-3">Tugas</th><th className="pr-3">Model</th>
                <th className="pr-3">Status</th><th className="pr-3">Biaya</th><th className="pr-3">Oleh</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((g) => (
                <tr key={g.id} className="border-b border-slate-50 dark:border-white/5">
                  <td className="py-1.5 pr-3 whitespace-nowrap text-slate-500 dark:text-white/50">{new Date(g.createdAt).toLocaleString('id-ID')}</td>
                  <td className="pr-3 font-mono">{g.taskKey}</td>
                  <td className="pr-3 font-mono text-slate-500">{g.modelSlug}</td>
                  <td className="pr-3">
                    <span className={g.status === 'success' ? 'text-emerald-500' : g.status === 'rejected' ? 'text-amber-500' : 'text-rose-500'}>{g.status}</span>
                  </td>
                  <td className="pr-3">{fmt(g.costUsd)}</td>
                  <td className="pr-3 text-slate-500">{g.actor?.name ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Tugas: list, edit model/enabled, prompt versions, playground ──
function TugasTab({ request, setError }: { request: RequestFn; setError: (s: string) => void }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => {
    request('/admin/ai/tasks').then(setTasks).catch((e) => setError(e.message));
  }, [request, setError]);
  useEffect(load, [load]);
  return (
    <div className="space-y-3">
      {tasks.map((t) => (
        <div key={t.id} className={cardCls}>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => request(`/admin/ai/tasks/${t.id}`, { method: 'PUT', body: JSON.stringify({ isEnabled: !t.isEnabled }) }).then(load).catch((e) => setError(e.message))}
              className={`w-9 h-5 rounded-full relative transition-colors ${t.isEnabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-white/20'}`}
              title={t.isEnabled ? 'Nonaktifkan' : 'Aktifkan'}
            >
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${t.isEnabled ? 'left-4.5 ml-0.5' : 'left-0.5'}`} />
            </button>
            <div className="flex-1 min-w-48">
              <p className="text-sm font-semibold text-slate-900 dark:text-white font-mono">{t.key}</p>
              <p className="text-xs text-slate-500 dark:text-white/50">
                {t.label} · {t.modality} · {t.audience} · {t.privacy === 'zdr' ? 'ZDR' : 'standar'}
                {t.activePrompt ? ` · prompt v${t.activePrompt.version}` : ' · tanpa prompt'}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-white/40">{t.primaryModelSlug}</span>
            <button onClick={() => setOpen(open === t.id ? null : t.id)} className={btnGhostSm}>
              {open === t.id ? 'Tutup' : 'Kelola'}
            </button>
          </div>
          {open === t.id && <TaskDetail task={t} request={request} reload={load} setError={setError} />}
        </div>
      ))}
    </div>
  );
}

function TaskDetail({ task, request, reload, setError }: { task: Task; request: RequestFn; reload: () => void; setError: (s: string) => void }) {
  const [prompts, setPrompts] = useState<PromptVersion[]>([]);
  const [model, setModel] = useState(task.primaryModelSlug);
  const [fallbacks, setFallbacks] = useState((task.fallbackModels ?? []).join(', '));
  const [budget, setBudget] = useState(task.budgetMonthlyUsd?.toString() ?? '');
  const [sysT, setSysT] = useState('');
  const [usrT, setUsrT] = useState('');
  const [note, setNote] = useState('');
  const [playInput, setPlayInput] = useState('{}');
  const [playOut, setPlayOut] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const loadPrompts = useCallback(() => {
    request(`/admin/ai/tasks/${task.id}/prompts`).then((rows: PromptVersion[]) => {
      setPrompts(rows);
      const active = rows.find((p) => p.id === task.activePrompt?.id) ?? rows[0];
      if (active) { setSysT(active.systemTemplate); setUsrT(active.userTemplate); }
    }).catch((e) => setError(e.message));
  }, [request, task.id, task.activePrompt?.id, setError]);
  useEffect(loadPrompts, [loadPrompts]);

  const saveConfig = async () => {
    setBusy(true); setMsg('');
    try {
      await request(`/admin/ai/tasks/${task.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          primaryModelSlug: model.trim(),
          fallbackModels: fallbacks.split(',').map((x) => x.trim()).filter(Boolean),
          budgetMonthlyUsd: budget ? Number(budget) : null,
        }),
      });
      setMsg('Konfigurasi tersimpan');
      reload();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const savePrompt = async () => {
    setBusy(true); setMsg('');
    try {
      await request(`/admin/ai/tasks/${task.id}/prompts`, {
        method: 'POST', body: JSON.stringify({ systemTemplate: sysT, userTemplate: usrT, note: note || undefined }),
      });
      setNote(''); setMsg('Versi prompt baru aktif');
      loadPrompts(); reload();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const rollback = async (promptId: string) => {
    await request(`/admin/ai/prompts/${promptId}/activate`, { method: 'POST' });
    setMsg('Versi lama diaktifkan kembali');
    loadPrompts(); reload();
  };

  const playground = async () => {
    setBusy(true); setPlayOut('');
    try {
      let vars: Record<string, unknown> = {};
      try { vars = JSON.parse(playInput || '{}'); } catch { setPlayOut('JSON variabel tidak valid'); setBusy(false); return; }
      const r = await request('/admin/ai/run', { method: 'POST', body: JSON.stringify({ taskKey: task.key, vars }) });
      setPlayOut(r.kind === 'text' ? r.text : `gambar: ${r.url}`);
    } catch (e) { setPlayOut(`Error: ${(e as Error).message}`); } finally { setBusy(false); }
  };

  return (
    <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/5 grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Konfigurasi</h4>
        <div>
          <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Model utama</label>
          <input value={model} onChange={(e) => setModel(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Model cadangan (koma)</label>
          <input value={fallbacks} onChange={(e) => setFallbacks(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Anggaran bulanan tugas (USD, kosong = tanpa batas)</label>
          <input value={budget} onChange={(e) => setBudget(e.target.value)} className={inputCls} type="number" min="0" step="0.01" />
        </div>
        <button onClick={saveConfig} disabled={busy} className={btnPrimary}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Simpan konfigurasi</button>

        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400 pt-2">Playground</h4>
        <textarea value={playInput} onChange={(e) => setPlayInput(e.target.value)} rows={2} className={inputCls} placeholder='variabel JSON, mis. {"judul":"Halo"}' />
        <button onClick={playground} disabled={busy} className={btnPrimary}><Play size={13} /> Jalankan</button>
        {playOut && <pre className="text-xs whitespace-pre-wrap rounded-lg bg-slate-50 dark:bg-black/30 p-3 max-h-48 overflow-auto">{playOut}</pre>}
      </div>

      <div className="space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Prompt (berversi)</h4>
        <div>
          <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Templat sistem</label>
          <textarea value={sysT} onChange={(e) => setSysT(e.target.value)} rows={3} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Templat pengguna</label>
          <textarea value={usrT} onChange={(e) => setUsrT(e.target.value)} rows={4} className={inputCls} />
        </div>
        <div className="flex gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="catatan perubahan" className={inputCls} />
          <button onClick={savePrompt} disabled={busy} className={btnPrimary}>Simpan sebagai versi baru</button>
        </div>
        <div className="space-y-1">
          {prompts.map((p) => (
            <div key={p.id} className="flex items-center gap-2 text-xs">
              <span className={`font-mono ${p.id === task.activePrompt?.id ? 'text-emerald-500 font-semibold' : 'text-slate-500'}`}>
                v{p.version}{p.id === task.activePrompt?.id ? ' (aktif)' : ''}
              </span>
              <span className="text-slate-400 flex-1 truncate">{p.note ?? '—'} · {new Date(p.createdAt).toLocaleDateString('id-ID')}</span>
              {p.id !== task.activePrompt?.id && (
                <button onClick={() => rollback(p.id)} className={btnGhostSm}><RotateCcw size={11} /> Kembalikan</button>
              )}
            </div>
          ))}
        </div>
        {msg && <p className="text-xs text-emerald-500">{msg}</p>}
      </div>
    </div>
  );
}

// ─── Model catalog ───────────────────────────────────────────────
function ModelTab({ request, setError }: { request: RequestFn; setError: (s: string) => void }) {
  const [models, setModels] = useState<ModelRow[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [filter, setFilter] = useState('');
  const load = useCallback(() => {
    request('/admin/ai/models').then(setModels).catch((e) => setError(e.message));
  }, [request, setError]);
  useEffect(load, [load]);

  const sync = async () => {
    setSyncing(true);
    try {
      const r = await request('/admin/ai/catalog/sync', { method: 'POST' });
      setError('');
      alert(`Sinkron selesai: ${r.upserted} model, ${r.staled} ditandai usang`);
      load();
    } catch (e) { setError((e as Error).message); } finally { setSyncing(false); }
  };

  const toggle = async (m: ModelRow) => {
    await request(`/admin/ai/models/${m.id}/enabled`, { method: 'POST', body: JSON.stringify({ enabled: !m.isEnabled }) });
    load();
  };

  const shown = models.filter((m) => !filter || m.outputKind === filter);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={sync} disabled={syncing} className={btnPrimary}>
          {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Sinkron dari OpenRouter
        </button>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="">semua modalitas</option>
          {['text', 'image', 'video', 'audio', 'embedding'].map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <span className="text-xs text-slate-400">{models.length} model di katalog · {models.filter((m) => m.isEnabled).length} diizinkan</span>
      </div>
      {models.length === 0 && <p className="text-sm text-slate-400">Katalog kosong — tekan tombol sinkron.</p>}
      <div className={`${cardCls} max-h-[32rem] overflow-auto`}>
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-white dark:bg-[#0d1220]">
            <tr className="text-left text-slate-400 border-b border-slate-100 dark:border-white/5">
              <th className="py-1.5 pr-3">Izinkan</th><th className="pr-3">Model</th><th className="pr-3">Modalitas</th><th className="pr-3">Konteks</th><th className="pr-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.id} className="border-b border-slate-50 dark:border-white/5">
                <td className="py-1.5 pr-3">
                  <button onClick={() => toggle(m)} className={`w-8 h-4.5 h-5 rounded-full relative transition-colors ${m.isEnabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-white/20'}`}>
                    <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${m.isEnabled ? 'left-3.5' : 'left-0.5'}`} />
                  </button>
                </td>
                <td className="pr-3"><span className="font-mono">{m.slug}</span><br /><span className="text-slate-400">{m.name}</span></td>
                <td className="pr-3">{m.outputKind}</td>
                <td className="pr-3">{m.contextLength ? `${Math.round(m.contextLength / 1024)}k` : '—'}</td>
                <td className="pr-3">{m.isStale ? <span className="text-amber-500">usang</span> : <span className="text-emerald-500">aktif</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Brand kit ───────────────────────────────────────────────────
function BrandTab({ request, setError }: { request: RequestFn; setError: (s: string) => void }) {
  const [tone, setTone] = useState('');
  const [avoid, setAvoid] = useState('');
  const [taglines, setTaglines] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    request('/admin/ai/brand-kit').then((k) => {
      if (!k) return;
      setTone(k.tone ?? '');
      setAvoid(Array.isArray(k.avoidWords) ? k.avoidWords.join(', ') : '');
      setTaglines(Array.isArray(k.taglines) ? k.taglines.join('\n') : '');
    }).catch((e) => setError(e.message));
  }, [request, setError]);
  const save = async () => {
    await request('/admin/ai/brand-kit', {
      method: 'PUT',
      body: JSON.stringify({
        tone,
        avoidWords: avoid.split(',').map((x) => x.trim()).filter(Boolean),
        taglines: taglines.split('\n').map((x) => x.trim()).filter(Boolean),
      }),
    });
    setMsg('Brand kit tersimpan — otomatis tersisip ke semua tugas produksi');
    setTimeout(() => setMsg(''), 3000);
  };
  return (
    <div className={`${cardCls} max-w-2xl space-y-3`}>
      <div>
        <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Nada bahasa</label>
        <textarea value={tone} onChange={(e) => setTone(e.target.value)} rows={2} className={inputCls} />
      </div>
      <div>
        <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Kata/frasa yang dihindari (koma)</label>
        <input value={avoid} onChange={(e) => setAvoid(e.target.value)} className={inputCls} />
      </div>
      <div>
        <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Contoh tagline (satu per baris)</label>
        <textarea value={taglines} onChange={(e) => setTaglines(e.target.value)} rows={3} className={inputCls} />
      </div>
      <button onClick={save} className={btnPrimary}><Check size={13} /> Simpan</button>
      {msg && <p className="text-xs text-emerald-500">{msg}</p>}
    </div>
  );
}

// ─── Assets ──────────────────────────────────────────────────────
function AsetTab({ request, setError }: { request: RequestFn; setError: (s: string) => void }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    request('/admin/ai/assets').then(setAssets).catch((e) => setError(e.message));
  }, [request, setError]);
  useEffect(load, [load]);
  const cleanup = async () => {
    if (!confirm('Hapus aset draf tak terpakai yang lebih tua dari 30 hari? Berkasnya ikut terhapus.')) return;
    setBusy(true);
    try {
      const r = await request('/admin/ai/assets/cleanup', { method: 'POST' });
      alert(`${r.deleted} aset dibersihkan`);
      load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const setStatus = async (a: Asset, status: string) => {
    await request(`/admin/ai/assets/${a.id}/status`, { method: 'POST', body: JSON.stringify({ status }) });
    load();
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={cleanup} disabled={busy} className={btnGhostSm}>{busy ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />} Bersihkan draf &gt; 30 hari</button>
        <span className="text-xs text-slate-400">{assets.length} aset tercatat</span>
      </div>
      {assets.length === 0 && <p className="text-sm text-slate-400">Belum ada aset hasil AI.</p>}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        {assets.filter((a) => a.kind === 'image').map((a) => (
          <div key={a.id} className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5">
            <img src={mediaUrl(a.url)} alt="" className="w-full aspect-square object-cover" loading="lazy" />
            <div className="p-2 space-y-1">
              <p className="text-[10px] font-mono text-slate-500 truncate">{a.taskKey}</p>
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-medium ${a.status === 'used' ? 'text-emerald-500' : a.status === 'archived' ? 'text-slate-400' : 'text-amber-500'}`}>{a.status}</span>
                {a.status === 'draft' && <button onClick={() => setStatus(a, 'archived')} className="text-[10px] text-slate-400 hover:text-rose-500">arsipkan</button>}
                {a.status === 'archived' && <button onClick={() => setStatus(a, 'draft')} className="text-[10px] text-slate-400 hover:text-blue-500">pulihkan</button>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Budgets + kill switch ───────────────────────────────────────
function AnggaranTab({ request, setError }: { request: RequestFn; setError: (s: string) => void }) {
  const [data, setData] = useState<{ budgets: { id: string; scope: string; scopeKey: string; monthlyLimitUsd: number }[]; memberAiKilled: boolean; publicAiKilled: boolean } | null>(null);
  const [scope, setScope] = useState('global');
  const [scopeKey, setScopeKey] = useState('');
  const [limit, setLimit] = useState('');
  const load = useCallback(() => {
    request('/admin/ai/budgets').then(setData).catch((e) => setError(e.message));
  }, [request, setError]);
  useEffect(load, [load]);
  if (!data) return <p className="text-sm text-slate-400">Memuat…</p>;

  const add = async () => {
    if (!limit) return;
    await request('/admin/ai/budgets', {
      method: 'POST',
      body: JSON.stringify({ scope, scopeKey: scope === 'global' ? '' : scopeKey, monthlyLimitUsd: Number(limit) }),
    });
    setLimit(''); setScopeKey('');
    load();
  };
  const toggleKill = async () => {
    await request('/admin/ai/kill-switch', { method: 'POST', body: JSON.stringify({ killed: !data.memberAiKilled }) });
    load();
  };
  const togglePublicKill = async () => {
    await request('/admin/ai/public-kill-switch', { method: 'POST', body: JSON.stringify({ killed: !data.publicAiKilled }) });
    load();
  };
  return (
    <div className="space-y-4 max-w-2xl">
      <div className={`${cardCls} flex items-center justify-between gap-3 ${data.memberAiKilled ? 'border-rose-300 dark:border-rose-500/40' : ''}`}>
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2"><Power size={14} /> Saklar darurat AI anggota</p>
          <p className="text-xs text-slate-500 dark:text-white/50">Mematikan semua fitur AI untuk anggota seketika. Fitur admin tetap berjalan.</p>
        </div>
        <button onClick={toggleKill} className={`w-11 h-6 rounded-full relative transition-colors ${data.memberAiKilled ? 'bg-rose-500' : 'bg-slate-300 dark:bg-white/20'}`}>
          <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${data.memberAiKilled ? 'left-6' : 'left-1'}`} />
        </button>
      </div>

      <div className={`${cardCls} flex items-center justify-between gap-3 ${data.publicAiKilled ? 'border-rose-300 dark:border-rose-500/40' : ''}`}>
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2"><Power size={14} /> Jeda Tanya Digsan (chatbox publik)</p>
          <p className="text-xs text-slate-500 dark:text-white/50">Menghentikan chatbox pengunjung situs seketika, tanpa menyentuh AI anggota maupun admin. Ini tombol «jeda agen» untuk Agen Customer Support.</p>
          <p className="text-xs mt-1"><a href="/admin/ai/tanya" className="text-blue-600 dark:text-blue-400 underline">Buka lab Tanya Digsan — korpus, evaluasi K1–K6, tiket & FAQ →</a></p>
        </div>
        <button onClick={togglePublicKill} className={`w-11 h-6 rounded-full relative transition-colors ${data.publicAiKilled ? 'bg-rose-500' : 'bg-slate-300 dark:bg-white/20'}`}>
          <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${data.publicAiKilled ? 'left-6' : 'left-1'}`} />
        </button>
      </div>

      <div className={cardCls}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">Batas anggaran bulanan (USD)</h3>
        <div className="space-y-2 mb-4">
          {data.budgets.length === 0 && <p className="text-xs text-slate-400">Belum ada batas — AI berjalan tanpa batas internal (plafon key OpenRouter tetap berlaku).</p>}
          {data.budgets.map((b) => (
            <div key={b.id} className="flex items-center gap-2 text-sm">
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-white/10">{b.scope}{b.scopeKey ? `/${b.scopeKey}` : ''}</span>
              <span className="flex-1">${b.monthlyLimitUsd}/bulan</span>
              <button
                onClick={() => request(`/admin/ai/budgets/${b.id}`, { method: 'DELETE' }).then(load).catch((e) => setError(e.message))}
                className="text-xs text-slate-400 hover:text-rose-500"
              >hapus</button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={scope} onChange={(e) => setScope(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="global">global</option>
            <option value="audience">per audiens</option>
            <option value="task">per tugas</option>
          </select>
          {scope !== 'global' && (
            <input value={scopeKey} onChange={(e) => setScopeKey(e.target.value)} placeholder={scope === 'audience' ? 'admin | member' : 'taskKey'} className={`${inputCls} w-40`} />
          )}
          <input value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="USD/bulan" type="number" min="0" step="0.01" className={`${inputCls} w-28`} />
          <button onClick={add} className={btnPrimary}><Check size={13} /> Tambah</button>
        </div>
        <p className="text-[11px] text-slate-400 mt-3">
          Ingat: pasang juga angka yang sama sebagai plafon `limit` + `limit_reset: monthly` pada kedua key di dasbor OpenRouter — itu batas kerasnya; anggaran ini batas lunak yang berhenti lebih dulu dengan pesan sopan.
        </p>
      </div>
    </div>
  );
}

// ─── Media sosial: paket satu klik + kalender konten (AI-11) ─────
function SosialTab({ request, setError }: { request: RequestFn; setError: (s: string) => void }) {
  const [brief, setBrief] = useState('');
  // AI-32: builder berpanduan opsional — prompt tersusun menggantikan brief gambar
  const [guided, setGuided] = useState(false);
  const [adBrief, setAdBrief] = useState<AdBrief>(EMPTY_BRIEF);
  const [spotId, setSpotId] = useState('');
  const [compiledPrompt, setCompiledPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [pack, setPack] = useState<{ caption: string; images: { ratio: string; url?: string; error?: string }[] } | null>(null);
  const [bulan, setBulan] = useState(() => {
    const d = new Date(); d.setMonth(d.getMonth() + 1);
    return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  });
  const [calBusy, setCalBusy] = useState(false);
  const [calendar, setCalendar] = useState('');

  const generate = async () => {
    if (!brief.trim()) return;
    setBusy(true); setPack(null);
    try {
      const body: Record<string, string> = { brief };
      if (guided && compiledPrompt) body.imageBrief = compiledPrompt;
      const r = await request('/admin/ai/social-pack', { method: 'POST', body: JSON.stringify(body) });
      setPack(r);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const genCalendar = async () => {
    setCalBusy(true); setCalendar('');
    try {
      const r = await request('/admin/ai/social-calendar', { method: 'POST', body: JSON.stringify({ bulan }) });
      setCalendar(r.text);
    } catch (e) { setError((e as Error).message); } finally { setCalBusy(false); }
  };

  // ── video + voiceover (AI-12) ──
  const [videoPrompt, setVideoPrompt] = useState('');
  const [videoSeconds, setVideoSeconds] = useState(8);
  const [videoMsg, setVideoMsg] = useState('');
  const [voText, setVoText] = useState('');
  const [voUrl, setVoUrl] = useState('');
  const [jobs, setJobs] = useState<{ id: string; taskKey: string; status: string; error: string | null; createdAt: string }[]>([]);
  const [busyVideo, setBusyVideo] = useState(false);
  const [busyVo, setBusyVo] = useState(false);

  const loadJobs = useCallback(async () => {
    try {
      const r = await request('/admin/ai/jobs');
      setJobs(Array.isArray(r) ? r : (r as { data?: never[] }).data ?? []);
    } catch { /* panel only */ }
  }, [request]);
  useEffect(() => { loadJobs(); const t = setInterval(loadJobs, 10000); return () => clearInterval(t); }, [loadJobs]);

  const submitVideo = async () => {
    if (!videoPrompt.trim() || busyVideo) return;
    setBusyVideo(true); setError(''); setVideoMsg('');
    try {
      const r = await request('/admin/ai/video', { method: 'POST', body: JSON.stringify({ prompt: videoPrompt, seconds: videoSeconds }) });
      const id = (r as { jobId?: string }).jobId ?? (r as { data?: { jobId?: string } }).data?.jobId;
      setVideoMsg(id ? `Job terkirim — video selesai dalam beberapa menit; pantau daftar job di bawah.` : 'Job terkirim.');
      loadJobs();
    } catch (e) { setError((e as Error).message); } finally { setBusyVideo(false); }
  };

  const submitVo = async () => {
    if (!voText.trim() || busyVo) return;
    setBusyVo(true); setError(''); setVoUrl('');
    try {
      const r = await request('/admin/ai/voiceover', { method: 'POST', body: JSON.stringify({ text: voText }) });
      const url = (r as { url?: string }).url ?? (r as { data?: { url?: string } }).data?.url;
      if (url) setVoUrl(url);
    } catch (e) { setError((e as Error).message); } finally { setBusyVo(false); }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={cardCls + ' space-y-3'}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Paket media sosial satu klik</h3>
        <p className="text-xs text-slate-500 dark:text-white/50">Satu brief menghasilkan gambar 1:1, 9:16, dan 16:9 plus caption, versi WhatsApp, dan hook story. Bisa memakan waktu 1-2 menit.</p>
        <textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={3} className={inputCls} placeholder="mis. ajak keluarga mengunduh aplikasi Digsan untuk merawat silsilah sebelum kakek-nenek berpulang" />
        <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-white/50">
          <input type="checkbox" checked={guided} onChange={(e) => setGuided(e.target.checked)} />
          Mode berpanduan — susun prompt gambar dengan Prompt Builder (caption tetap dari brief di atas)
        </label>
        {guided && (
          <div className="rounded-lg border border-purple-200 dark:border-purple-500/20 p-3">
            <AdPromptBuilder value={adBrief} onChange={setAdBrief} spotId={spotId} onSpotChange={setSpotId} onCompiled={(c) => setCompiledPrompt(c?.prompt ?? '')} />
          </div>
        )}
        <button onClick={generate} disabled={busy || !brief.trim()} className={btnPrimary}>
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Buat paket
        </button>
        {pack && (
          <div className="space-y-3 pt-2">
            <div className="grid grid-cols-3 gap-2">
              {pack.images.map((img) => (
                <div key={img.ratio} className="space-y-1">
                  <p className="text-[10px] font-mono text-slate-400">{img.ratio}</p>
                  {img.url
                    ? <a href={mediaUrl(img.url)} target="_blank" rel="noreferrer"><img src={mediaUrl(img.url)} alt={img.ratio} className="w-full rounded-lg border border-slate-200 dark:border-white/10 object-cover aspect-square" /></a>
                    : <div className="w-full aspect-square rounded-lg bg-rose-50 dark:bg-rose-500/10 flex items-center justify-center text-[10px] text-rose-500 text-center p-1">{img.error ?? 'gagal'}</div>}
                </div>
              ))}
            </div>
            <pre className="text-xs whitespace-pre-wrap rounded-lg bg-slate-50 dark:bg-black/30 p-3 max-h-64 overflow-auto font-sans">{pack.caption}</pre>
          </div>
        )}
      </div>

      <div className={cardCls + ' space-y-3'}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Usulan kalender konten</h3>
        <div className="flex gap-2">
          <input value={bulan} onChange={(e) => setBulan(e.target.value)} className={inputCls} placeholder="mis. Januari 2027" />
          <button onClick={genCalendar} disabled={calBusy} className={btnPrimary}>
            {calBusy ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Susun
          </button>
        </div>
        {calendar && <pre className="text-xs whitespace-pre-wrap rounded-lg bg-slate-50 dark:bg-black/30 p-3 max-h-96 overflow-auto font-sans">{calendar}</pre>}
      </div>

      <div className={cardCls + ' space-y-3 lg:col-span-2'}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Video pendek (asinkron)</h3>
        <p className="text-xs text-slate-500 dark:text-white/50">Diproses di latar belakang, biasanya beberapa menit. Biaya mengikuti harga per detik model di tab Model; job gagal/kedaluwarsa tidak menggantung.</p>
        <textarea value={videoPrompt} onChange={(e) => setVideoPrompt(e.target.value)} rows={2} className={inputCls} placeholder="mis. suasana silaturahmi keluarga besar di pendopo, sinematik, hangat" />
        <div className="flex items-center gap-3">
          <label className="text-xs text-slate-500 dark:text-white/50">Durasi (2–30 dtk)</label>
          <input type="number" min={2} max={30} value={videoSeconds} onChange={(e) => setVideoSeconds(Number(e.target.value))} className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-sm dark:border-white/10 dark:bg-black/20 dark:text-white" />
          <button onClick={submitVideo} disabled={busyVideo || !videoPrompt.trim()} className={btnPrimary}>
            {busyVideo ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Buat video
          </button>
        </div>
        {videoMsg && <p className="text-xs text-emerald-600">{videoMsg}</p>}
      </div>

      <div className={cardCls + ' space-y-3 lg:col-span-2'}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Sulih suara (TTS Bahasa Indonesia)</h3>
        <textarea value={voText} onChange={(e) => setVoText(e.target.value)} rows={2} className={inputCls} placeholder="Teks yang akan diucapkan" />
        <button onClick={submitVo} disabled={busyVo || !voText.trim()} className={btnPrimary}>
          {busyVo ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Buat suara
        </button>
        {voUrl && (
          <div className="space-y-1">
            <audio controls src={mediaUrl(voUrl)} className="w-full" />
            <a href={mediaUrl(voUrl)} download className="text-xs text-emerald-600 underline">Unduh</a>
          </div>
        )}
      </div>

      <div className={cardCls + ' space-y-2 lg:col-span-2'}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Job latar belakang</h3>
        {jobs.length === 0 ? <p className="text-xs text-slate-500 dark:text-white/50">Belum ada job.</p> : (
          <table className="w-full text-xs">
            <thead><tr className="text-left text-slate-500 dark:text-white/40"><th className="pr-3">Tugas</th><th className="pr-3">Status</th><th className="pr-3">Waktu</th><th>Error</th></tr></thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id} className="border-t border-slate-100 dark:border-white/5">
                  <td className="py-1 pr-3 font-mono">{j.taskKey}</td>
                  <td className="py-1 pr-3">{j.status}</td>
                  <td className="py-1 pr-3">{new Date(j.createdAt).toLocaleString('id-ID')}</td>
                  <td className="py-1 text-rose-500">{j.error ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
