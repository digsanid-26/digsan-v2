'use client';

/**
 * PS-18 — daftar area persemayaman + formulir usulan.
 * Yang terlihat mengikuti peran: publik hanya VERIFIED, pengusul melihat
 * usulannya sendiri, peninjau melihat semuanya (server yang menegakkan).
 */

import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { authedJson } from '@/lib/session';
import Link from 'next/link';
import { MapPin, Plus, CheckCircle2, Clock, XCircle, Eye } from 'lucide-react';

const STATUS_STYLE: Record<string, { label: string; cls: string; icon: any }> = {
  PROPOSED: { label: 'Diusulkan', cls: 'text-amber-300 bg-amber-500/10 border-amber-500/30', icon: Clock },
  IN_REVIEW: { label: 'Ditinjau', cls: 'text-blue-300 bg-blue-500/10 border-blue-500/30', icon: Eye },
  VERIFIED: { label: 'Terverifikasi', cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30', icon: CheckCircle2 },
  REJECTED: { label: 'Ditolak', cls: 'text-red-300 bg-red-500/10 border-red-500/30', icon: XCircle },
};

export default function PersemayamanPage() {
  const { data: areas, refetch } = useApi<any[]>('/genealogy/cemetery-areas');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', village: '', district: '', lat: '', lng: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const propose = async () => {
    setBusy(true);
    setError(null);
    try {
      await authedJson('/genealogy/cemetery-areas', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          village: form.village || undefined,
          district: form.district || undefined,
          latitude: form.lat ? Number(form.lat) : undefined,
          longitude: form.lng ? Number(form.lng) : undefined,
        }),
      });
      setOpen(false);
      setForm({ name: '', village: '', district: '', lat: '', lng: '' });
      await refetch();
    } catch (e: any) {
      setError(e.message || 'Gagal mengusulkan');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-start justify-between gap-x-3">
        <div>
          <h1 className="text-xl font-bold">Area Persemayaman</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-1 leading-relaxed">
            Pemetaan presisi pekuburan: dokumentasi aerial, penetapan blueprint, dan penandaan kijing.
            Usulan ditinjau pengurus sebelum tampil untuk umum.
          </p>
        </div>
        <button
          onClick={() => setOpen(!open)}
          className="shrink-0 flex items-center gap-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-xl transition-colors"
        >
          <Plus size={15} /> Usulkan area
        </button>
      </div>

      {open && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
          <p className="text-sm font-medium">Usulkan area baru</p>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
            Memerlukan tier Agen ke atas. Sertakan pin umum di tengah area bila tahu — dapat dilengkapi nanti.
          </p>
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Nama — mis. Pekuburan Kampung Ndukuh"
            className="w-full px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={form.village}
              onChange={(e) => setForm({ ...form, village: e.target.value })}
              placeholder="Desa/kelurahan"
              className="px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
            />
            <input
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              placeholder="Kecamatan"
              className="px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={form.lat}
              onChange={(e) => setForm({ ...form, lat: e.target.value })}
              placeholder="Lintang (opsional)"
              className="px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
            />
            <input
              value={form.lng}
              onChange={(e) => setForm({ ...form, lng: e.target.value })}
              placeholder="Bujur (opsional)"
              className="px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
            />
          </div>
          {error && <p className="text-xs text-red-400">{error}</p>}
          <button
            onClick={propose}
            disabled={busy || !form.name.trim()}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl transition-colors"
          >
            {busy ? 'Mengirim…' : 'Kirim usulan'}
          </button>
        </div>
      )}

      <div className="space-y-2">
        {(areas ?? []).map((a) => {
          const st = STATUS_STYLE[a.status] ?? STATUS_STYLE.PROPOSED;
          const Icon = st.icon;
          return (
            <Link
              key={a.id}
              href={`/persemayaman/${a.id}`}
              className="block rounded-2xl border border-[var(--border)] bg-[var(--card)] px-5 py-4 hover:border-emerald-500/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-x-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{a.name}</p>
                  <p className="text-xs text-[var(--muted-foreground)] mt-0.5 flex items-center gap-x-1">
                    <MapPin size={11} />
                    {[a.village, a.district].filter(Boolean).join(', ') || 'lokasi belum dilengkapi'}
                    {a._count?.photos ? ` · ${a._count.photos} foto` : ''}
                    {a._count?.burials ? ` · ${a._count.burials} makam` : ''}
                  </p>
                </div>
                <span className={`shrink-0 flex items-center gap-x-1 px-2.5 py-1 rounded-full border text-xs ${st.cls}`}>
                  <Icon size={12} /> {st.label}
                </span>
              </div>
            </Link>
          );
        })}
        {areas && areas.length === 0 && (
          <p className="text-sm text-[var(--muted-foreground)] text-center py-10">
            Belum ada area yang dapat Anda lihat. Bila Anda mengelola pemakaman kampung, usulkan area pertama.
          </p>
        )}
      </div>
    </div>
  );
}
