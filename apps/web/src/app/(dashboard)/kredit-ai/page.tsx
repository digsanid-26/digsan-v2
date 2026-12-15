'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { Coins, ArrowRightLeft, ShieldCheck, ShieldOff, Loader2, Sparkles } from 'lucide-react';

type HistoryRow = {
  id: string; amount: number; kind: string; taskKey: string | null;
  expiresAt: string | null; createdAt: string;
};
type Wallet = {
  balance: number;
  history: HistoryRow[];
  exchange: { pointsPerCredit: number; dailyLimit: number; monthlyLimit: number };
  quota: { monthlyCredits: number };
};
type MemberTask = {
  taskKey: string; creditsNeeded: number; balance: number; sufficient: boolean;
  consented: boolean; audience: string; modality: string;
};

const KIND_LABEL: Record<string, string> = {
  quota_grant: 'Kuota bulanan',
  quota_expire: 'Kuota hangus',
  exchange: 'Tukar poin',
  reserve: 'Pemakaian',
  settle: 'Pengembalian selisih',
  refund: 'Pengembalian penuh',
  admin_adjust: 'Penyesuaian admin',
};

// Tugas anggota yang tersedia saat ini — diperluas di Tahap 4.
const MEMBER_TASKS = [
  { key: 'member.bio.write', label: 'Bantu tulis bio profil', desc: 'AI merapikan bio Anda dengan Bahasa Indonesia yang hangat.' },
];

