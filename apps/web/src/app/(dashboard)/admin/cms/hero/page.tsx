'use client';

import { useRef, useState } from 'react';
import { useApi, useAuthApi } from '@/lib/hooks';
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil, X } from 'lucide-react';
import { inputCls, labelCls, btnPrimary, btnGhost, btnDanger, cardCls, modalCls } from '../lib';
import { MediaPicker } from '@/app/components/MediaPicker';
import { mediaUrl } from '@/lib/media';
import AiAssist from '@/app/components/AiAssist';
import { ImagePlus } from 'lucide-react';

interface Slide {
  id: string; imageUrl: string; title: string | null; subtitle: string | null;
  ctaLabel: string | null; ctaUrl: string | null; sortOrder: number; isActive: boolean;
  focusX: number; focusY: number;
}

const empty: Omit<Slide, 'id'> = { imageUrl: '', title: '', subtitle: '', ctaLabel: '', ctaUrl: '', sortOrder: 0, isActive: true, focusX: 50, focusY: 50 };


/**
 * UI-02 — Dot penanda center view yang dapat di-drag pada gambar hero.
 * Posisi tersimpan sebagai persen (0-100) dan dipakai sebagai object-position
 * saat gambar ter-crop di rasio layar mana pun — objek utama tidak pernah terpotong.
 */
