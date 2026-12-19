'use client';

import { useState } from 'react';
import { useApi, useAuthApi } from '@/lib/hooks';
import { Plus, Trash2, Pencil, X } from 'lucide-react';
import { inputCls, labelCls, btnPrimary, btnGhost, btnDanger, cardCls } from '../lib';
import { MediaPicker } from '@/app/components/MediaPicker';
import { mediaUrl } from '@/lib/media';
import AiAssist from '@/app/components/AiAssist';
import AdPromptBuilder, { EMPTY_BRIEF, type AdBrief } from '@/app/components/AdPromptBuilder';
import { ImagePlus } from 'lucide-react';

interface Article {
  id: string; type: string; title: string; slug: string; excerpt: string | null; body: string;
  coverUrl: string | null; status: string; publishedAt: string | null;
  eventStartAt: string | null; eventEndAt: string | null; eventLocation: string | null; eventUrl: string | null;
  author?: { name: string };
}

const TYPES: [string, string][] = [['NEWS', 'Berita'], ['INFO', 'Informasi'], ['ANNOUNCEMENT', 'Pengumuman'], ['EVENT', 'Kegiatan']];
const STATUS_LABEL: Record<string, string> = { DRAFT: 'draft', PUBLISHED: 'terbit', ARCHIVED: 'arsip' };
const STATUS_CLS: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-white/60',
  PUBLISHED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400',
  ARCHIVED: 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400',
};

const empty: Partial<Article> = { type: 'NEWS', title: '', slug: '', excerpt: '', body: '', coverUrl: '', eventStartAt: '', eventEndAt: '', eventLocation: '', eventUrl: '' } as any;

const toLocal = (iso: string | null | undefined) => (iso ? new Date(iso).toISOString().slice(0, 16) : '');

