'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Search, Upload, X, Loader2 } from 'lucide-react';
import { useAuthApi } from '@/lib/hooks';
import { mediaUrl, type MediaAsset } from '@/lib/media';
import { uploadMediaImage } from '@/lib/media-upload';

interface Props {
  open: boolean;
  onClose: () => void;
  onSelect: (url: string) => void;
  title?: string;
}

/** Modal library picker: browse/search existing media or upload a new file.
    Returns the stored RELATIVE url — render it with mediaUrl(). */
export function MediaPicker({ open, onClose, onSelect, title = 'Pilih Media' }: Props) {
  const { request } = useAuthApi();
  const [items, setItems] = useState<MediaAsset[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async (p: number, query: string, append: boolean) => {
    setLoading(true); setError('');
    try {
      const res = await request(`/admin/media?page=${p}&q=${encodeURIComponent(query)}`);
      const data = ((res as { data?: unknown }).data ?? res) as { items: MediaAsset[]; pages: number };
      setItems((prev) => (append ? [...prev, ...data.items] : data.items));
      setPages(data.pages);
      setPage(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat media');
    } finally { setLoading(false); }
  }, [request]);

  useEffect(() => {
    if (open) { setItems([]); setQ(''); load(1, '', false); }
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => load(1, q, false), 350);
    return () => clearTimeout(t);
  }, [q, open, load]);

  if (!open) return null;

  const upload = async (file: File) => {
    setUploading(true); setError('');
    try {
      const url = await uploadMediaImage(file);
      onSelect(url);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengunggah');
    } finally { setUploading(false); }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#14141f] border border-slate-200 dark:border-white/10 p-5 max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-slate-900 dark:text-white">{title}</h2>
          <button onClick={onClose}><X size={18} className="text-slate-400" /></button>
        </div>

        <div className="flex items-center gap-2 mb-3">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama berkas…"
              className="w-full rounded-lg bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-400"
            />
          </div>
          <button
            onClick={() => fileRef.current?.click()} disabled={uploading}
            className="flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Unggah baru
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
        </div>

        {error && <p className="text-sm text-red-500 mb-2">{error}</p>}

        <div className="overflow-y-auto flex-1">
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
            {items.map((m) => (
              <button
                key={m.id}
                onClick={() => { onSelect(m.url); onClose(); }}
                className="group rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 hover:border-blue-400 dark:hover:border-blue-400 transition-colors text-left"
                title={m.originalName}
              >
                <div className="aspect-square bg-slate-100 dark:bg-white/5">
                  <img src={mediaUrl(m.url)} alt={m.originalName} className="w-full h-full object-cover" loading="lazy" />
                </div>
                <p className="text-[10px] text-slate-500 dark:text-white/50 truncate px-1.5 py-1">{m.originalName}</p>
              </button>
            ))}
          </div>
          {loading && <p className="text-sm text-slate-400 text-center py-6">Memuat…</p>}
          {!loading && items.length === 0 && (
            <p className="text-sm text-slate-400 dark:text-white/40 text-center py-10">Belum ada media. Unggah gambar pertama Anda.</p>
          )}
          {page < pages && !loading && (
            <div className="text-center py-3">
              <button onClick={() => load(page + 1, q, true)} className="text-sm text-blue-500 hover:underline">Muat lebih banyak</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
