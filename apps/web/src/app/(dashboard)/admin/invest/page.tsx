'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useApi, useAuthApi } from '@/lib/hooks';
import { Plus, Trash2, X } from 'lucide-react';
import { inputCls, labelCls, btnPrimary, btnGhost, btnDanger, cardCls } from '../cms/lib';

interface PageRow { id: string; slug: string; title: string; status: string; createdAt: string; _count: { access: number; sections: number } }

const STATUS: Record<string, [string, string]> = {
  DRAFT: ['draft', 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-white/60'],
  PUBLISHED: ['terbit', 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'],
  ARCHIVED: ['arsip', 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400'],
};

export default function AdminInvestPage() {
  const { data, loading, refetch } = useApi<PageRow[]>('/admin/invest/pages');
  const { request } = useAuthApi();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ slug: '', title: '', copyFrom: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    setBusy(true); setError('');
    try {
      await request('/admin/invest/pages', { method: 'POST', body: JSON.stringify({ slug: form.slug, title: form.title, copyFrom: form.copyFrom || undefined }) });
      setCreating(false); setForm({ slug: '', title: '', copyFrom: '' });
      refetch();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Halaman Penyertaan</h1>
          <p className="text-sm text-slate-500 dark:text-white/50">Penawaran penyertaan bagi-hasil privat per penyerta — hanya akun tercantum yang bisa membuka.</p>
        </div>
        <button onClick={() => setCreating(true)} className={btnPrimary + ' flex items-center gap-2'}><Plus size={16} /> Halaman Baru</button>
      </div>

      {loading && <p className="text-sm text-slate-400">Memuat…</p>}
      <div className="space-y-3">
        {(data ?? []).map((p) => (
          <div key={p.id} className={cardCls + ' flex items-center gap-4'}>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-medium text-slate-900 dark:text-white truncate">{p.title}</p>
                <span className={`text-[10px] px-1.5 py-0.5 rounded ${STATUS[p.status]?.[1]}`}>{STATUS[p.status]?.[0] ?? p.status}</span>
              </div>
              <p className="text-xs text-slate-400 dark:text-white/40 mt-0.5">
                /invest/{p.slug} · {p._count.sections} section · {p._count.access} penyerta
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Link href={`/admin/invest/${p.id}`} className={btnGhost}>Kelola</Link>
              <button onClick={async () => { if (confirm(`Hapus halaman "${p.title}" beserta aksesnya?`)) { await request(`/admin/invest/pages/${p.id}`, { method: 'DELETE' }); refetch(); } }} className={btnDanger}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        {data && data.length === 0 && <p className="text-sm text-slate-400 dark:text-white/40">Belum ada halaman penyertaan.</p>}
      </div>

      {creating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setCreating(false)}>
          <div className={cardCls + ' w-full max-w-md space-y-3'} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900 dark:text-white">Halaman Baru</h2>
              <button onClick={() => setCreating(false)}><X size={18} className="text-slate-400" /></button>
            </div>
            <div><label className={labelCls}>Judul *</label><input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Penyertaan Unit Usaha X" /></div>
            <div><label className={labelCls}>Slug * (huruf kecil, angka, strip)</label><input className={inputCls} value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} placeholder="penyertaan-unit-x" /></div>
            <div>
              <label className={labelCls}>Gandakan dari (opsional)</label>
              <select className={inputCls} value={form.copyFrom} onChange={(e) => setForm({ ...form, copyFrom: e.target.value })}>
                <option value="">— mulai kosong —</option>
                {(data ?? []).map((p) => <option key={p.id} value={p.slug}>{p.title} (/{p.slug})</option>)}
              </select>
              <p className="text-xs text-slate-400 dark:text-white/40 mt-1">Menyalin semua section dan variabel — cara cepat membuat penawaran per penyerta.</p>
            </div>
            {error && <p className="text-sm text-red-500">{error}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setCreating(false)} className={btnGhost}>Batal</button>
              <button onClick={create} disabled={busy || !form.title.trim() || !form.slug.trim()} className={btnPrimary}>{busy ? 'Membuat…' : 'Buat'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
