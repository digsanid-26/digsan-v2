'use client';

/**
 * IB-10 — Admin: mengangkat & memberhentikan peninjau template ibadah.
 * Batas yang disengaja dan diucapkan di halaman ini: admin TIDAK dapat
 * menyetujui template — otoritas operasional bukan otoritas keagamaan.
 */

import { useCallback, useEffect, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { useAuth } from '@/components/providers/auth-provider';
import { Loader2, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';

type Member = { id: string; religionKey: string; religionName: string; userId: string; userName: string; userEmail: string; title: string; since: string };

export default function AdminIbadahPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { request } = useAuthApi();
  const isAdmin = user?.roles?.includes('admin') || user?.roles?.includes('super_admin');

  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [religionKey, setReligionKey] = useState('ISLAM');
  const [userEmail, setUserEmail] = useState('');
  const [title, setTitle] = useState('');

  useEffect(() => {
    if (user && !isAdmin) router.replace('/dashboard');
  }, [user, isAdmin, router]);

  const load = useCallback(async () => {
    try {
      setMembers(await request<Member[]>('/ibadah/admin/board-members'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  if (!isAdmin) return null;

  const appoint = async () => {
    setBusy(true);
    setError('');
    try {
      // title dan user — endpoint menerima userId; cari dulu lewat email tidak
      // tersedia di endpoint ini, jadi admin menempelkan ID akun. Diucapkan jujur.
      const res = await request<{ id: string }>(`/ibadah/admin/board-members`, {
        method: 'POST',
        body: JSON.stringify({ religionKey, userId: userEmail.trim(), title: title.trim() }),
      });
      if (!res) throw new Error('Gagal mengangkat');
      setUserEmail('');
      setTitle('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (m: Member) => {
    if (!confirm(`Berhentikan ${m.title} sebagai peninjau ${m.religionName}? Persetujuan yang sudah pernah diberikannya tetap berlaku — jejak tidak dihapus.`)) return;
    setBusy(true);
    try {
      await request(`/ibadah/admin/board-members/${m.id}`, { method: 'DELETE' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const RELIGIONS: [string, string][] = [
    ['ISLAM', 'Islam'], ['PROTESTAN', 'Kristen Protestan'], ['KATOLIK', 'Katolik'],
    ['HINDU', 'Hindu'], ['BUDDHA', 'Buddha'], ['KHONGHUCU', 'Khonghucu'], ['PENGHAYAT', 'Penghayat Kepercayaan'],
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Dewan Peninjau Ibadah</h1>
        <p className="text-slate-500 dark:text-white/40 mt-1 text-sm leading-relaxed">
          Anda mengangkat dan memberhentikan peninjau — tetapi <strong>tidak dapat menyetujui template</strong>.
          Persetujuan adalah otoritas keagamaan milik peninjau, bukan kekuasaan operasional platform.
          Pemisahan ini disengaja dan ditegakkan di server.
        </p>
      </div>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <section className="bg-white dark:bg-white/[0.03] rounded-xl border border-slate-200 dark:border-white/[0.06] p-5 space-y-3">
        <h2 className="font-semibold text-slate-900 dark:text-white text-sm">Angkat peninjau baru</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select value={religionKey} onChange={(e) => setReligionKey(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-sm">
            {RELIGIONS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
          <input
            value={userEmail}
            onChange={(e) => setUserEmail(e.target.value)}
            placeholder="ID akun peninjau"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-sm"
          />
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder='Sebutan — mis. "K.H. Ahmad" atau "MUI Pusat"'
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-sm"
          />
        </div>
        <p className="text-xs text-slate-400 dark:text-white/30">
          Peninjau harus memiliki akun Digsan — ID akunnya dapat disalin dari halaman Manajemen User.
        </p>
        <button
          onClick={appoint}
          disabled={busy || !userEmail.trim() || !title.trim()}
          className="flex items-center gap-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl"
        >
          <Plus size={15} /> Angkat
        </button>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-slate-900 dark:text-white text-sm">Peninjau aktif</h2>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="animate-spin text-slate-400" /></div>
        ) : members.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-white/40">Belum ada peninjau — seluruh template masih berstatus draf di mata pengguna.</p>
        ) : (
          members.map((m) => (
            <div key={m.id} className="bg-white dark:bg-white/[0.03] rounded-xl border border-slate-200 dark:border-white/[0.06] px-5 py-3.5 flex flex-wrap items-center gap-x-4 gap-y-1">
              <div className="flex-1 min-w-48">
                <p className="text-sm font-medium text-slate-900 dark:text-white">{m.title}</p>
                <p className="text-xs text-slate-500 dark:text-white/40">{m.religionName} · {m.userName} ({m.userEmail})</p>
              </div>
              <p className="text-xs text-slate-400 dark:text-white/30">sejak {new Date(m.since).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
              <button onClick={() => revoke(m)} disabled={busy} className="p-1.5 text-red-400 hover:text-red-300 disabled:opacity-40" title="Berhentikan">
                <X size={15} />
              </button>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