export default function KreditAiPage() {
  const { request } = useAuthApi();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [error, setError] = useState('');
  const [points, setPoints] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [tasks, setTasks] = useState<Record<string, MemberTask>>({});
  const [busyConsent, setBusyConsent] = useState('');

  const load = useCallback(async () => {
    try {
      const w = await request('/ai/wallet');
      setWallet((w as { data?: Wallet }).data ?? (w as Wallet));
    } catch (e) { setError((e as Error).message); }
  }, [request]);

  const loadEstimates = useCallback(async () => {
    const out: Record<string, MemberTask> = {};
    for (const t of MEMBER_TASKS) {
      try {
        const r = await request(`/ai/estimate/${t.key}`);
        out[t.key] = ((r as { data?: MemberTask }).data ?? r) as MemberTask;
      } catch { /* tugas belum aktif */ }
    }
    setTasks(out);
  }, [request]);

  useEffect(() => { load(); loadEstimates(); }, [load, loadEstimates]);

  const doExchange = async () => {
    const p = parseInt(points, 10);
    if (!p || busy) return;
    setBusy(true); setError(''); setMsg('');
    try {
      const r = await request('/ai/wallet/exchange', { method: 'POST', body: JSON.stringify({ points: p }) });
      const d = (r as { data?: { credits: number } }).data ?? (r as { credits: number });
      setMsg(`${d.credits} Kredit AI ditambahkan ke dompet Anda.`);
      setPoints('');
      await load(); await loadEstimates();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const toggleConsent = async (taskKey: string, consented: boolean) => {
    if (busyConsent) return;
    setBusyConsent(taskKey); setError('');
    try {
      if (consented) await request(`/ai/consent/${taskKey}`, { method: 'DELETE' });
      else await request('/ai/consent', { method: 'POST', body: JSON.stringify({ taskKey }) });
      await loadEstimates();
    } catch (e) { setError((e as Error).message); } finally { setBusyConsent(''); }
  };

  const card = 'rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-white/5';
  const input = 'rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/10 dark:bg-black/20 dark:text-white';

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Dompet Kredit AI</h1>
        <p className="text-sm text-slate-500 dark:text-white/50">
          Kredit AI dipakai untuk fitur pintar seperti penulisan bio dan foto keluarga.
          Satu arah — kredit tidak bisa ditukar kembali menjadi poin atau uang.
        </p>
      </div>

      {error && <div className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</div>}
      {msg && <div className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{msg}</div>}

      {/* Saldo */}
      <div className={card + ' flex items-center gap-4'}>
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-500/20">
          <Coins className="text-amber-600 dark:text-amber-300" size={22} />
        </div>
        <div>
          <p className="text-3xl font-bold text-slate-900 dark:text-white">{wallet ? wallet.balance : '…'} <span className="text-base font-medium text-slate-500">kredit</span></p>
          <p className="text-xs text-slate-500 dark:text-white/50">
            {wallet?.quota.monthlyCredits ? `Kuota gratis ${wallet.quota.monthlyCredits} kredit/bulan (hangus akhir bulan) · ` : ''}
            Kredit hasil tukar berlaku 12 bulan
          </p>
        </div>
      </div>

      {/* Tukar poin */}
      <div className={card}>
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><ArrowRightLeft size={15} /> Tukar poin menjadi kredit</h2>
        {wallet && wallet.exchange.pointsPerCredit > 0 ? (
          <>
            <p className="mb-3 text-xs text-slate-500 dark:text-white/50">
              Kurs: {wallet.exchange.pointsPerCredit} poin = 1 kredit · batas {wallet.exchange.dailyLimit} kredit/hari, {wallet.exchange.monthlyLimit} kredit/bulan.
              Hanya poin yang dapat ditukar — poin Ibadah tidak pernah ikut.
            </p>
            <div className="flex items-center gap-2">
              <input value={points} onChange={(e) => setPoints(e.target.value.replace(/\D/g, ''))} placeholder={`kelipatan ${wallet.exchange.pointsPerCredit}`} className={input + ' w-44'} />
              <button onClick={doExchange} disabled={busy || !points} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                {busy && <Loader2 size={13} className="animate-spin" />} Tukar
              </button>
              {points && wallet.exchange.pointsPerCredit > 0 && parseInt(points, 10) >= wallet.exchange.pointsPerCredit && (
                <span className="text-xs text-slate-500">= {Math.floor(parseInt(points, 10) / wallet.exchange.pointsPerCredit)} kredit</span>
              )}
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-500 dark:text-white/50">Penukaran belum dibuka — pengelola belum menetapkan kurs.</p>
        )}
      </div>

      {/* Fitur + persetujuan + estimasi biaya */}
      <div className={card}>
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><Sparkles size={15} /> Fitur AI untuk Anda</h2>
        <p className="mb-3 text-xs text-slate-500 dark:text-white/50">
          Perkiraan biaya selalu ditampilkan sebelum Anda memakai fitur. Data Anda diproses penyedia AI
          pihak ketiga (mode tanpa penyimpanan) — berikan persetujuan per fitur, bisa dicabut kapan saja.
        </p>
        <div className="space-y-3">
          {MEMBER_TASKS.map((t) => {
            const est = tasks[t.key];
            return (
              <div key={t.key} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 p-3 dark:border-white/5">
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-white">{t.label}</p>
                  <p className="text-xs text-slate-500 dark:text-white/50">{t.desc}</p>
                  {est && (
                    <p className="mt-1 text-xs text-amber-600 dark:text-amber-300">
                      Perkiraan {est.creditsNeeded} kredit/pemakaian{!est.sufficient && ' — saldo tidak cukup'}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => toggleConsent(t.key, Boolean(est?.consented))}
                  disabled={busyConsent === t.key || !est}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${est?.consented ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-white/70' : 'bg-emerald-600 text-white'}`}
                >
                  {busyConsent === t.key ? <Loader2 size={12} className="animate-spin" /> : est?.consented ? <ShieldOff size={12} /> : <ShieldCheck size={12} />}
                  {est?.consented ? 'Cabut persetujuan' : 'Setujui pemrosesan'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Riwayat */}
      <div className={card}>
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Riwayat</h2>
        {!wallet || wallet.history.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-white/50">Belum ada transaksi.</p>
        ) : (
          <table className="w-full text-xs">
            <thead><tr className="text-left text-slate-500 dark:text-white/40"><th className="pb-1 pr-3">Jenis</th><th className="pb-1 pr-3">Jumlah</th><th className="pb-1 pr-3">Tugas</th><th className="pb-1">Waktu</th></tr></thead>
            <tbody>
              {wallet.history.map((h) => (
                <tr key={h.id} className="border-t border-slate-100 dark:border-white/5">
                  <td className="py-1.5 pr-3">{KIND_LABEL[h.kind] ?? h.kind}</td>
                  <td className={`py-1.5 pr-3 font-mono font-medium ${h.amount >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>{h.amount >= 0 ? '+' : ''}{h.amount}</td>
                  <td className="py-1.5 pr-3 font-mono text-slate-400">{h.taskKey ?? '—'}</td>
                  <td className="py-1.5 text-slate-500">{new Date(h.createdAt).toLocaleString('id-ID')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
