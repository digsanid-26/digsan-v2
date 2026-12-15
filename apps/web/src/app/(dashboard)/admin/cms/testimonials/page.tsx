'use client';

import { useState } from 'react';
import { useApi, useAuthApi } from '@/lib/hooks';
import { Plus, Trash2, Pencil, X, Star } from 'lucide-react';
import { inputCls, labelCls, btnPrimary, btnGhost, btnDanger, cardCls } from '../lib';
import { MediaPicker } from '@/app/components/MediaPicker';
import { mediaUrl } from '@/lib/media';
import AiAssist from '@/app/components/AiAssist';
import { ImagePlus } from 'lucide-react';

interface Testimonial {
  id: string; name: string; role: string | null; text: string;
  rating: number; photoUrl: string | null; sortOrder: number; isActive: boolean;
}

const empty: Omit<Testimonial, 'id'> = { name: '', role: '', text: '', rating: 5, photoUrl: '', sortOrder: 0, isActive: true };

export default function AdminCmsTestimonialsPage() {
  const { data, loading, refetch } = useApi<Testimonial[]>('/admin/cms/testimonials');
  const { request } = useAuthApi();
  const [editing, setEditing] = useState<Partial<Testimonial> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);

  const save = async () => {
    if (!editing) return;
    setBusy(true); setError('');
    try {
      const body = { ...editing, sortOrder: Number(editing.sortOrder) || 0, rating: Number(editing.rating) || 5 };
      if (editing.id) await request(`/admin/cms/testimonials/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await request('/admin/cms/testimonials', { method: 'POST', body: JSON.stringify(body) });
      setEditing(null);
      refetch();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Testimoni</h1>
          <p className="text-sm text-slate-500 dark:text-white/50">Kutipan pengguna di homepage.</p>
        </div>
        <button onClick={() => setEditing({ ...empty })} className={btnPrimary + ' flex items-center gap-2'}><Plus size={16} /> Tambah</button>
      </div>

      {loading && <p className="text-sm text-slate-400">Memuat…</p>}
      <div className="space-y-3">
        {(data ?? []).map((t) => (
          <div key={t.id} className={cardCls + ' flex items-center gap-4'}>
            {t.photoUrl
              ? <img src={mediaUrl(t.photoUrl)} alt="" className="w-11 h-11 rounded-full object-cover bg-slate-100 dark:bg-white/10" />
              : <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-white/10 flex items-center justify-center text-sm font-bold text-slate-500 dark:text-white/50">{t.name[0]}</div>}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p className="font-medium text-slate-900 dark:text-white">{t.name}</p>
                <span className="flex text-amber-400">{Array.from({ length: t.rating }).map((_, i) => <Star key={i} size={11} fill="currentColor" />)}</span>
                {!t.isActive && <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 dark:bg-white/10">nonaktif</span>}
              </div>
              <p className="text-xs text-slate-500 dark:text-white/50">{t.role}</p>
              <p className="text-xs text-slate-600 dark:text-white/60 truncate mt-0.5">“{t.text}”</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button onClick={async () => { await request(`/admin/cms/testimonials/${t.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !t.isActive }) }); refetch(); }} className={btnGhost}>{t.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
              <button onClick={() => setEditing(t)} className={btnGhost}><Pencil size={14} /></button>
              <button onClick={async () => { if (confirm(`Hapus testimoni "${t.name}"?`)) { await request(`/admin/cms/testimonials/${t.id}`, { method: 'DELETE' }); refetch(); } }} className={btnDanger}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        {data && data.length === 0 && <p className="text-sm text-slate-400 dark:text-white/40">Belum ada testimoni.</p>}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setEditing(null)}>
          <div className={cardCls + ' w-full max-w-md space-y-3 max-h-[90vh] overflow-y-auto'} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900 dark:text-white">{editing.id ? 'Ubah Testimoni' : 'Testimoni Baru'}</h2>
              <button onClick={() => setEditing(null)}><X size={18} className="text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls}>Nama *</label><input className={inputCls} value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
              <div><label className={labelCls}>Peran</label><input className={inputCls} value={editing.role ?? ''} onChange={(e) => setEditing({ ...editing, role: e.target.value })} placeholder="Ibu Rumah Tangga, Jakarta" /></div>
            </div>
            <div>
              <label className={labelCls}>Isi testimoni *</label>
              <AiAssist className="mb-1" actions={[{
                label: 'Rapikan bahasa', taskKey: 'cms.testimonial.polish', kind: 'text',
                vars: () => ({ teks: editing.text ?? '' }),
                apply: (t) => setEditing((prev) => prev ? { ...prev, text: t } : prev),
              }]} />
              <textarea rows={3} className={inputCls} value={editing.text ?? ''} onChange={(e) => setEditing({ ...editing, text: e.target.value })} />
              <p className="text-[10px] text-slate-400 mt-0.5">AI hanya merapikan ejaan — makna kesaksian tidak pernah diubah.</p>
            </div>
            <div>
              <label className={labelCls}>Rating</label>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((r) => (
                  <button key={r} type="button" onClick={() => setEditing({ ...editing, rating: r })} className={r <= (editing.rating ?? 5) ? 'text-amber-400' : 'text-slate-300 dark:text-white/20'}>
                    <Star size={22} fill="currentColor" />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={labelCls}>Foto (opsional)</label>
              {editing.photoUrl && <img src={mediaUrl(editing.photoUrl)} alt="" className="w-14 h-14 rounded-full object-cover mb-2" />}
<button type="button" onClick={() => setPicking(true)} className={btnGhost + ' flex items-center gap-2'}>
                <ImagePlus size={14} /> {editing.photoUrl ? 'Ganti gambar' : 'Pilih / unggah gambar'}
              </button>
              <MediaPicker open={picking} onClose={() => setPicking(false)} onSelect={(url) => setEditing({ ...editing, photoUrl: url })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls}>Urutan</label><input type="number" className={inputCls} value={editing.sortOrder ?? 0} onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) })} /></div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-white/70">
                  <input type="checkbox" checked={editing.isActive ?? true} onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })} /> Aktif
                </label>
              </div>
            </div>
            {error && <p className="text-sm text-red-500">{error}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setEditing(null)} className={btnGhost}>Batal</button>
              <button onClick={save} disabled={busy || !editing.name?.trim() || !editing.text?.trim()} className={btnPrimary}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
