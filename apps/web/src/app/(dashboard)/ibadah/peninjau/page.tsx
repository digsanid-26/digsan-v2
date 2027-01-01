'use client';

/**
 * IB-10 — Meja peninjau template ibadah. Hanya terbuka bagi anggota dewan
 * peninjau (server menolak selebihnya — halaman ini hanya permukaan).
 *
 * Yang dijaga di sini:
 * - versi yang sudah disetujui TERKUNCI — UI tidak menawarkan edit, dan server
 *   tetap menolak walau dipaksa; perubahan materi menempuh versi baru
 * - persetujuan adalah tindakan otoritas keagamaan, maka konfirmasinya jujur
 *   menyebut akibatnya: terkunci selamanya, tidak bisa ditarik kembali
 */

import { useCallback, useEffect, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { Check, Loader2, Lock, Pencil, X } from 'lucide-react';
import Link from 'next/link';

type Board = { religionKey: string; religionName: string; title: string };
type Template = {
  id: string; key: string; name: string; kind: string; defaultWeight: number;
  unit: string | null; version: number; approved: boolean; approvedAt: string | null; locked: boolean;
};

const KIND_LABEL: Record<string, string> = { PLUS: 'Penambah', REPENT: 'Jalan kembali', MINUS: 'Pengurang' };

export default function PeninjauPage() {
  const { request } = useAuthApi();
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [religion, setReligion] = useState<string | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editWeight, setEditWeight] = useState('');
  const [editName, setEditName] = useState('');

  useEffect(() => {
    request<Board[]>('/ibadah/board/mine')
      .then((b) => {
        setBoards(b);
        if (b.length) setReligion(b[0].religionKey);
      })
      .catch(() => setBoards([]));
  }, [request]);

  const load = useCallback(async (religionKey: string) => {
    setLoading(true);
    setError('');
    try {
      setTemplates(await request<Template[]>(`/ibadah/board/religions/${religionKey}/templates`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    if (religion) load(religion);
  }, [religion, load]);

  const approve = async (t: Template) => {
    if (!confirm(`Setujui "${t.name}" v${t.version}? Versi ini TERKUNCI selamanya — tidak dapat diubah atau ditarik kembali. Perubahan materi selanjutnya hanya lewat versi baru.`)) return;
    setBusy(t.id);
    setError('');
    try {
      await request(`/ibadah/board/templates/${t.id}/approve`, { method: 'POST' });
      if (religion) await load(religion);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const revise = async (t: Template) => {
    setBusy(t.id);
    setError('');
    try {
      await request(`/ibadah/board/templates/${t.id}/revise`, { method: 'POST' });
      if (religion) await load(religion);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const saveEdit = async (t: Template) => {
    setBusy(t.id);
    setError('');
    try {
      const w = Number(editWeight);
      await request(`/ibadah/board/templates/${t.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: editName.trim() || undefined, defaultWeight: Number.isFinite(w) ? w : undefined }),
      });
      setEditing(null);
      if (religion) await load(religion);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  if (boards === null) {
    return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-slate-400" /></div>;
  }

  if (!boards.length) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-3">
        <Lock className="mx-auto text-slate-300 dark:text-white/20" size={32} />
        <h1 className="text-lg font-semibold text-slate-900 dark:text-white">Meja peninjau</h1>
        <p className="text-sm text-slate-500 dark:text-white/50 leading-relaxed">
          Anda bukan anggota dewan peninjau template ibadah. Peninjau diangkat oleh pengelola platform
          dari tokoh atau lembaga keagamaan — bukan jabatan yang bisa diminta dari dalam aplikasi.
        </p>
        <Link href="/ibadah" className="inline-block text-sm text-emerald-600 dark:text-emerald-400 hover:underline">&larr; Kembali ke Ibadah</Link>
      </div>
    );
  }

  const drafts = templates.filter((t) => !t.approved);
  const locked = templates.filter((t) => t.approved);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Meja peninjau</h1>
        <p className="text-sm text-slate-500 dark:text-white/50 mt-1">
          Anda meninjau sebagai {boards.map((b) => `${b.title} (${b.religionName})`).join(', ')}.
          Template yang Anda setujui tampil kepada seluruh pengguna agama itu — tanggung jawab ini tidak ringan.
        </p>
      </div>

      {boards.length > 1 && (
        <div className="flex gap-2 flex-wrap">
          {boards.map((b) => (
            <button
              key={b.religionKey}
              onClick={() => setReligion(b.religionKey)}
              className={`px-3 py-1.5 rounded-xl text-sm font-medium border ${religion === b.religionKey ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-white/60'}`}
            >
              {b.religionName}
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {loading && <div className="flex justify-center py-8"><Loader2 className="animate-spin text-slate-400" /></div>}

      {!loading && (
        <>
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Draf menunggu peninjauan ({drafts.length})</h2>
            {drafts.length === 0 && <p className="text-sm text-slate-500 dark:text-white/40">Tidak ada draf — semua template sudah disetujui.</p>}
            {drafts.map((t) => (
              <div key={t.id} className="rounded-2xl border border-amber-200 dark:border-amber-500/20 bg-amber-50/50 dark:bg-amber-500/5 p-4 space-y-2">
                {editing === t.id ? (
                  <div className="space-y-2">
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-sm" />
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-slate-500 dark:text-white/50">Bobot bawaan:</label>
                      <input value={editWeight} onChange={(e) => setEditWeight(e.target.value)} type="number" step="0.5" min="0.5" max="100" className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-sm" />
                      <button onClick={() => saveEdit(t)} disabled={busy === t.id} className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg disabled:opacity-40">Simpan</button>
                      <button onClick={() => setEditing(null)} className="p-1.5 text-slate-400"><X size={14} /></button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <div className="flex-1 min-w-40">
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{t.name} <span className="text-xs text-slate-400">v{t.version} · {KIND_LABEL[t.kind]}{t.unit ? ` · ${t.unit}` : ''}</span></p>
                      <p className="text-xs text-slate-500 dark:text-white/50">bobot bawaan {t.defaultWeight}</p>
                    </div>
                    <button onClick={() => { setEditing(t.id); setEditName(t.name); setEditWeight(String(t.defaultWeight)); }} className="flex items-center gap-x-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-white/10 rounded-lg">
                      <Pencil size={12} /> ubah draf
                    </button>
                    <button onClick={() => approve(t)} disabled={busy === t.id} className="flex items-center gap-x-1 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg disabled:opacity-40">
                      <Check size={12} /> setujui &amp; kunci
                    </button>
                  </div>
                )}
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Terkunci — sudah disetujui ({locked.length})</h2>
            {locked.map((t) => (
              <div key={t.id} className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-white/[0.03] p-4 flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex-1 min-w-40">
                  <p className="text-sm font-medium text-slate-900 dark:text-white flex items-center gap-x-1.5">
                    <Lock size={12} className="text-slate-400" /> {t.name} <span className="text-xs text-slate-400">v{t.version} · {KIND_LABEL[t.kind]}{t.unit ? ` · ${t.unit}` : ''}</span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-white/50">
                    bobot {t.defaultWeight} · disetujui {t.approvedAt ? new Date(t.approvedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}
                  </p>
                </div>
                <button onClick={() => revise(t)} disabled={busy === t.id} className="px-3 py-1.5 text-xs border border-slate-200 dark:border-white/10 hover:border-emerald-500/40 rounded-lg disabled:opacity-40">
                  susun v{t.version + 1}
                </button>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
