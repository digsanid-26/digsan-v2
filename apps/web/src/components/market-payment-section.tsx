'use client';

/**
 * Seksi pembayaran tercatat di halaman kesepakatan — rel manual (rekening/QRIS
 * statis milik penerima). Uang berpindah langsung antar pihak; Digsan mencatat.
 * Dua pihak seperti serah-terima (P4): pembayar menandai + bukti, penerima
 * mengonfirmasi atau menolak. Tunai bisa dicatat langsung oleh penerima.
 */
import { useRef, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { formatRupiah } from '@/lib/market';
import { Building2, QrCode, Copy, Check, Upload, Loader2, Banknote } from 'lucide-react';

export type PaymentInfo = {
  amount: string;
  methodKind: string;
  methodLabel: string | null;
  proofUrl: string | null;
  note: string | null;
  status: 'DIAJUKAN' | 'DIKONFIRMASI' | 'DITOLAK';
  rejectReason: string | null;
} | null;

export type PaymentMethodInfo = {
  id: string; kind: 'BANK' | 'QRIS'; label: string | null;
  bankName: string | null; accountNumber: string | null; accountHolder: string | null;
  qrisImageUrl: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  DIAJUKAN: 'Menunggu konfirmasi penerima',
  DIKONFIRMASI: 'Pembayaran diterima ✓',
  DITOLAK: 'Belum diterima — periksa kembali',
};
const STATUS_TONE: Record<string, string> = {
  DIAJUKAN: 'text-amber-700 bg-amber-50 dark:bg-amber-500/10',
  DIKONFIRMASI: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10',
  DITOLAK: 'text-rose-700 bg-rose-50 dark:bg-rose-500/10',
};

export default function MarketPaymentSection({
  dealId, payment, paymentMethods, isPayer, isReceiver, agreedPrice, onChanged,
}: {
  dealId: string;
  payment: PaymentInfo;
  paymentMethods: PaymentMethodInfo[];
  isPayer: boolean;
  isReceiver: boolean;
  agreedPrice: string | null;
  onChanged: () => void;
}) {
  const { request } = useAuthApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [proofUrl, setProofUrl] = useState('');
  const [payNote, setPayNote] = useState('');
  const [selMethod, setSelMethod] = useState('');
  const [showReject, setShowReject] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const uploadProof = async (file: File) => {
    await run(async () => {
      const fd = new FormData();
      fd.append('files', file);
      const res = await request<{ url: string }>(`/market/deals/${dealId}/payment-proof`, { method: 'POST', body: fd } as never);
      setProofUrl(res.url);
    });
  };

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopied(text);
    setTimeout(() => setCopied(null), 1500);
  };

  const confirmed = payment?.status === 'DIKONFIRMASI';

  return (
    <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium flex items-center gap-1.5">
          <Banknote className="w-4 h-4 text-teal-600" /> Pembayaran
          {agreedPrice && <span className="text-teal-700 dark:text-teal-300 font-semibold">{formatRupiah(agreedPrice)}</span>}
        </p>
        {payment && (
          <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${STATUS_TONE[payment.status]}`}>
            {STATUS_LABEL[payment.status]}
          </span>
        )}
      </div>
      <p className="text-[11px] text-slate-400 leading-relaxed">
        Langsung antar pihak — Digsan mencatat buktinya, tidak memegang uang.
      </p>

      {/* metode penerima — dilihat pembayar */}
      {isPayer && !confirmed && paymentMethods.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500">Bayar ke:</p>
          {paymentMethods.map((m) => (
            <div key={m.id} className="rounded-lg bg-slate-50 dark:bg-white/[0.04] p-2.5 text-xs space-y-1">
              {m.kind === 'BANK' ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    {m.bankName} — <span className="font-mono">{m.accountNumber}</span>
                  </span>
                  <button onClick={() => copy(m.accountNumber ?? '')} className="p-1 text-slate-400 hover:text-teal-600" title="Salin nomor">
                    {copied === m.accountNumber ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <span className="flex items-center gap-1.5 font-medium"><QrCode className="w-3.5 h-3.5 text-slate-400" /> QRIS{m.label ? ` — ${m.label}` : ''}</span>
                  {m.qrisImageUrl && (
                    <a href={m.qrisImageUrl} target="_blank" rel="noreferrer">
                      <img src={m.qrisImageUrl} alt="QRIS" className="w-36 rounded-lg border border-slate-200 dark:border-white/10" />
                    </a>
                  )}
                </div>
              )}
              {m.kind === 'BANK' && <p className="text-slate-400">a.n. {m.accountHolder}</p>}
            </div>
          ))}
        </div>
      )}
      {isPayer && !confirmed && paymentMethods.length === 0 && (
        <p className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-500/10 rounded-lg px-2.5 py-2">
          Penerima belum memasang rekening/QRIS — hubungi langsung, atau bayar tunai saat serah-terima.
        </p>
      )}

      {/* rincian pembayaran yang sudah ditandai */}
      {payment && (
        <div className="text-xs space-y-1 rounded-lg bg-slate-50 dark:bg-white/[0.04] p-2.5">
          <p>
            <span className="text-slate-400">Jumlah:</span> <strong>{formatRupiah(String(payment.amount))}</strong>
            {' · '}<span className="text-slate-400">cara:</span> {payment.methodKind === 'TUNAI' ? 'Tunai' : payment.methodKind}
          </p>
          {payment.methodLabel && <p className="text-slate-500">{payment.methodLabel}</p>}
          {payment.proofUrl && (
            <a href={payment.proofUrl} target="_blank" rel="noreferrer" className="text-teal-600 underline inline-block">
              Lihat bukti bayar
            </a>
          )}
          {payment.note && <p className="italic text-slate-500">“{payment.note}”</p>}
          {payment.status === 'DITOLAK' && payment.rejectReason && (
            <p className="text-rose-600">Alasan penerima: {payment.rejectReason}</p>
          )}
        </div>
      )}

      {/* aksi pembayar */}
      {isPayer && !confirmed && (
        <div className="space-y-2">
          <input
            value={payNote}
            onChange={(e) => setPayNote(e.target.value)}
            placeholder="Catatan (opsional, mis. transfer pukul 14:00)"
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/10 bg-transparent"
          />
          <div className="flex items-center gap-2 flex-wrap">
            <input ref={fileRef} type="file" accept="image/*" className="hidden"
              onChange={(e) => e.target.files?.[0] && uploadProof(e.target.files[0])} />
            <button onClick={() => fileRef.current?.click()} disabled={busy}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-white/60">
              <Upload className="w-3.5 h-3.5" /> {proofUrl ? 'Bukti terunggah ✓' : 'Unggah bukti'}
            </button>
            <button
              disabled={busy}
              onClick={() => run(() => request(`/market/deals/${dealId}/payment`, {
                method: 'POST',
                body: JSON.stringify({ methodId: selMethod || undefined, proofUrl: proofUrl || undefined, note: payNote || undefined }),
              }))}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40"
            >
              {busy ? '…' : payment?.status === 'DITOLAK' ? 'Tandai ulang sudah membayar' : 'Tandai sudah membayar'}
            </button>
          </div>
        </div>
      )}

      {/* aksi penerima */}
      {isReceiver && !confirmed && (
        <div className="flex items-center gap-2 flex-wrap">
          {payment?.status === 'DIAJUKAN' && (
            <>
              <button
                disabled={busy}
                onClick={() => run(() => request(`/market/deals/${dealId}/payment/confirm`, { method: 'POST', body: '{}' }))}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                Konfirmasi diterima
              </button>
              <button onClick={() => setShowReject(!showReject)} disabled={busy}
                className="px-3 py-1.5 text-xs rounded-lg border border-rose-200 text-rose-600">
                Belum masuk
              </button>
            </>
          )}
          {!payment && (
            <button
              disabled={busy}
              onClick={() => run(() => request(`/market/deals/${dealId}/payment/confirm`, { method: 'POST', body: JSON.stringify({ note: 'Pembayaran tunai' }) }))}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 disabled:opacity-40"
            >
              Catat lunas tunai
            </button>
          )}
        </div>
      )}

      {showReject && (
        <div className="space-y-2">
          <input
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Alasan (mis. mutasi belum masuk)"
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/10 bg-transparent"
          />
          <button
            disabled={busy}
            onClick={() => run(() => request(`/market/deals/${dealId}/payment/reject`, { method: 'POST', body: JSON.stringify({ reason: rejectReason }) }))}
            className="px-3 py-1.5 text-xs rounded-lg bg-rose-600 text-white"
          >
            Tolak pembayaran ini
          </button>
        </div>
      )}

      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
