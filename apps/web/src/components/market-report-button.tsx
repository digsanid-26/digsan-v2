'use client';

/**
 * MK-14 — tombol lapor tawaran. Sengaja tidak mencolok: melapor adalah jalan
 * terakhir ketika musyawarah tidak mungkin, bukan senjata persaingan.
 */
import { useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { Flag, Loader2, X } from 'lucide-react';

const REASONS: Array<{ value: string; label: string }> = [
  { value: 'TERLARANG', label: 'Barang/jasa terlarang' },
  { value: 'PENIPUAN', label: 'Dugaan penipuan' },
  { value: 'SPAM', label: 'Spam/berulang' },
  { value: 'TIDAK_PANTAS', label: 'Konten tidak pantas' },
  { value: 'LAINNYA', label: 'Lainnya' },
];

export function MarketReportButton({ listingId }: { listingId: string }) {
  const { request } = useAuthApi();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await request(`/market/listings/${listingId}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason, note: note || undefined }),
      });
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <p className="text-xs text-center text-slate-400 dark:text-white/35 mt-2">
        Laporan terkirim — terima kasih telah menjaga pasar keluarga.
      </p>
    );
  }

  return (
    <>
      <button onClick={() => setOpen(true)}
        className="w-full mt-2 flex items-center justify-center gap-1.5 px-3 py-2 text-xs text-slate-400 dark:text-white/35 hover:text-rose-600 dark:hover:text-rose-400">
        <Flag className="w-3.5 h-3.5" /> Laporkan tawaran ini
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 w-full max-w-sm space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-semibold text-slate-800 dark:text-white/85">Laporkan tawaran</p>
              <button onClick={() => setOpen(false)} className="p-1 text-slate-400"><X className="w-4 h-4" /></button>
            </div>

            <p className="text-xs text-slate-500 dark:text-white/45 leading-relaxed">
              Laporan ditinjau admin secara manual. Gunakan dengan jujur —
              laporan palsu menciderai kepercayaan keluarga.
            </p>

            <div className="space-y-1.5">
              {REASONS.map((r) => (
                <label key={r.value} className="flex items-center gap-2 text-sm text-slate-700 dark:text-white/70">
                  <input type="radio" name="reason" checked={reason === r.value} onChange={() => setReason(r.value)}
                    className="accent-teal-600" />
                  {r.label}
                </label>
              ))}
            </div>

            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2}
              placeholder="Keterangan tambahan (opsional)"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />

            {error && <p className="text-xs text-rose-600">{error}</p>}

            <button onClick={submit} disabled={busy || !reason}
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-rose-600 text-white text-sm font-medium disabled:opacity-40">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Kirim laporan
            </button>
          </div>
        </div>
      )}
    </>
  );
}
