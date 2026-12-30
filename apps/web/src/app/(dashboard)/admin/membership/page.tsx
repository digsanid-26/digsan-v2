'use client';

import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { authedJson } from '@/lib/session';
import { ShieldCheck, Users, Crown, Star, BadgeCheck, Search } from 'lucide-react';

const TIER_LABELS: Record<string, string> = {
  GENERAL: 'Anggota',
  AGEN: 'Agen',
  SUPERAGEN: 'Superagen',
  FAMILY: 'Digsan Family',
};

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  GRACE: 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  EXPIRED: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-white/60',
  REVOKED: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300',
};

export default function AdminMembershipPage() {
  const [filter, setFilter] = useState<{ tierKey?: string; status?: string }>({});
  const query = new URLSearchParams(
    Object.entries(filter).filter(([, v]) => v) as [string, string][],
  ).toString();
  const { data, refetch } = useApi<any>(`/admin/membership${query ? `?${query}` : ''}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setTier = async (userId: string, tierKey: string) => {
    if (!confirm(`Tetapkan tier ${TIER_LABELS[tierKey] ?? tierKey} untuk pengguna ini?`)) return;
    setBusy(userId);
    setError(null);
    try {
      await authedJson(`/admin/membership/${userId}/tier`, {
        method: 'POST',
        body: JSON.stringify({ tierKey }),
      });
      await refetch();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const revoke = async (userId: string) => {
    const note = prompt('Alasan pencabutan (wajib, tercatat di audit):');
    if (!note?.trim()) return;
    setBusy(userId);
    setError(null);
    try {
      await authedJson(`/admin/membership/${userId}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ note: note.trim() }),
      });
      await refetch();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const counts = (data?.items ?? []).reduce((acc: any, m: any) => {
    acc[m.tierKey] = (acc[m.tierKey] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck size={24} /> Keanggotaan
        </h1>
        <p className="text-slate-500 dark:text-white/50 mt-1">
          Kelola tier anggota — setiap perubahan tercatat di audit
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Ringkasan tier (halaman ini saja) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { key: 'GENERAL', icon: Users },
          { key: 'AGEN', icon: BadgeCheck },
          { key: 'SUPERAGEN', icon: Crown },
          { key: 'FAMILY', icon: Star },
        ].map(({ key, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setFilter((f) => ({ ...f, tierKey: f.tierKey === key ? undefined : key }))}
            className={`rounded-xl border p-4 text-left transition-colors ${
              filter.tierKey === key
                ? 'border-emerald-400 dark:border-emerald-500/50 bg-emerald-50 dark:bg-emerald-500/10'
                : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] hover:border-slate-300 dark:hover:border-white/20'
            }`}
          >
            <Icon size={18} className="text-slate-400 dark:text-white/40" />
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{counts[key] ?? 0}</p>
            <p className="text-xs text-slate-500 dark:text-white/50">{TIER_LABELS[key]}</p>
          </button>
        ))}
      </div>

      {/* Filter status */}
      <div className="flex items-center gap-2 text-sm">
        <Search size={15} className="text-slate-400" />
        {['', 'ACTIVE', 'GRACE', 'EXPIRED', 'REVOKED'].map((st) => (
          <button
            key={st}
            onClick={() => setFilter((f) => ({ ...f, status: st || undefined }))}
            className={`px-3 py-1 rounded-full ${
              (filter.status ?? '') === st
                ? 'bg-slate-800 text-white dark:bg-white/20'
                : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-white/60'
            }`}
          >
            {st || 'Semua'}
          </button>
        ))}
      </div>

      {/* Daftar */}
      <div className="bg-white dark:bg-white/[0.03] rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500 dark:text-white/50 border-b border-slate-200 dark:border-white/10">
              <th className="px-4 py-3">Pengguna</th>
              <th className="px-4 py-3">Tier</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 hidden md:table-cell">Kedaluwarsa</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items ?? []).map((m: any) => (
              <tr key={m.id} className="border-b border-slate-100 dark:border-white/5 last:border-0">
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900 dark:text-white">{m.user?.name}</p>
                  <p className="text-xs text-slate-500 dark:text-white/40">{m.user?.email}</p>
                </td>
                <td className="px-4 py-3 font-medium text-slate-700 dark:text-white/80">
                  {TIER_LABELS[m.tierKey] ?? m.tierKey}
                </td>
                <td className="px-4 py-3">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[m.status] ?? ''}`}>
                    {m.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-500 dark:text-white/50 hidden md:table-cell">
                  {m.expiresAt ? new Date(m.expiresAt).toLocaleDateString('id-ID') : '—'}
                </td>
                <td className="px-4 py-3 text-right">
                  {busy === m.userId ? (
                    <span className="text-xs text-slate-400">…</span>
                  ) : (
                    <span className="inline-flex gap-1">
                      {m.tierKey !== 'AGEN' && (
                        <button
                          onClick={() => setTier(m.userId, 'AGEN')}
                          className="text-xs px-2 py-1 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 hover:opacity-80"
                        >
                          → Agen
                        </button>
                      )}
                      {m.tierKey !== 'SUPERAGEN' && (
                        <button
                          onClick={() => setTier(m.userId, 'SUPERAGEN')}
                          className="text-xs px-2 py-1 rounded bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300 hover:opacity-80"
                        >
                          → Superagen
                        </button>
                      )}
                      {m.status !== 'REVOKED' && m.tierKey !== 'GENERAL' && (
                        <button
                          onClick={() => revoke(m.userId)}
                          className="text-xs px-2 py-1 rounded bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300 hover:opacity-80"
                        >
                          Cabut
                        </button>
                      )}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {(data?.items ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400 dark:text-white/40">
                  Tidak ada data untuk filter ini
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400 dark:text-white/40">
        Total {data?.total ?? 0} keanggotaan. Antrean verifikasi identitas tetap di menu Verifikasi.
      </p>
    </div>
  );
}
