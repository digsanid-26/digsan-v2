'use client';

import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { Lock } from 'lucide-react';

export default function InvestIndexPage() {
  const { data, loading } = useApi<{ slug: string; title: string }[]>('/invest/pages');

  return (
    <div className="max-w-2xl mx-auto py-10 px-4 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Penyertaan Bagi-Hasil</h1>
        <p className="text-sm text-slate-500 dark:text-white/50 mt-1">Penawaran penyertaan bagi-hasil kekeluargaan yang dibuka khusus untuk akun Anda — lewat jalur koperasi, bukan investasi saham.</p>
      </div>
      {loading && <p className="text-sm text-slate-400">Memuat…</p>}
      {data && data.length === 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 p-8 text-center">
          <Lock size={28} className="mx-auto text-slate-300 dark:text-white/20" />
          <Link href="/koperasi" className="inline-block mt-4 rounded-xl bg-emerald-600 text-white px-5 py-2 text-sm font-medium hover:bg-emerald-700">Lihat jalur anggota koperasi</Link>
          <p className="mt-3 text-sm text-slate-500 dark:text-white/50">Belum ada penawaran penyertaan yang bisa Anda akses. Penyertaan berjalan lewat jalur anggota koperasi — mulai dari sana.</p>
        </div>
      )}
      <div className="space-y-3">
        {(data ?? []).map((p) => (
          <Link key={p.slug} href={`/invest/${p.slug}`} className="block rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-5 hover:border-blue-400/50 transition-colors">
            <p className="font-semibold text-slate-900 dark:text-white">{p.title}</p>
            <p className="text-xs text-slate-400 dark:text-white/40 mt-1">/invest/{p.slug}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
