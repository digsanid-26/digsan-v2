'use client';

/**
 * MK-14 — panel moderasi Market: antrean laporan, tawaran dibekukan,
 * penangguhan akun, dan pengelolaan kategori (termasuk daftar terlarang).
 * Semua keputusan wajib bercatatan — amanah yang dapat dipertanggungjawabkan.
 */
import { useCallback, useEffect, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { ShieldAlert, Loader2, Flag, Snowflake, Sun, Ban, CircleCheck } from 'lucide-react';

type Report = {
  id: string;
  reason: string;
  note: string | null;
  createdAt: string;
  reportsOnSameListing: number;
  reporter: { id: string; name: string };
  listing: {
    id: string; title: string; mode: string; status: string; price: string | null;
    owner: { id: string; name: string; status: string };
    category: { name: string; forbidden: boolean } | null;
  };
};

type Frozen = {
  id: string; title: string; mode: string; updatedAt: string;
  owner: { id: string; name: string };
  category: { name: string } | null;
};

type Category = {
  id: string; slug: string; name: string; forbidden: boolean; sortOrder: number;
};

const REASON_LABEL: Record<string, string> = {
  TERLARANG: 'Barang terlarang', PENIPUAN: 'Dugaan penipuan', SPAM: 'Spam',
  TIDAK_PANTAS: 'Tidak pantas', LAINNYA: 'Lainnya',
};

export default function AdminMarketPage() {
  const { request } = useAuthApi();
  const [tab, setTab] = useState<'laporan' | 'beku' | 'kategori'>('laporan');
  const [reports, setReports] = useState<Report[] | null>(null);
  const [frozen, setFrozen] = useState<Frozen[] | null>(null);
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [newCat, setNewCat] = useState({ name: '', forbidden: false });

  const load = useCallback(async () => {
    try {
      const [r, f, c] = await Promise.all([
        request<Report[]>('/admin/market/reports'),
        request<Frozen[]>('/admin/market/frozen'),
        request<Category[]>('/admin/market/categories'),
      ]);
      setReports(r);
      setFrozen(f);
      setCategories(c);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  const act = async (key: string, fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(key);
    setError('');
    setMsg('');
    try {
      await fn();
      setMsg(okMsg);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const noteOf = (k: string) => notes[k] ?? '';

  if (!reports) {
    return <div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin text-teal-600" /></div>;
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldAlert className="w-6 h-6 text-teal-600" /> Moderasi Market
        </h1>
        <p className="text-slate-500 dark:text-white/50 mt-1 text-sm">
          Menjaga pasar keluarga tetap aman — setiap keputusan tercatat dan sampai ke pihak yang bersangkutan.
        </p>
      </div>

      <div className="flex gap-1 rounded-xl bg-slate-100 dark:bg-white/5 p-1">
        {([['laporan', `Laporan (${reports.length})`], ['beku', `Dibekukan (${frozen?.length ?? 0})`], ['kategori', 'Kategori']] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`flex-1 px-3 py-2 text-sm font-medium rounded-lg transition ${tab === k ? 'bg-white dark:bg-white/10 shadow-sm' : 'text-slate-500 dark:text-white/45'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'laporan' && (
        <div className="space-y-3">
          {reports.length === 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 p-8 text-center text-slate-400 dark:text-white/40 text-sm">
              Tidak ada laporan menunggu — pasar keluarga sedang damai.
            </div>
          )}
          {reports.map((r) => (
            <div key={r.id} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-5 space-y-3">
              <div className="flex items-start gap-3">
                <Flag className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-800 dark:text-white/85">{r.listing.title}</p>
                  <p className="text-xs text-slate-500 dark:text-white/45 mt-0.5">
                    {REASON_LABEL[r.reason] ?? r.reason}
                    {r.reportsOnSameListing > 1 ? ` · ${r.reportsOnSameListing} laporan pada tawaran ini` : ''}
                    {' · '}pelapor: {r.reporter.name}
                  </p>
                  <p className="text-xs text-slate-400 dark:text-white/35 mt-0.5">
                    pemilik: {r.listing.owner.name} ({r.listing.owner.status})
                    {r.listing.category ? ` · kategori ${r.listing.category.name}${r.listing.category.forbidden ? ' [TERLARANG]' : ''}` : ''}
                    {' · '}{new Date(r.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                  </p>
                  {r.note && <p className="text-sm text-slate-600 dark:text-white/60 mt-2 italic">&ldquo;{r.note}&rdquo;</p>}
                </div>
              </div>

              <input value={noteOf(r.id)} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                placeholder="Catatan peninjauan (wajib) — sampai ke pelapor dan pemilik"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />

              <div className="flex flex-wrap gap-2">
                <button disabled={busy === r.id || !noteOf(r.id).trim()}
                  onClick={() => act(r.id, () => request(`/admin/market/reports/${r.id}/freeze`, { method: 'POST', body: JSON.stringify({ note: noteOf(r.id) }) }), 'Tawaran dibekukan — hilang dari pencarian saat ini juga.')}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-40">
                  <Snowflake className="w-3.5 h-3.5" /> Bekukan tawaran
                </button>
                <button disabled={busy === r.id || !noteOf(r.id).trim()}
                  onClick={() => act(r.id, () => request(`/admin/market/reports/${r.id}/dismiss`, { method: 'POST', body: JSON.stringify({ note: noteOf(r.id) }) }), 'Laporan ditolak — tawaran tetap tampil.')}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-white/15 text-slate-600 dark:text-white/60 disabled:opacity-40">
                  <CircleCheck className="w-3.5 h-3.5" /> Laporan tidak terbukti
                </button>
                <button disabled={busy === r.id + '-suspend' || !noteOf(r.id).trim()}
                  onClick={() => act(r.id + '-suspend', () => request(`/admin/market/users/${r.listing.owner.id}/suspend`, { method: 'POST', body: JSON.stringify({ note: noteOf(r.id) }) }), 'Akun pemilik ditangguhkan — semua tawarannya hilang dari pasar.')}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-300 text-rose-700 dark:text-rose-300 disabled:opacity-40">
                  <Ban className="w-3.5 h-3.5" /> Tangguhkan akun pemilik
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'beku' && (
        <div className="space-y-3">
          {frozen?.length === 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 p-8 text-center text-slate-400 dark:text-white/40 text-sm">
              Tidak ada tawaran yang sedang dibekukan.
            </div>
          )}
          {frozen?.map((f) => (
            <div key={f.id} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 flex items-center gap-3">
              <Snowflake className="w-5 h-5 text-sky-500 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-medium text-slate-800 dark:text-white/85 truncate">{f.title}</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {f.owner.name} · dibekukan {new Date(f.updatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                </p>
              </div>
              <button disabled={busy === f.id}
                onClick={() => act(f.id, () => request(`/admin/market/listings/${f.id}/unfreeze`, { method: 'POST', body: '{}' }), 'Tawaran dipulihkan dan kembali tampil.')}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40">
                <Sun className="w-3.5 h-3.5" /> Pulihkan
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'kategori' && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-white/70">Tambah kategori</p>
            <div className="flex gap-2">
              <input value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
                placeholder="Nama kategori"
                className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
              <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-white/45">
                <input type="checkbox" checked={newCat.forbidden} onChange={(e) => setNewCat({ ...newCat, forbidden: e.target.checked })} className="accent-rose-600" />
                terlarang
              </label>
              <button disabled={busy === 'newcat' || !newCat.name.trim()}
                onClick={() => act('newcat', () => request('/admin/market/categories', { method: 'POST', body: JSON.stringify(newCat) }).then(() => setNewCat({ name: '', forbidden: false })), 'Kategori ditambahkan.')}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-600 text-white disabled:opacity-40">
                Tambah
              </button>
            </div>
          </div>

          {categories?.map((c) => (
            <div key={c.id} className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] px-4 py-3 flex items-center gap-3">
              <div className="flex-1">
                <p className="text-sm font-medium text-slate-800 dark:text-white/85">
                  {c.name}
                  {c.forbidden && <span className="ml-2 text-xs font-bold text-rose-600">TERLARANG</span>}
                </p>
                <p className="text-xs text-slate-400">{c.slug}</p>
              </div>
              <button disabled={busy === c.id}
                onClick={() => act(c.id, () => request(`/admin/market/categories/${c.id}`, { method: 'PATCH', body: JSON.stringify({ forbidden: !c.forbidden }) }),
                  c.forbidden ? `«${c.name}» kini diizinkan.` : `«${c.name}» kini TERLARANG — tawaran baru di dalamnya ditolak server.`)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg disabled:opacity-40 ${c.forbidden
                  ? 'border border-emerald-500 text-emerald-700 dark:text-emerald-300'
                  : 'border border-rose-400 text-rose-700 dark:text-rose-300'}`}>
                {c.forbidden ? 'Izinkan kembali' : 'Tandai terlarang'}
              </button>
            </div>
          ))}
        </div>
      )}

      {msg && <p className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2">{msg}</p>}
      {error && <p className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{error}</p>}
    </div>
  );
}
