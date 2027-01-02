'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import GraphFamilyCanvas from './GraphFamilyCanvas';
import { DEMO_FAMILY_VIEW } from './demoFamilyView';

/**
 * Dummy silsilah beranda & dasbor — digambar dengan kanvas graf yang sama
 * seperti halaman keluarga sungguhan (/family/[slug]), memakai data statis
 * keluarga demo (demoFamilyView.ts). Interaktif penuh di sisi klien: seret,
 * zum, dan gelembung cabang ↑↔↓+ bekerja tanpa API. Mengklik orang membuka
 * demo publik yang sesungguhnya di /family/family-demo.
 */
export default function FamilyTreeVisual({ compact = false }: { compact?: boolean } = {}) {
  const router = useRouter();

  const canvas = (
    <GraphFamilyCanvas
      view={DEMO_FAMILY_VIEW}
      onPersonClick={() => router.push('/family/family-demo')}
      className="w-full h-full"
      hideChrome={compact}
    />
  );

  if (compact) {
    return (
      <div className="relative w-full h-full rounded-lg overflow-hidden" style={{ background: '#0a0a1a' }}>
        {canvas}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center w-full max-w-3xl">
      <div
        className="relative w-full rounded-2xl overflow-hidden border border-white/10"
        style={{ background: '#0a0a1a', height: 'min(520px, 70vh)' }}
      >
        {canvas}
      </div>
      <p className="text-white/50 text-xs sm:text-sm mt-3 text-center px-4">
        Contoh interaktif — seret untuk menggeser, klik gelembung ↑↔↓+ untuk membuka cabang keluarga.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 mt-3">
        <Link
          href="/family/family-demo"
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
        >
          Jelajahi keluarga demo lengkap
        </Link>
        <Link
          href="/register"
          className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium border border-white/15 transition-colors"
        >
          Mulai silsilah Anda
        </Link>
      </div>
    </div>
  );
}
