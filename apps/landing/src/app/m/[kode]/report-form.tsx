'use client';

import { useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://api.digsan.id/api';

/** PS-09 — laporan "QR salah tempel": diteruskan ke pengelola, QR tidak langsung nonaktif. */
export default function ReportForm({ code }: { code: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  if (state === 'sent') {
    return <p className="mt-8 text-center text-xs text-stone-500">Terima kasih — laporan Anda sudah diteruskan ke keluarga pengelola.</p>;
  }

  if (!open) {
    return (
      <div className="mt-8 text-center">
        <button type="button" onClick={() => setOpen(true)} className="text-xs text-stone-400 underline underline-offset-2 hover:text-stone-600">
          QR ini tertempel di makam yang salah?
        </button>
      </div>
    );
  }

  return (
    <form
      className="mx-auto mt-8 max-w-sm rounded-xl border border-stone-200 bg-white p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setState('sending');
        try {
          const res = await fetch(`${API_URL}/public/burial/${encodeURIComponent(code)}/report`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ note: note.trim() || undefined }),
          });
          setState(res.ok ? 'sent' : 'error');
        } catch {
          setState('error');
        }
      }}
    >
      <label htmlFor="report-note" className="block text-xs font-medium text-stone-600">
        Laporkan QR salah tempel
      </label>
      <textarea
        id="report-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        rows={3}
        placeholder="Ceritakan singkat apa yang Anda temukan (opsional)"
        className="mt-2 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-800 focus:border-emerald-500 focus:outline-none"
      />
      <div className="mt-3 flex items-center justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-xs text-stone-500 hover:text-stone-700">
          Batal
        </button>
        <button
          type="submit"
          disabled={state === 'sending'}
          className="rounded-lg bg-stone-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-700 disabled:opacity-50"
        >
          {state === 'sending' ? 'Mengirim…' : 'Kirim laporan'}
        </button>
      </div>
      {state === 'error' && <p className="mt-2 text-xs text-red-600">Laporan gagal terkirim — coba lagi.</p>}
    </form>
  );
}
