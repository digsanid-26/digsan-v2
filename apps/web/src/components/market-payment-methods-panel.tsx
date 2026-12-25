'use client';

/**
 * Panel metode pembayaran Market — rekening bank & QRIS statis milik sendiri.
 * Pagar P5: uang berpindah LANGSUNG antar pihak; Digsan hanya mendokumentasikan.
 * Rel ini otomatis aktif selama payment gateway (escrow) belum terpasang.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { Building2, QrCode, Plus, Trash2, Loader2, Upload } from 'lucide-react';

type Method = {
  id: string;
  kind: 'BANK' | 'QRIS';
  label: string | null;
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  qrisImageUrl: string | null;
  active: boolean;
};

export default function MarketPaymentMethodsPanel() {
  const { request } = useAuthApi();
  const [methods, setMethods] = useState<Method[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [fKind, setFKind] = useState<'BANK' | 'QRIS'>('BANK');
  const [fLabel, setFLabel] = useState('');
  const [fBank, setFBank] = useState('');
  const [fNumber, setFNumber] = useState('');
  const [fHolder, setFHolder] = useState('');
  const [fQris, setFQris] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setMethods(await request<Method[]>('/market/payment-methods'));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  const uploadQris = async (file: File) => {
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('files', file);
      const res = await request<{ url: string }>('/market/payment-methods/qris-image', { method: 'POST', body: fd } as never);
      setFQris(res.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await request('/market/payment-methods', {
        method: 'POST',
        body: JSON.stringify({
          kind: fKind,
          label: fLabel || undefined,
          bankName: fKind === 'BANK' ? fBank : undefined,
          accountNumber: fKind === 'BANK' ? fNumber : undefined,
          accountHolder: fKind === 'BANK' ? fHolder : undefined,
          qrisImageUrl: fKind === 'QRIS' ? fQris : undefined,
        }),
      });
      setShowForm(false);
      setFLabel(''); setFBank(''); setFNumber(''); setFHolder(''); setFQris('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (m: Method) => {
    await request(`/market/payment-methods/${m.id}`, { method: 'PATCH', body: JSON.stringify({ active: !m.active }) });
    await load();
  };

  const remove = async (m: Method) => {
    if (!confirm('Hapus metode pembayaran ini?')) return;
    await request(`/market/payment-methods/${m.id}`, { method: 'DELETE' });
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-teal-200 dark:border-teal-500/20 bg-teal-50/60 dark:bg-teal-500/[0.06] p-3 text-xs text-teal-800 dark:text-teal-200 leading-relaxed">
        Pembayaran Market berlangsung <strong>langsung antar pihak</strong> — Digsan mencatat buktinya,
        tidak memegang uang. Rekening/QRIS yang Anda pajang di sini hanya ditampilkan kepada pihak
        lawan <em>setelah kesepakatan disepakati</em>. Rel pembayaran gateway (rekening bersama)
        akan hadir kemudian; selama belum terpasang, rel manual inilah yang aktif.
      </div>

      <div className="flex justify-end">
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg bg-teal-600 text-white hover:bg-teal-700"
        >
          <Plus className="w-4 h-4" /> Tambah metode
        </button>
      </div>

      {showForm && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 space-y-3">
          <div className="flex gap-2">
            {(['BANK', 'QRIS'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setFKind(k)}
                className={`px-3 py-1.5 text-sm rounded-lg font-medium ${fKind === k ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-white/60'}`}
              >
                {k === 'BANK' ? 'Rekening bank' : 'QRIS statis'}
              </button>
            ))}
          </div>
          <input
            value={fLabel}
            onChange={(e) => setFLabel(e.target.value)}
            placeholder="Nama bebas (mis. Rekening utama) — opsional"
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent"
          />
          {fKind === 'BANK' ? (
            <>
              <input value={fBank} onChange={(e) => setFBank(e.target.value)} placeholder="Nama bank (mis. BSI, BCA, Mandiri) *"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
              <input value={fNumber} onChange={(e) => setFNumber(e.target.value.replace(/\D/g, ''))} placeholder="Nomor rekening (angka saja) *" inputMode="numeric"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
              <input value={fHolder} onChange={(e) => setFHolder(e.target.value)} placeholder="Nama pemilik rekening *"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
            </>
          ) : (
            <div className="space-y-2">
              <input ref={fileRef} type="file" accept="image/*" className="hidden"
                onChange={(e) => e.target.files?.[0] && uploadQris(e.target.files[0])} />
              <button onClick={() => fileRef.current?.click()} disabled={busy}
                className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-dashed border-slate-300 dark:border-white/20 text-slate-600 dark:text-white/60 w-full">
                <Upload className="w-4 h-4" />
                {busy ? 'Mengunggah…' : fQris ? 'Ganti gambar QRIS' : 'Unggah gambar QRIS statis *'}
              </button>
              {fQris && <img src={fQris} alt="QRIS" className="w-40 rounded-lg border border-slate-200 dark:border-white/10" />}
              <p className="text-xs text-slate-400">Tangkap layar QRIS statis dari aplikasi bank/e-money Anda. Foto diproses ulang — data lokasi kamera tidak ikut tersimpan.</p>
            </div>
          )}
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowForm(false)} className="px-3 py-1.5 text-sm text-slate-500">Batal</button>
            <button onClick={submit} disabled={busy}
              className="px-4 py-1.5 text-sm font-medium rounded-lg bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
              Simpan
            </button>
          </div>
        </div>
      )}

      {!methods && <p className="text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Memuat…</p>}
      {methods?.length === 0 && !showForm && (
        <p className="text-sm text-slate-500 dark:text-white/50 text-center py-8">
          Belum ada metode pembayaran. Tambahkan rekening atau QRIS agar pembeli tahu ke mana membayar.
        </p>
      )}

      {methods?.map((m) => (
        <div key={m.id} className={`rounded-xl border p-4 flex items-start gap-3 ${m.active ? 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03]' : 'border-slate-100 dark:border-white/5 opacity-55'}`}>
          <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-white/5 flex items-center justify-center shrink-0">
            {m.kind === 'BANK' ? <Building2 className="w-4 h-4 text-slate-500" /> : <QrCode className="w-4 h-4 text-slate-500" />}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-slate-800 dark:text-white/85">
              {m.kind === 'BANK' ? `${m.bankName} — ${m.accountNumber}` : 'QRIS statis'}
              {m.label ? <span className="text-slate-400 font-normal"> · {m.label}</span> : null}
            </p>
            {m.kind === 'BANK' && <p className="text-xs text-slate-500">a.n. {m.accountHolder}</p>}
            {m.kind === 'QRIS' && m.qrisImageUrl && <img src={m.qrisImageUrl} alt="QRIS" className="w-24 mt-2 rounded-lg border border-slate-200 dark:border-white/10" />}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={() => toggle(m)} className="text-xs px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-slate-500 hover:bg-slate-50 dark:hover:bg-white/5">
              {m.active ? 'Nonaktifkan' : 'Aktifkan'}
            </button>
            <button onClick={() => remove(m)} className="p-1.5 text-slate-400 hover:text-rose-500">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