export default function AdminCmsArticlesPage() {
  const [filter, setFilter] = useState({ type: '', status: '' });
  const qs = [filter.type && `type=${filter.type}`, filter.status && `status=${filter.status}`].filter(Boolean).join('&');
  const { data, loading, refetch } = useApi<Article[]>(`/admin/cms/articles${qs ? `?${qs}` : ''}`);
  const { request } = useAuthApi();
  const [editing, setEditing] = useState<Partial<Article> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  // AI-32: Prompt Builder opsional untuk gambar sampul — prompt tersusun
  // server dikirim sebagai instruction ke tugas cms.article.cover.
  const [coverGuided, setCoverGuided] = useState(false);
  const [coverBrief, setCoverBrief] = useState<AdBrief>(EMPTY_BRIEF);
  const [coverSpotId, setCoverSpotId] = useState('');
  const [coverCompiledPrompt, setCoverCompiledPrompt] = useState('');

  const save = async () => {
    if (!editing) return;
    setBusy(true); setError('');
    try {
      const body: any = { ...editing };
      for (const k of ['eventStartAt', 'eventEndAt']) body[k] = body[k] ? new Date(body[k]).toISOString() : null;
      if (!body.slug) delete body.slug;
      if (editing.id) await request(`/admin/cms/articles/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await request('/admin/cms/articles', { method: 'POST', body: JSON.stringify(body) });
      setEditing(null);
      refetch();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  const setStatus = async (a: Article, action: string) => {
    try {
      await request(`/admin/cms/articles/${a.id}/status`, { method: 'POST', body: JSON.stringify({ action }) });
      refetch();
    } catch (e: any) { alert(e.message); }
  };

  const openEdit = (a: Article) => setEditing({
    ...a,
    eventStartAt: toLocal(a.eventStartAt) as any,
    eventEndAt: toLocal(a.eventEndAt) as any,
  });

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Berita &amp; Kegiatan</h1>
          <p className="text-sm text-slate-500 dark:text-white/50">Artikel untuk homepage dan halaman publik /berita &amp; /kegiatan.</p>
        </div>
        <button onClick={() => setEditing({ ...empty })} className={btnPrimary + ' flex items-center gap-2'}><Plus size={16} /> Tulis Baru</button>
      </div>

      <div className="flex gap-2">
        <select className={inputCls + ' !w-auto'} value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })}>
          <option value="">Semua jenis</option>
          {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className={inputCls + ' !w-auto'} value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
          <option value="">Semua status</option>
          <option value="DRAFT">Draft</option>
          <option value="PUBLISHED">Terbit</option>
          <option value="ARCHIVED">Arsip</option>
        </select>
      </div>

      {loading && <p className="text-sm text-slate-400">Memuat…</p>}
      <div className="space-y-2">
        {(data ?? []).map((a) => (
          <div key={a.id} className={cardCls + ' flex items-center gap-3 !py-3'}>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-medium text-slate-900 dark:text-white truncate">{a.title}</p>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400">{TYPES.find(([k]) => k === a.type)?.[1] ?? a.type}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded ${STATUS_CLS[a.status]}`}>{STATUS_LABEL[a.status]}</span>
              </div>
              <p className="text-xs text-slate-400 dark:text-white/40 mt-0.5">
                /{a.type === 'EVENT' ? 'kegiatan' : 'berita'}/{a.slug}
                {a.eventStartAt && ` · ${new Date(a.eventStartAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`}
                {a.publishedAt && ` · terbit ${new Date(a.publishedAt).toLocaleDateString('id-ID')}`}
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              {a.status !== 'PUBLISHED' && <button onClick={() => setStatus(a, 'publish')} className={btnGhost + ' !text-emerald-600 dark:!text-emerald-400'}>Terbitkan</button>}
              {a.status === 'PUBLISHED' && <button onClick={() => setStatus(a, 'unpublish')} className={btnGhost}>Tarik</button>}
              {a.status !== 'ARCHIVED' && <button onClick={() => setStatus(a, 'archive')} className={btnGhost}>Arsipkan</button>}
              <button onClick={() => openEdit(a)} className={btnGhost}><Pencil size={14} /></button>
              <button onClick={async () => { if (confirm(`Hapus artikel "${a.title}"?`)) { await request(`/admin/cms/articles/${a.id}`, { method: 'DELETE' }); refetch(); } }} className={btnDanger}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        {data && data.length === 0 && <p className="text-sm text-slate-400 dark:text-white/40">Belum ada artikel.</p>}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setEditing(null)}>
          <div className={cardCls + ' w-full max-w-2xl space-y-3 max-h-[90vh] overflow-y-auto'} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900 dark:text-white">{editing.id ? 'Ubah Artikel' : 'Artikel Baru'}</h2>
              <button onClick={() => setEditing(null)}><X size={18} className="text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Jenis</label>
                <select className={inputCls} value={editing.type} onChange={(e) => setEditing({ ...editing, type: e.target.value })}>
                  {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Slug {editing.id && (editing as any).status === 'PUBLISHED' ? '(terkunci — sudah terbit)' : '(kosongkan untuk otomatis)'}</label>
                <input className={inputCls} value={editing.slug ?? ''} onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
                  disabled={!!editing.id && (editing as any).status === 'PUBLISHED'} placeholder="otomatis-dari-judul" />
              </div>
            </div>
            <div><label className={labelCls}>Judul *</label><input className={inputCls} value={editing.title ?? ''} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></div>
            <div><label className={labelCls}>Ringkasan (excerpt)</label><input className={inputCls} value={editing.excerpt ?? ''} onChange={(e) => setEditing({ ...editing, excerpt: e.target.value })} placeholder="Satu kalimat pembuka untuk kartu" /></div>
            <AiAssist actions={[
              {
                label: 'Draf artikel', taskKey: 'cms.article.draft', kind: 'text',
                vars: () => ({ judul: editing.title || '(belum ada judul)', arahan: editing.excerpt || 'tulis artikel pengumuman/berita komunitas' }),
                apply: (t) => setEditing((prev) => prev ? { ...prev, body: t } : prev),
              },
              {
                label: 'Lanjutkan', taskKey: 'cms.article.draft', kind: 'text',
                vars: () => ({ judul: editing.title || '', arahan: 'lanjutkan paragraf berikut' }),
                instruction: `Lanjutkan teks berikut dengan 1-2 paragraf baru tanpa mengulang bagian yang sudah ada. Tulis hanya kelanjutannya.` + String.fromCharCode(10, 10) + (editing.body ?? '').slice(-3000),
                apply: (t) => setEditing((prev) => prev ? { ...prev, body: ((prev.body ?? '') + `

` + t).trim() } : prev),
              },
              {
                label: 'Perbaiki ejaan', taskKey: 'cms.article.draft', kind: 'text',
                vars: () => ({ judul: editing.title || '', arahan: 'perbaiki ejaan dan tata bahasa teks berikut tanpa mengubah makna' }),
                instruction: `Perbaiki HANYA ejaan dan tata bahasa teks berikut, kembalikan seluruh teks lengkap tanpa komentar:

${(editing.body ?? '').slice(0, 4000)}`,
                apply: (t) => setEditing((prev) => prev ? { ...prev, body: t } : prev),
              },
              {
                label: 'Ringkas jadi excerpt', taskKey: 'cms.seo.meta', kind: 'text',
                vars: () => ({ judul: editing.title || '', ringkasan: (editing.body ?? '').slice(0, 800) }),
                apply: (t) => setEditing((prev) => prev ? { ...prev, excerpt: t.split(String.fromCharCode(10)).join(' ').trim() } : prev),
              },
              ...(editing.type === 'EVENT' ? [{
                label: 'Pengumuman kegiatan', taskKey: 'cms.event.announce', kind: 'text' as const,
                vars: () => ({ data: `Judul: ${editing.title ?? ''}; mulai: ${editing.eventStartAt ?? ''}; selesai: ${editing.eventEndAt ?? ''}; lokasi: ${editing.eventLocation ?? ''}; pendaftaran: ${editing.eventUrl ?? ''}` }),
                apply: (t: string) => setEditing((prev) => prev ? { ...prev, body: t } : prev),
              }] : []),
            ]} />
            <div>
              <label className={labelCls}>Isi * — markdown sederhana (**tebal**, *miring*, - daftar, ## subjudul, [tautan](url))</label>
              <textarea rows={10} className={inputCls + ' font-mono text-xs'} value={editing.body ?? ''} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Gambar sampul (opsional)</label>
              <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-white/50 mb-2">
                <input type="checkbox" checked={coverGuided} onChange={(e) => setCoverGuided(e.target.checked)} />
                Mode berpanduan — susun tampilan sampul dengan Prompt Builder
              </label>
              {coverGuided && (
                <div className="rounded-lg border border-purple-200 dark:border-purple-500/20 p-3 mb-2">
                  <AdPromptBuilder value={coverBrief} onChange={setCoverBrief} spotId={coverSpotId} onSpotChange={setCoverSpotId} onCompiled={(c) => setCoverCompiledPrompt(c?.prompt ?? '')} />
                </div>
              )}
              <AiAssist className="mb-2" actions={[{
                label: 'Buat gambar sampul', taskKey: 'cms.article.cover', kind: 'image',
                vars: () => ({ judul: editing.title || 'artikel komunitas keluarga' }),
                instruction: coverGuided && coverCompiledPrompt ? `Arahan visual terperinci: ${coverCompiledPrompt}` : undefined,
                apply: (url) => setEditing((prev) => prev ? { ...prev, coverUrl: url } : prev),
              }]} />
              {editing.coverUrl && <img src={mediaUrl(editing.coverUrl)} alt="" className="w-full h-28 object-cover rounded-lg mb-2" />}
<button type="button" onClick={() => setPicking(true)} className={btnGhost + ' flex items-center gap-2'}>
                <ImagePlus size={14} /> {editing.coverUrl ? 'Ganti gambar' : 'Pilih / unggah gambar'}
              </button>
              <MediaPicker open={picking} onClose={() => setPicking(false)} onSelect={(url) => setEditing({ ...editing, coverUrl: url })} />
            </div>
            {editing.type === 'EVENT' && (
              <div className="rounded-lg border border-blue-200 dark:border-blue-500/20 p-3 space-y-3">
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Detail kegiatan</p>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className={labelCls}>Mulai *</label><input type="datetime-local" className={inputCls} value={(editing.eventStartAt as string) ?? ''} onChange={(e) => setEditing({ ...editing, eventStartAt: e.target.value as any })} /></div>
                  <div><label className={labelCls}>Selesai</label><input type="datetime-local" className={inputCls} value={(editing.eventEndAt as string) ?? ''} onChange={(e) => setEditing({ ...editing, eventEndAt: e.target.value as any })} /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className={labelCls}>Lokasi</label><input className={inputCls} value={editing.eventLocation ?? ''} onChange={(e) => setEditing({ ...editing, eventLocation: e.target.value })} /></div>
                  <div><label className={labelCls}>URL pendaftaran</label><input className={inputCls} value={editing.eventUrl ?? ''} onChange={(e) => setEditing({ ...editing, eventUrl: e.target.value })} placeholder="https://…" /></div>
                </div>
              </div>
            )}
            {error && <p className="text-sm text-red-500">{error}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setEditing(null)} className={btnGhost}>Batal</button>
              <button onClick={save} disabled={busy || !editing.title?.trim() || !editing.body?.trim()} className={btnPrimary}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
