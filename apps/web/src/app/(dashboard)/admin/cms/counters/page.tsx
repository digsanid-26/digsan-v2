'use client';

import { useState } from 'react';
import { useApi, useAuthApi } from '@/lib/hooks';
import { Plus, Trash2, Pencil, X } from 'lucide-react';
import { inputCls, labelCls, btnPrimary, btnGhost, btnDanger, cardCls } from '../lib';

interface Counter {
  id: string; label: string; mode: string; staticValue: string | null;
  dynamicSource: string | null; suffix: string | null; sortOrder: number; isActive: boolean;
}

const SOURCES: [string, string][] = [
  ['REGISTERED_USERS', 'Akun terdaftar'],
  ['PERSONS', 'Orang di silsilah'],
  ['FAMILY_UNITS', 'Halaman keluarga'],
  ['UNIONS', 'Ikatan pasangan'],
  ['TREES', 'Pohon keluarga'],
  ['WORKERS', 'Pekerja terdaftar'],
];

const empty: Omit<Counter, 'id'> = { label: '', mode: 'STATIC', staticValue: '', dynamicSource: 'REGISTERED_USERS', suffix: '+', sortOrder: 0, isActive: true };

export default function AdminCmsCountersPage() {
  const { data, loading, refetch } = useApi<Counter[]>('/admin/cms/counters');
  const { data: home, refetch: refetchHome } = useApi<any>('/public/cms/home');
  const { request } = useAuthApi();
  const [editing, setEditing] = useState<Partial<Counter> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!editing) return;
    setBusy(true); setError('');
    try {
      const body = { ...editing, sortOrder: Number(editing.sortOrder) || 0 };
      if (editing.mode === 'STATIC') body.dynamicSource = null;
      if (editing.mode === 'DYNAMIC') body.staticValue = null;
      if (editing.id) await request(`/admin/cms/counters/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await request('/admin/cms/counters', { method: 'POST', body: JSON.stringify(body) });
      setEditing(null);
      refetch(); refetchHome();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  const previewOf = (c: Counter) => (home?.counters ?? []).find((r: any) => r.label === c.label)?.display;

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Grow Counter</h1>
          <p className="text-sm text-slate-500 dark:text-white/50">Statistik angka di homepage — statis (ketik sendiri) atau dinamis (dihitung live dari database).</p>
        </div>
        <button onClick={() => setEditing({ ...empty })} className={btnPrimary + ' flex items-center gap-2'}><Plus size={16} /> Tambah</button>
      </div>

      {loading && <p className="text-sm text-slate-400">Memuat…</p>}
      <div className="space-y-3">
        {(data ?? []).map((c) => (
          <div key={c.id} className={cardCls + ' flex items-center gap-4'}>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p className="font-medium text-slate-900 dark:text-white">{c.label}</p>
                <span className={`text-[10px] px-1.5 py-0.5 rounded ${c.mode === 'DYNAMIC' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-white/60'}`}>
                  {c.mode === 'DYNAMIC' ? 'dinamis' : 'statis'}
                </span>
                {!c.isActive && <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 dark:bg-white/10">nonaktif</span>}
              </div>
              <p className="text-xs text-slate-500 dark:text-white/50 mt-0.5">
                {c.mode === 'DYNAMIC' ? `sumber: ${SOURCES.find(([k]) => k === c.dynamicSource)?.[1] ?? c.dynamicSource}` : `nilai: ${c.staticValue}`} · suffix “{c.suffix}” · urutan {c.sortOrder}
              </p>
            </div>
            <div className="text-right mr-2">
              <p className="text-lg font-bold text-blue-600 dark:text-blue-400">{previewOf(c) ?? '—'}</p>
              <p className="text-[10px] text-slate-400 dark:text-white/40">tampil di homepage</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button onClick={async () => { await request(`/admin/cms/counters/${c.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !c.isActive }) }); refetch(); refetchHome(); }} className={btnGhost}>{c.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
              <button onClick={() => setEditing(c)} className={btnGhost}><Pencil size={14} /></button>
              <button onClick={async () => { if (confirm(`Hapus counter "${c.label}"?`)) { await request(`/admin/cms/counters/${c.id}`, { method: 'DELETE' }); refetch(); refetchHome(); } }} className={btnDanger}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        {data && data.length === 0 && <p className="text-sm text-slate-400 dark:text-white/40">Belum ada counter.</p>}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setEditing(null)}>
          <div className={cardCls + ' w-full max-w-md space-y-3'} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900 dark:text-white">{editing.id ? 'Ubah Counter' : 'Counter Baru'}</h2>
              <button onClick={() => setEditing(null)}><X size={18} className="text-slate-400" /></button>
            </div>
            <div><label className={labelCls}>Label *</label><input className={inputCls} value={editing.label ?? ''} onChange={(e) => setEditing({ ...editing, label: e.target.value })} placeholder="Keluarga Terdaftar" /></div>
            <div>
              <label className={labelCls}>Mode</label>
              <div className="flex gap-2">
                {(['STATIC', 'DYNAMIC'] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setEditing({ ...editing, mode: m })}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm transition-colors ${editing.mode === m ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400' : 'border-slate-200 dark:border-white/15 text-slate-600 dark:text-white/60'}`}>
                    {m === 'STATIC' ? 'Statis — ketik sendiri' : 'Dinamis — dari database'}
                  </button>
                ))}
              </div>
            </div>
            {editing.mode === 'STATIC' ? (
              <div><label className={labelCls}>Nilai</label><input className={inputCls} value={editing.staticValue ?? ''} onChange={(e) => setEditing({ ...editing, staticValue: e.target.value })} placeholder="10K / 99.9" /></div>
            ) : (
              <div>
                <label className={labelCls}>Sumber data</label>
                <select className={inputCls} value={editing.dynamicSource ?? 'REGISTERED_USERS'} onChange={(e) => setEditing({ ...editing, dynamicSource: e.target.value })}>
                  {SOURCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls}>Suffix</label><input className={inputCls} value={editing.suffix ?? ''} onChange={(e) => setEditing({ ...editing, suffix: e.target.value })} placeholder="+ atau %" /></div>
              <div><label className={labelCls}>Urutan</label><input type="number" className={inputCls} value={editing.sortOrder ?? 0} onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) })} /></div>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-white/70">
              <input type="checkbox" checked={editing.isActive ?? true} onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })} /> Aktif
            </label>
            {error && <p className="text-sm text-red-500">{error}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setEditing(null)} className={btnGhost}>Batal</button>
              <button onClick={save} disabled={busy || !editing.label?.trim()} className={btnPrimary}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
