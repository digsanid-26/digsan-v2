'use client';

/**
 * AKUN-04 — Tab Rekening & QRIS terpusat.
 * Data disimpan per-pengguna, satu untuk semua fitur (market, kerja, dst).
 * Endpointnya hidup di modul market sebagai implementasi — secara konseptual
 * ini data pusat pengguna, bukan milik fitur market.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { authedJson } from '@/lib/session';
import { getTokens } from '@/lib/auth';
import { Camera, Check } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export default function TabRekening() {
  const [methods, setMethods] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<'BANK' | 'QRIS'>('BANK');
  const [form, setForm] = useState({ label: '', bankName: '', accountNumber: '', accountHolder: '' });
  const [qrisUrl, setQrisUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const inputCls = 'w-full px-4 py-2.5 rounded-xl text-sm outline-none border bg-[var(--background)] border-[var(--border)] text-[var(--foreground)] focus:border-emerald-500/50';

  const reload = useCallback(() => {
    authedJson<any[]>('/market/payment-methods').then((m) => setMethods(Array.isArray(m) ? m : [])).catch((e) => setErr(e.message));
  }, []);
  useEffect(reload, [reload]);

  const uploadQris = async (f: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('files', f);
      const tokens = getTokens();
      const res = await fetch(`${API_URL}/market/payment-methods/qris-image`, {
        method: 'POST',
        headers: { authorization: `Bearer ${tokens?.accessToken}` },
        body: fd,
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((j as any).message || `HTTP ${res.status}`);
      const url = (j as any).data?.url ?? (j as any).url ?? (j as any).data?.qrisImageUrl ?? null;
      if (!url) throw new Error('Respons unggahan tidak membawa URL');
      setQrisUrl(url);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await authedJson('/market/payment-methods', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          label: form.label || undefined,
          bankName: kind === 'BANK' ? form.bankName : undefined,
          accountNumber: kind === 'BANK' ? form.accountNumber : undefined,
          accountHolder: kind === 'BANK' ? form.accountHolder : undefined,
          qrisImageUrl: kind === 'QRIS' ? qrisUrl : undefined,
        }),
      });
      setForm({ label: '', bankName: '', accountNumber: '', accountHolder: '' });
      setQrisUrl(null);
      setMsg('Metode tersimpan — dipakai semua fitur yang membutuhkan pembayaran.');
      reload();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const valid = kind === 'BANK'
    ? form.bankName.trim() && form.accountNumber.trim() && form.accountHolder.trim()
    : !!qrisUrl;

  return (
    <div className="space-y-4">
      <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
        Satu data untuk semua fitur — market, kerja, dan fitur lain membaca dari sini.
        QRIS saat ini berupa gambar statis; validasi format EMV direncanakan sebagai peningkatan.
      </p>

      {err && <p className="text-sm text-red-400">{err}</p>}
      {msg && <p className="text-sm text-emerald-400 flex items-center gap-x-2"><Check size={15} /> {msg}</p>}

      <div className="space-y-2">
        {(methods ?? []).map((m) => (
          <div key={m.id} className="flex items-center gap-x-3 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3">
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${m.kind === 'QRIS' ? 'bg-purple-500/15 text-purple-300' : 'bg-blue-500/15 text-blue-300'}`}>{m.kind}</span>
            <div className="flex-1 text-sm">
              {m.kind === 'BANK' ? (
                <span>{m.bankName} · {m.accountNumber} <span className="text-[var(--muted-foreground)]">a.n. {m.accountHolder}</span></span>
              ) : (
                <span>{m.label || 'QRIS statis'}</span>
              )}
              {m.label && m.kind === 'BANK' && <span className="text-xs text-[var(--muted-foreground)]"> · {m.label}</span>}
            </div>
            <button
              onClick={() => authedJson(`/market/payment-methods/${m.id}`, { method: 'PATCH', body: JSON.stringify({ active: !m.active }) }).then(reload).catch((e) => setErr(e.message))}
              className={`text-xs px-2.5 py-1 rounded-lg border ${m.active ? 'border-emerald-500/40 text-emerald-300' : 'border-[var(--border)] text-[var(--muted-foreground)]'}`}
            >
              {m.active ? 'aktif' : 'nonaktif'}
            </button>
            <button
              onClick={() => authedJson(`/market/payment-methods/${m.id}`, { method: 'DELETE' }).then(reload).catch((e) => setErr(e.message))}
              className="text-xs text-red-300 hover:text-red-200"
            >
              hapus
            </button>
          </div>
        ))}
        {methods && methods.length === 0 && (
          <p className="text-xs text-[var(--muted-foreground)] py-3 text-center">Belum ada metode — tambahkan di bawah.</p>
        )}
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
        <div className="flex gap-x-2">
          {(['BANK', 'QRIS'] as const).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)}
              className={`px-4 py-2 text-sm font-medium rounded-xl border ${kind === k ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300' : 'border-[var(--border)]'}`}>
              {k === 'BANK' ? 'Rekening bank' : 'QRIS statis'}
            </button>
          ))}
        </div>
        <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Label opsional (mis. Rekening utama)" className={inputCls} />
        {kind === 'BANK' ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="Nama bank (mis. BCA)" className={inputCls} />
            <input value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} placeholder="Nomor rekening" className={inputCls} inputMode="numeric" />
            <input value={form.accountHolder} onChange={(e) => setForm({ ...form, accountHolder: e.target.value })} placeholder="Atas nama" className={inputCls} />
          </div>
        ) : (
          <div className="flex items-center gap-x-4">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) uploadQris(f);
              e.target.value = '';
            }} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
              className="flex items-center gap-x-2 px-4 py-2.5 border border-[var(--border)] hover:border-emerald-500/40 disabled:opacity-40 text-sm rounded-xl">
              <Camera size={15} /> {uploading ? 'Mengunggah…' : qrisUrl ? 'Ganti gambar QRIS' : 'Unggah gambar QRIS'}
            </button>
            {qrisUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`${API_URL.replace(/\/api$/, '')}${qrisUrl}`} alt="QRIS" className="w-16 h-16 object-contain rounded-lg border border-[var(--border)] bg-white p-1" />
            )}
          </div>
        )}
        <button type="button" onClick={save} disabled={busy || !valid}
          className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl">
          {busy ? 'Menyimpan…' : 'Simpan metode'}
        </button>
      </section>
    </div>
  );
}
