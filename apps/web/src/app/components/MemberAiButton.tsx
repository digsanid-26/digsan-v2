'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthApi } from '@/lib/hooks';
import { Sparkles, Loader2, ShieldCheck } from 'lucide-react';

type Estimate = {
  creditsNeeded: number; balance: number; sufficient: boolean; consented: boolean;
};

/**
 * Tombol AI untuk anggota (Tahap 4). Mengurus seluruh gerbang sesuai aturan:
 * perkiraan biaya tampil SEBELUM tombol → persetujuan PDP per fitur → kredit
 * dicadangkan/dipotong server-side → gagal kembali penuh.
 */
export default function MemberAiButton({
  taskKey, label, vars, instruction, onResult, disabled, className = '',
}: {
  taskKey: string;
  label: string;
  vars: () => Record<string, unknown>;
  instruction?: string;
  onResult: (text: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { request } = useAuthApi();
  const [est, setEst] = useState<Estimate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [askConsent, setAskConsent] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await request(`/ai/estimate/${taskKey}`);
      setEst(((r as { data?: Estimate }).data ?? r) as Estimate);
    } catch { setEst(null); }
  }, [request, taskKey]);

  useEffect(() => { load(); }, [load]);

  const run = async () => {
    if (busy) return;
    if (est && !est.consented) { setAskConsent(true); return; }
    setBusy(true); setError('');
    try {
      const r = await request('/ai/run', {
        method: 'POST',
        body: JSON.stringify({ taskKey, vars: vars(), instruction }),
      });
      const d = (r as { data?: { kind: string; text?: string } }).data ?? (r as { kind: string; text?: string });
      if (d.kind === 'text' && d.text) onResult(d.text);
      load();
    } catch (e) {
      setError((e as Error).message);
      load();
    } finally { setBusy(false); }
  };

  const giveConsent = async () => {
    setBusy(true); setError('');
    try {
      await request('/ai/consent', { method: 'POST', body: JSON.stringify({ taskKey }) });
      setAskConsent(false);
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  if (!est) return null;

  if (!est.sufficient) {
    return (
      <Link href="/kredit-ai" className={`inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 dark:bg-white/10 dark:text-white/60 ${className}`}>
        <Sparkles size={12} /> Kredit kurang (±{est.creditsNeeded}) — isi di dompet
      </Link>
    );
  }

  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <button
        onClick={run}
        disabled={busy || disabled}
        title={`Perkiraan ${est.creditsNeeded} kredit per pemakaian`}
        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50"
      >
        {busy ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
        {busy ? 'AI bekerja…' : `${label} · ±${est.creditsNeeded} kredit`}
      </button>
      {error && <span className="text-[11px] text-rose-500">{error}</span>}

      {askConsent && (
        <span className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setAskConsent(false)}>
          <span className="block w-full max-w-md rounded-xl bg-white p-5 shadow-xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <span className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheck size={16} className="text-emerald-600" /> Persetujuan pemrosesan AI
            </span>
            <span className="mb-4 block text-xs leading-relaxed text-slate-600 dark:text-white/60">
              Fitur ini mengirim data yang Anda isi ke penyedia AI pihak ketiga (OpenRouter) untuk diproses
              <strong> tanpa disimpan atau dipakai melatih model</strong> (mode zero data retention).
              Tidak ada data anggota lain yang dikirim. Anda bisa mencabut persetujuan ini kapan saja
              di halaman dompet Kredit AI.
            </span>
            <span className="flex justify-end gap-2">
              <button onClick={() => setAskConsent(false)} className="rounded-lg px-3 py-1.5 text-xs text-slate-500">Batal</button>
              <button onClick={giveConsent} disabled={busy} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50">
                {busy ? 'Menyimpan…' : 'Saya setuju'}
              </button>
            </span>
          </span>
        </span>
      )}
    </span>
  );
}
