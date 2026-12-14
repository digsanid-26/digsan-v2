'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { mediaUrl, type MediaAsset } from '@/lib/media';
import { uploadMediaImage } from '@/lib/media-upload';
import { Search, Upload, Trash2, Copy, Check, Loader2, ExternalLink } from 'lucide-react';
import { btnGhost, btnDanger } from '../cms/lib';

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default function AdminMediaPage() {
  const { request } = useAuthApi();
  const [items, setItems] = useState<MediaAsset[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async (p: number, query: string, append: boolean) => {
    setLoading(true); setError('');
    try {
      const res = await request(`/admin/media?page=${p}&q=${encodeURIComponent(query)}`);
      const data = ((res as { data?: unknown }).data ?? res) as { items: MediaAsset[]; pages: number; total: number };
      setItems((prev) => (append ? [...prev, ...data.items] : data.items));
      setPages(data.pages);
      setTotal(data.total);
      setPage(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat media');
    } finally { setLoading(false); }
  }, [request]);

  useEffect(() => { load(1, '', false); }, [load]);
  useEffect(() => {
    const t = setTimeout(() => load(1, q, false), 350);
    return () => clearTimeout(t);
  }, [q, load]);

  const upload = async (files: FileList | File[]) => {
    setUploading(true); setError('');
    try {
      for (const f of Array.from(files)) await uploadMediaImage(f);
      load(1, q, false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengunggah');
    } finally { setUploading(false); }
  };

  const remove = async (m: MediaAsset) => {
    if (!confirm(`Hapus "${m.originalName}"? Berkas di server ikut terhapus. Slide/artikel/banner yang masih memakainya akan rusak.`)) return;
    await request(`/admin/media/${m.id}`, { method: 'DELETE' });
    setItems((prev) => prev.filter((x) => x.id !== m.id));
    setTotal((t) => t - 1);
  };

  const copy = async (m: MediaAsset) => {
    await navigator.clipboard.writeText(mediaUrl(m.url));
    setCopied(m.id);
    setTimeout(() => setCopied(''), 1500);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Media Manager</h1>
          <p className="text-sm text-slate-500 dark:text-white/50">Pustaka gambar bersama — dipakai CMS, iklan, dan fitur lain. {total} berkas.</p>
        </div>
        <button
          onClick={() => fileRef.current?.click()} disabled={uploading}
          className="flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Unggah
        </button>
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = ''; }} />
      </div>

      <div
        className={`rounded-2xl border-2 border-dashed p-6 text-center text-sm transition-colors ${dragging ? 'border-blue-400 bg-blue-50 dark:bg-blue-500/10 text-blue-600' : 'border-slate-200 dark:border-white/10 text-slate-400 dark:text-white/40'}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files); }}
      >
        Seret gambar ke sini untuk mengunggah (maks 5 MB per berkas)
      </div>

      <div className="relative max-w-sm">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama berkas…"
          className="w-full rounded-lg bg-white dark:bg-white/5 border border-slate-300 dark:border-white/15 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-400"
        />
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}
      {loading && items.length === 0 && <p className="text-sm text-slate-400">Memuat…</p>}
      {!loading && items.length === 0 && !error && <p className="text-sm text-slate-400 dark:text-white/40">Belum ada media.</p>}

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {items.map((m) => (
          <div key={m.id} className="group rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.04]">
            <div className="aspect-[4/3] bg-slate-100 dark:bg-white/5 relative">
              <img src={mediaUrl(m.url)} alt={m.originalName} className="w-full h-full object-cover" loading="lazy" />
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                <a href={mediaUrl(m.url)} target="_blank" rel="noreferrer" className={btnGhost} title="Buka ukuran penuh"><ExternalLink size={14} /></a>
                <button onClick={() => copy(m)} className={btnGhost} title="Salin URL">
                  {copied === m.id ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                </button>
                <button onClick={() => remove(m)} className={btnDanger} title="Hapus"><Trash2 size={14} /></button>
              </div>
            </div>
            <div className="px-2 py-1.5">
              <p className="text-[11px] text-slate-700 dark:text-white/70 truncate" title={m.originalName}>{m.originalName}</p>
              <p className="text-[10px] text-slate-400 dark:text-white/40">{fmtSize(m.size)} · {new Date(m.createdAt).toLocaleDateString('id-ID')}{m.uploadedBy?.name ? ` · ${m.uploadedBy.name}` : ''}</p>
            </div>
          </div>
        ))}
      </div>

      {page < pages && (
        <div className="text-center">
          <button onClick={() => load(page + 1, q, true)} disabled={loading} className="text-sm text-blue-500 hover:underline disabled:opacity-50">
            {loading ? 'Memuat…' : 'Muat lebih banyak'}
          </button>
        </div>
      )}
    </div>
  );
}
