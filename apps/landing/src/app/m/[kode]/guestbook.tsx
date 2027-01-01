'use client';

/**
 * PS-19 — buku kenangan/doa. Pengiriman tanpa akun; pesan TIDAK tampil
 * sebelum keluarga menyetujui — teks ini diucapkan jujur kepada pengirim,
 * bukan disembunyikan dalam cetakan kecil.
 */

import { useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://api.digsan.id/api';

export interface GuestbookEntry {
  id: string;
  authorName: string | null;
  body: string;
  createdAt: string;
}

export default function Guestbook({ code, entries }: { code: string; entries: GuestbookEntry[] }) {
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setState('sending');
    setError(null);
    try {
      const res = await fetch(`${API_URL}/public/burial/${encodeURIComponent(code)}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ authorName: name || undefined, body }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.message ?? 'Gagal mengirim — coba lagi');
      setState('sent');
    } catch (e: any) {
      setError(e.message);
      setState('error');
    }
  };

  return (
    <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-stone-400">Doa &amp; kenangan</h2>

      {entries.length > 0 ? (
        <ul className="mt-3 space-y-3">
          {entries.map((e) => (
            <li key={e.id} className="rounded-xl bg-stone-50 px-4 py-3">
              <p className="text-sm leading-relaxed text-stone-700">{e.body}</p>
              <p className="mt-1.5 text-xs text-stone-400">
                {e.authorName ?? 'Anonim'} · {new Date(e.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-stone-500">Belum ada pesan — jadilah yang pertama mengirimkan doa.</p>
      )}

      {state === 'sent' ? (
        <div className="mt-4 rounded-xl bg-emerald-50 px-4 py-3">
          <p className="text-sm font-medium text-emerald-800">Terima kasih — pesan Anda tersimpan.</p>
          <p className="mt-1 text-xs leading-relaxed text-emerald-700">
            Pesan akan tampil di halaman ini setelah disetujui keluarga. Kebijaksanaan ini menjaga
            halaman persemayaman dari pesan yang tidak pada tempatnya.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder="Nama Anda (boleh dikosongkan)"
            className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
          />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="Doa atau kenangan Anda untuk almarhum/ah…"
            className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
          />
          {error && <p className="text-xs text-red-600">{error}</p>}
          <button
            onClick={submit}
            disabled={state === 'sending' || body.trim().length < 4}
            className="w-full rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-40"
          >
            {state === 'sending' ? 'Mengirim…' : 'Kirim doa & kenangan'}
          </button>
          <p className="text-[11px] leading-relaxed text-stone-400">
            Pesan ditinjau keluarga sebelum tampil — biasanya tidak lama.
          </p>
        </div>
      )}
    </section>
  );
}
