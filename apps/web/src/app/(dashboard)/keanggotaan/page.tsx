'use client';

import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { authedJson } from '@/lib/session';
import {
  BadgeCheck, Crown, Users, Star, ShieldCheck, Copy, Check,
  ChevronRight, FileText, GraduationCap, IdCard, Gift,
} from 'lucide-react';

const TIER_STYLE: Record<string, { gradient: string; icon: any; label: string }> = {
  GENERAL: { gradient: 'from-slate-500 to-slate-600', icon: Users, label: 'Anggota' },
  AGEN: { gradient: 'from-emerald-500 to-teal-600', icon: BadgeCheck, label: 'Agen Digsan' },
  SUPERAGEN: { gradient: 'from-violet-500 to-purple-600', icon: Crown, label: 'Superagen' },
  FAMILY: { gradient: 'from-amber-500 to-orange-600', icon: Star, label: 'Digsan Family' },
};

export default function KeanggotaanPage() {
  const { data: me, refetch: refetchMe } = useApi<any>('/membership/me');
  const { data: tiers } = useApi<any[]>('/membership/tiers');
  const { data: agent, refetch: refetchAgent } = useApi<any>('/membership/agent/status');
  const { data: referral, refetch: refetchRef } = useApi<any>(
    me?.capabilities?.includes('referral.link') ? '/membership/referral' : '',
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = async (key: string, fn: () => Promise<any>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await Promise.all([refetchMe(), refetchAgent(), refetchRef()]);
    } catch (e: any) {
      setError(e.message || 'Terjadi kesalahan');
    } finally {
      setBusy(null);
    }
  };

  const copyLink = async (link: string) => {
    await navigator.clipboard.writeText(link).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const myStyle = TIER_STYLE[me?.tierKey ?? 'GENERAL'] ?? TIER_STYLE.GENERAL;
  const MyIcon = myStyle.icon;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Keanggotaan</h1>
        <p className="text-slate-500 dark:text-white/50 mt-1">
          Status tier, jalur kemitraan, dan tautan referal Anda
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Status saya */}
      <div className={`bg-gradient-to-r ${myStyle.gradient} rounded-xl p-6 text-white`}>
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-lg bg-white/20 flex items-center justify-center">
            <MyIcon size={24} />
          </div>
          <div className="flex-1">
            <p className="text-sm opacity-90">Tier Anda</p>
            <p className="text-2xl font-bold">{myStyle.label}</p>
          </div>
          {me?.status === 'GRACE' && (
            <span className="text-xs bg-white/20 rounded-full px-3 py-1">Masa tenggang</span>
          )}
        </div>
        {me?.expiresAt && (
          <p className="text-sm mt-3 opacity-90">
            Berlaku sampai {new Date(me.expiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        )}
        <p className="text-xs mt-2 opacity-75">
          Silsilah keluarga Anda tidak pernah dibatasi tier — yang berubah hanya fasilitas kemitraan.
        </p>
      </div>

      {/* Jalur Agen — hanya bila belum AGEN+ */}
      {agent && !agent.activated && me?.tierKey === 'GENERAL' && (
        <section className="bg-white dark:bg-white/[0.03] rounded-xl border border-slate-200 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck size={20} className="text-emerald-500" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Menjadi Agen Digsan</h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-white/60">
            Agen membantu keluarga lain membangun silsilah — gratis, tanpa membeli posisi.
            Tiga langkah, dan Anda aktif begitu identitas terverifikasi.
          </p>

          <ol className="space-y-3">
            {/* Langkah 1: kode etik */}
            <li className="flex items-start gap-3">
              <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                agent.steps.ethics ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-white/60'
              }`}>
                {agent.steps.ethics ? <Check size={14} /> : '1'}
              </span>
              <div className="flex-1">
                <p className="font-medium text-slate-900 dark:text-white flex items-center gap-2">
                  <FileText size={15} /> Setujui kode etik Agen
                </p>
                <p className="text-xs text-slate-500 dark:text-white/50 mt-0.5">
                  Tidak menjanjikan kekayaan, tidak merekrut dengan tekanan, komisi hanya dari pendapatan nyata.
                </p>
                {!agent.steps.ethics && (
                  <button
                    disabled={busy === 'ethics'}
                    onClick={() => act('ethics', () => authedJson('/membership/agent/ethics', { method: 'POST' }))}
                    className="mt-2 text-sm px-4 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {busy === 'ethics' ? 'Memproses…' : 'Saya menyetujui kode etik'}
                  </button>
                )}
              </div>
            </li>

            {/* Langkah 2: onboarding */}
            <li className="flex items-start gap-3">
              <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                agent.steps.onboarding ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-white/60'
              }`}>
                {agent.steps.onboarding ? <Check size={14} /> : '2'}
              </span>
              <div className="flex-1">
                <p className="font-medium text-slate-900 dark:text-white flex items-center gap-2">
                  <GraduationCap size={15} /> Selesaikan modul onboarding singkat
                </p>
                <p className="text-xs text-slate-500 dark:text-white/50 mt-0.5">
                  Cara membantu keluarga baru: early access, undangan, dan etika pendampingan (± 5 menit).
                </p>
                {agent.steps.ethics && !agent.steps.onboarding && (
                  <button
                    disabled={busy === 'onboarding'}
                    onClick={() => act('onboarding', () => authedJson('/membership/agent/onboarding', { method: 'POST' }))}
                    className="mt-2 text-sm px-4 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {busy === 'onboarding' ? 'Memproses…' : 'Saya telah membaca & memahami modul'}
                  </button>
                )}
              </div>
            </li>

            {/* Langkah 3: verifikasi */}
            <li className="flex items-start gap-3">
              <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                agent.steps.identityVerified ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-white/60'
              }`}>
                {agent.steps.identityVerified ? <Check size={14} /> : '3'}
              </span>
              <div className="flex-1">
                <p className="font-medium text-slate-900 dark:text-white flex items-center gap-2">
                  <IdCard size={15} /> Verifikasi identitas
                </p>
                <p className="text-xs text-slate-500 dark:text-white/50 mt-0.5">
                  KTP + swafoto, ditinjau admin. Berkas terenkripsi dan dimusnahkan bila ditolak.
                </p>
                {!agent.steps.identityVerified && agent.steps.onboarding && (
                  <a
                    href="/settings/verifikasi"
                    className="mt-2 inline-flex items-center gap-1 text-sm px-4 py-1.5 rounded-lg bg-slate-700 text-white hover:bg-slate-600 dark:bg-white/10 dark:hover:bg-white/20"
                  >
                    Mulai verifikasi <ChevronRight size={14} />
                  </a>
                )}
              </div>
            </li>
          </ol>
        </section>
      )}

      {/* Referal — untuk pemegang kapabilitas */}
      {referral && (
        <section className="bg-white dark:bg-white/[0.03] rounded-xl border border-slate-200 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Gift size={20} className="text-violet-500" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Tautan referal Anda</h2>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-sm bg-slate-100 dark:bg-white/5 rounded-lg px-3 py-2 truncate text-slate-700 dark:text-white/80">
              {referral.link}
            </code>
            <button
              onClick={() => copyLink(referral.link)}
              className="shrink-0 p-2 rounded-lg bg-violet-600 text-white hover:bg-violet-500"
              title="Salin tautan"
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-slate-50 dark:bg-white/5 py-3">
              <p className="text-2xl font-bold text-slate-900 dark:text-white">{referral.stats?.total ?? 0}</p>
              <p className="text-xs text-slate-500 dark:text-white/50">Tereferal</p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-white/5 py-3">
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{referral.stats?.qualified ?? 0}</p>
              <p className="text-xs text-slate-500 dark:text-white/50">Aktif 30 hari</p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-white/5 py-3">
              <p className="text-2xl font-bold text-slate-900 dark:text-white">{referral.stats?.pendingReview ?? 0}</p>
              <p className="text-xs text-slate-500 dark:text-white/50">Ditandai sistem</p>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-white/40">
            Komisi hanya berasal dari pendapatan nyata platform — tidak pernah dari biaya pendaftaran anggota baru.
          </p>
        </section>
      )}

      {/* Perbandingan tier */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Perbandingan tier</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {(tiers ?? []).map((t: any) => {
            const style = TIER_STYLE[t.key] ?? TIER_STYLE.GENERAL;
            const Icon = style.icon;
            const isMine = me?.tierKey === t.key;
            const benefits: string[] = Array.isArray(t.benefits) ? t.benefits : [];
            return (
              <div
                key={t.key}
                className={`rounded-xl border p-5 space-y-3 ${
                  isMine
                    ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-500/5'
                    : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className={`w-9 h-9 rounded-lg bg-gradient-to-br ${style.gradient} text-white flex items-center justify-center`}>
                    <Icon size={18} />
                  </span>
                  <div className="flex-1">
                    <p className="font-semibold text-slate-900 dark:text-white">{t.name}</p>
                    <p className="text-xs text-slate-500 dark:text-white/50">
                      {t.priceMonthly ? `Rp ${t.priceMonthly.toLocaleString('id-ID')}/bulan` : t.isPaidByDigsan ? 'Dibayar Digsan' : 'Gratis'}
                    </p>
                  </div>
                  {isMine && (
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-500/20 rounded-full px-2 py-0.5">
                      Tier Anda
                    </span>
                  )}
                </div>
                <ul className="space-y-1">
                  {benefits.map((b, i) => (
                    <li key={i} className="text-xs text-slate-600 dark:text-white/60 flex items-start gap-1.5">
                      <Check size={12} className="text-emerald-500 mt-0.5 shrink-0" />
                      {b}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-slate-400 dark:text-white/40">
          Superagen membuka langganan berbayar setelah syarat KPI terpenuhi (Agen ≥ 90 hari + target referal aktif).
          Digsan Family adalah kurasi — bukan pembelian.
        </p>
      </section>
    </div>
  );
}
