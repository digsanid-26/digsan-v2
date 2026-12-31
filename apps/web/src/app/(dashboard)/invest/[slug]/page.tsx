'use client';

import { use } from 'react';
import { useApi } from '@/lib/hooks';
import { AlertTriangle } from 'lucide-react';
import { InvestSections, type InvestPayload } from '../sections';

/* INV-06 — investor-facing page. Rendering lives in ../sections.tsx, shared
   with the admin preview tab so both can never diverge. */

export default function InvestDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data, loading, error } = useApi<InvestPayload>(`/invest/${slug}`);

  if (loading) return <div className="max-w-3xl mx-auto py-16 px-4 text-sm text-slate-400">Memuat…</div>;
  if (error || !data) return (
    <div className="max-w-3xl mx-auto py-16 px-4 text-center">
      <AlertTriangle className="mx-auto text-slate-300 dark:text-white/20" size={32} />
      <p className="mt-3 text-sm text-slate-500 dark:text-white/50">Halaman tidak ditemukan atau Anda tidak memiliki akses.</p>
    </div>
  );

  return (
    <div className="max-w-3xl mx-auto py-10 px-4 space-y-6">
      <div>
        <p className="text-xs text-slate-400 dark:text-white/40 uppercase tracking-wide">Penawaran penyertaan — khusus penerima</p>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{data.title}</h1>
      </div>
      <InvestSections data={data} />
    </div>
  );
}
