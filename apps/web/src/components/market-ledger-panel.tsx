'use client';

/**
 * MK-10 — panel catatan pinjaman keluarga. PRIVAT dua pihak, tanpa bunga,
 * tanpa aliran dana. Nada seluruhnya santun: mencatat agar tidak lupa,
 * bukan menagih.
 */
import { useCallback, useEffect, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { Loader2, Plus, X, BellRing, HandCoins } from 'lucide-react';
import { formatRupiah } from '@/lib/market';

type Entry = {
  id: string; amount: string; note: string | null; dueAt: string | null;
  status: 'DIAJUKAN' | 'DIKONFIRMASI' | 'LUNAS' | 'BATAL';
  myRole: 'creditor' | 'debtor';
  otherParty: { id: string; name: string; avatar: string | null } | null;
  createdAt: string;
};

const STATUS_LABELS: Record<string, string> = {
  DIAJUKAN: 'Menunggu konfirmasi',
  DIKONFIRMASI: 'Berjalan',
  LUNAS: 'Lunas',
  BATAL: 'Batal',
};
const STATUS_COLORS: Record<string, string> = {
  DIAJUKAN: 'text-amber-600',
  DIKONFIRMASI: 'text-sky-600',
  LUNAS: 'text-emerald-600',
  BATAL: 'text-slate-400',
};

export default function MarketLedgerPanel() {
  const { request } = useAuthApi();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // form catat baru
  const [showForm, setShowForm] = useState(false);
  const [iAm, setIAm] = useState<'creditor' | 'debtor'>('creditor');
  const [otherUserId, setOtherUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [dueAt, setDueAt] = useState('');

  const load = useCallback(async () => {
    try {
      setEntries(await request<Entry[]>('/market/ledger'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  const act = async (id: string, action: string) => {
    setBusy(true);
    setError('');
    try {
      const res = await request<{ message?: string }>(`/market/ledger/${id}/${action}`, { method: 'POST', body: JSON.stringify({}) });
      setMsg(res.message ?? 'Berhasil.');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      await request('/market/ledger', {
        method: 'POST',
        body: JSON.stringify({
          otherUserId: otherUserId.trim(), iAm,
          amount: parseFloat(amount),
          ...(note.trim() && { note: note.trim() }),
          ...(dueAt && { dueAt }),
        }),
      });
      setMsg('Catatan dibuat — pihak lawan dikabari untuk mengonfirmasi.');
      setShowForm(false);
      setOtherUserId(''); setAmount(''); setNote(''); setDueAt('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-lg">
          Catatan pinjaman keluarga — <strong>privat dua pihak</strong>, tanpa bunga, uang tidak lewat aplikasi.
          Mencatat adalah adab berutang; musyawarah selalu lebih baik dari desakan.
        </p>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-medium shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Catat
        </button>
      </div>

      {msg && <p className="text-xs text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2">{msg}</p>}
      {error && <p className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{error}</p>}

      {entries.length === 0 ? (
        <div className="text-center py-12 text-slate-400 text-sm">
          <HandCoins className="w-8 h-8 mx-auto mb-2 opacity-50" />
          Belum ada catatan pinjaman.
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map((e) => (
            <div key={e.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{formatRupiah(e.amount)}</p>
                <span className={`text-[11px] font-medium ${STATUS_COLORS[e.status]}`}>{STATUS_LABELS[e.status]}</span>
              </div>
              <p className="text-xs text-slate-500">
                {e.myRole === 'creditor' ? 'Anda meminjamkan kepada' : 'Anda meminjam dari'}{' '}
                <span className="font-medium">{e.otherParty?.name ?? '—'}</span>
                {e.dueAt && ` · tempo ${new Date(e.dueAt).toLocaleDateString('id-ID')}`}
              </p>
              {e.note && <p className="text-xs text-slate-400 italic">{e.note}</p>}
              <div className="flex gap-2 pt-1">
                {e.status === 'DIAJUKAN' && (
                  <>
                    <button onClick={() => act(e.id, 'confirm')} disabled={busy}
                      className="px-3 py-1 rounded-lg bg-teal-600 text-white text-[11px] font-medium disabled:opacity-40">
                      Konfirmasi benar
                    </button>
                    <button onClick={() => act(e.id, 'cancel')} disabled={busy}
                      className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-600 text-[11px] disabled:opacity-40">
                      Batalkan
                    </button>
                  </>
                )}
                {e.status === 'DIKONFIRMASI' && (
                  <>
                    <button onClick={() => act(e.id, 'settle')} disabled={busy}
                      className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-medium disabled:opacity-40">
                      {e.myRole === 'creditor' ? 'Tandai lunas (sudah diterima)' : 'Saya sudah membayar'}
                    </button>
                    {e.myRole === 'creditor' && (
                      <button onClick={() => act(e.id, 'remind')} disabled={busy}
                        className="flex items-center gap-1 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-600 text-[11px] disabled:opacity-40">
                        <BellRing className="w-3 h-3" /> Ingatkan santun
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* dialog catat baru */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-5 space-y-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Catat pinjaman keluarga</h3>
              <button onClick={() => setShowForm(false)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setIAm('creditor')}
                className={`p-2.5 rounded-lg border text-xs font-medium ${iAm === 'creditor' ? 'border-teal-600 bg-teal-50 dark:bg-teal-500/10' : 'border-slate-200 dark:border-slate-700'}`}
              >
                Saya meminjamkan
              </button>
              <button
                onClick={() => setIAm('debtor')}
                className={`p-2.5 rounded-lg border text-xs font-medium ${iAm === 'debtor' ? 'border-teal-600 bg-teal-50 dark:bg-teal-500/10' : 'border-slate-200 dark:border-slate-700'}`}
              >
                Saya meminjam
              </button>
            </div>
            <div>
              <label className="text-sm font-medium">ID anggota pihak lawan</label>
              <input
                value={otherUserId} onChange={(e) => setOtherUserId(e.target.value)}
                placeholder="ID pengguna keluarga Anda"
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <p className="text-[11px] text-slate-400 mt-0.5">Salin ID dari halaman profil keluarga Anda.</p>
            </div>
            <div>
              <label className="text-sm font-medium">Jumlah (Rp) — tanpa bunga, selamanya</label>
              <input
                value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric" placeholder="mis. 500000"
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium">Catatan</label>
                <input
                  value={note} onChange={(e) => setNote(e.target.value)}
                  placeholder="mis. untuk obat ibu"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
              <div>
                <label className="text-sm font-medium">Tempo (opsional)</label>
                <input
                  type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
            </div>
            <button
              onClick={create}
              disabled={busy || !otherUserId.trim() || !amount || parseFloat(amount) <= 0}
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-medium disabled:opacity-40"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Simpan catatan
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