function FocusPicker({
  src, x, y, onChange,
}: { src: string; x: number; y: number; onChange: (x: number, y: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const apply = (clientX: number, clientY: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const px = Math.round(Math.min(100, Math.max(0, ((clientX - box.left) / box.width) * 100)));
    const py = Math.round(Math.min(100, Math.max(0, ((clientY - box.top) / box.height) * 100)));
    onChange(px, py);
  };

  return (
    <div
      ref={ref}
      className="relative w-full h-40 rounded-lg overflow-hidden mb-2 cursor-crosshair select-none touch-none"
      onPointerDown={(e) => {
        dragging.current = true;
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        apply(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => { if (dragging.current) apply(e.clientX, e.clientY); }}
      onPointerUp={() => { dragging.current = false; }}
      onPointerCancel={() => { dragging.current = false; }}
    >
      <img src={src} alt="" className="w-full h-full object-cover pointer-events-none"
        style={{ objectPosition: `${x}% ${y}%` }} draggable={false} />
      {/* dot center view */}
      <div
        className="absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full bg-blue-500 border-2 border-white shadow-lg ring-2 ring-blue-500/40"
        style={{ left: `${x}%`, top: `${y}%` }}
      />
      <div className="absolute bottom-1 right-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white pointer-events-none">
        titik fokus {x}%,{y}%
      </div>
    </div>
  );
}

export default function AdminCmsHeroPage() {
  const { data, loading, refetch } = useApi<Slide[]>('/admin/cms/hero-slides');
  const { request } = useAuthApi();
  const [editing, setEditing] = useState<Partial<Slide> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);

  const save = async () => {
    if (!editing) return;
    setBusy(true); setError('');
    try {
      const body = { ...editing, sortOrder: Number(editing.sortOrder) || 0 };
      if (editing.id) await request(`/admin/cms/hero-slides/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await request('/admin/cms/hero-slides', { method: 'POST', body: JSON.stringify(body) });
      setEditing(null);
      refetch();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  const toggle = async (s: Slide) => {
    await request(`/admin/cms/hero-slides/${s.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !s.isActive }) });
    refetch();
  };

  const move = async (s: Slide, dir: -1 | 1) => {
    await request(`/admin/cms/hero-slides/${s.id}`, { method: 'PATCH', body: JSON.stringify({ sortOrder: s.sortOrder + dir }) });
    refetch();
  };

  const remove = async (s: Slide) => {
    if (!confirm(`Hapus slide "${s.title || s.imageUrl}"?`)) return;
    await request(`/admin/cms/hero-slides/${s.id}`, { method: 'DELETE' });
    refetch();
  };

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Hero Slides</h1>
          <p className="text-sm text-slate-500 dark:text-white/50">Banner carousel homepage. Tanpa slide aktif, hero teks bawaan yang tampil.</p>
        </div>
        <button onClick={() => setEditing({ ...empty })} className={btnPrimary + ' flex items-center gap-2'}><Plus size={16} /> Tambah</button>
      </div>

      {loading && <p className="text-sm text-slate-400">Memuat…</p>}
      <div className="space-y-3">
        {(data ?? []).map((s) => (
          <div key={s.id} className={cardCls + ' flex items-center gap-4'}>
            <img src={mediaUrl(s.imageUrl)} alt="" className="w-24 h-14 object-cover rounded-lg bg-slate-100 dark:bg-white/10" />
            <div className="flex-1 min-w-0">
              <p className="font-medium text-slate-900 dark:text-white truncate">{s.title || '(tanpa judul)'}</p>
              <p className="text-xs text-slate-500 dark:text-white/50 truncate">{s.subtitle}</p>
              <p className="text-xs text-slate-400 dark:text-white/40">urutan {s.sortOrder} · {s.isActive ? 'aktif' : 'nonaktif'}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button onClick={() => move(s, -1)} className={btnGhost} title="Naik"><ArrowUp size={14} /></button>
              <button onClick={() => move(s, 1)} className={btnGhost} title="Turun"><ArrowDown size={14} /></button>
              <button onClick={() => toggle(s)} className={btnGhost}>{s.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
              <button onClick={() => setEditing(s)} className={btnGhost}><Pencil size={14} /></button>
              <button onClick={() => remove(s)} className={btnDanger}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        {data && data.length === 0 && <p className="text-sm text-slate-400 dark:text-white/40">Belum ada slide.</p>}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setEditing(null)}>
          <div className={modalCls + ' w-full max-w-lg space-y-3 max-h-[90vh] overflow-y-auto'} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900 dark:text-white">{editing.id ? 'Ubah Slide' : 'Slide Baru'}</h2>
              <button onClick={() => setEditing(null)}><X size={18} className="text-slate-400" /></button>
            </div>
            <div>
              <label className={labelCls}>Gambar *</label>
              {editing.imageUrl && (
                <>
                  <FocusPicker
                    src={mediaUrl(editing.imageUrl)}
                    x={editing.focusX ?? 50}
                    y={editing.focusY ?? 50}
                    onChange={(fx, fy) => setEditing({ ...editing, focusX: fx, focusY: fy })}
                  />
                  <p className="text-xs text-slate-500 dark:text-white/40 mb-2">
                    Geser titik biru ke objek utama gambar — posisi inilah yang selalu terlihat di semua ukuran layar.
                  </p>
                </>
              )}
<button type="button" onClick={() => setPicking(true)} className={btnGhost + ' flex items-center gap-2'}>
                <ImagePlus size={14} /> {editing.imageUrl ? 'Ganti gambar' : 'Pilih / unggah gambar'}
              </button>
              <MediaPicker open={picking} onClose={() => setPicking(false)} onSelect={(url) => setEditing({ ...editing, imageUrl: url })} />
            </div>
            <AiAssist actions={[{
              label: 'Usulkan teks slide', taskKey: 'cms.hero.slide', kind: 'text',
              vars: () => ({ topik: editing.title || 'platform silsilah keluarga Indonesia' }),
              apply: (t) => {
                const lines = t.split(String.fromCharCode(10)).map((x) => x.trim()).filter(Boolean);
                setEditing((prev) => prev ? { ...prev, title: lines[0] ?? prev.title, subtitle: lines.slice(1).join(' ') || prev.subtitle } : prev);
              },
            }]} />
            <div><label className={labelCls}>Judul</label><input className={inputCls} value={editing.title ?? ''} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></div>
            <div><label className={labelCls}>Subjudul</label><input className={inputCls} value={editing.subtitle ?? ''} onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls}>Label tombol (opsional)</label><input className={inputCls} value={editing.ctaLabel ?? ''} onChange={(e) => setEditing({ ...editing, ctaLabel: e.target.value })} placeholder="Pelajari" /></div>
              <div><label className={labelCls}>URL tombol</label><input className={inputCls} value={editing.ctaUrl ?? ''} onChange={(e) => setEditing({ ...editing, ctaUrl: e.target.value })} placeholder="/daftar" /></div>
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
              <button onClick={save} disabled={busy || !editing.imageUrl} className={btnPrimary}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
