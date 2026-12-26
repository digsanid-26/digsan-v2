'use client';

/**
 * KP-13 — Pohon Keluarga Usaha versi PUBLIK (/pohon-usaha).
 * Struktur saja: tanpa nominal rupiah, tanpa nama orang — transparansi
 * yang tetap menjaga privasi anggota. Data dilayani endpoint publik server.
 */
import { useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

type PohonNode = {
  id: string; kind: string; label: string; sublabel?: string; count?: number;
  children?: PohonNode[];
};

const WARNA: Record<string, string> = {
  pusat: 'border-emerald-600 bg-emerald-50',
  pelindung: 'border-violet-400 bg-violet-50',
  pengurus: 'border-amber-500 bg-amber-50',
  pengawas: 'border-sky-500 bg-sky-50',
  grup: 'border-slate-300 bg-white',
  unit: 'border-teal-500 bg-teal-50',
};

function Kartu({ node }: { node: PohonNode }) {
  return (
    <div className={`inline-block rounded-xl border-2 px-4 py-3 text-center shadow-sm ${WARNA[node.kind] ?? WARNA.grup}`}>
      <div className="text-sm font-semibold text-slate-900">{node.label}</div>
      {node.sublabel && <div className="mt-0.5 max-w-52 text-xs text-slate-500">{node.sublabel}</div>}
      {typeof node.count === 'number' && node.count > 0 && (
        <div className="mt-1 text-xs font-medium text-slate-600">{node.count} orang</div>
      )}
    </div>
  );
}

export default function PohonUsahaPublikPage() {
  const [pohon, setPohon] = useState<PohonNode | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/public/coop/pohon`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => setPohon((d?.data ?? d) as PohonNode))
      .catch(() => setErr(true));
  }, []);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-bold text-slate-900">Pohon Keluarga Usaha — KSU Digsan</h1>
      <p className="mt-2 text-sm text-slate-600">
        Transparansi struktur koperasi dalam bahasa silsilah. Halaman publik ini sengaja
        tidak memuat nominal rupiah maupun nama perorangan — privasi anggota dijaga,
        struktur tetap terbuka.
      </p>

      {err && <p className="mt-6 text-sm text-slate-500">Pohon keluarga usaha belum dapat dimuat.</p>}
      {!pohon && !err && <p className="mt-6 text-sm text-slate-500">Memuat…</p>}

      {pohon && (
        <div className="mt-8 flex flex-col items-center gap-1 overflow-x-auto pb-4">
          {(pohon.children ?? []).filter((c) => c.kind === 'pelindung').map((n) => <Kartu key={n.id} node={n} />)}
          <div className="h-4 w-px bg-slate-300" />
          <div className="flex items-center gap-4">
            {(pohon.children ?? []).filter((c) => c.kind === 'pengurus').map((n) => <Kartu key={n.id} node={n} />)}
            <div className="h-px w-4 bg-slate-300" />
            <Kartu node={pohon} />
            <div className="h-px w-4 bg-slate-300" />
            {(pohon.children ?? []).filter((c) => c.kind === 'pengawas').map((n) => <Kartu key={n.id} node={n} />)}
          </div>
          <div className="h-4 w-px bg-slate-300" />
          <div className="flex flex-wrap justify-center gap-3">
            {(pohon.children ?? []).filter((c) => c.kind === 'grup').map((n) => <Kartu key={n.id} node={n} />)}
          </div>
          {(pohon.children ?? []).some((c) => c.kind === 'unit') && (
            <>
              <div className="h-4 w-px bg-slate-300" />
              <div className="text-xs uppercase tracking-wide text-slate-400">anak-anak usaha</div>
              <div className="flex flex-wrap justify-center gap-3">
                {(pohon.children ?? []).filter((c) => c.kind === 'unit').map((n) => <Kartu key={n.id} node={n} />)}
              </div>
            </>
          )}
        </div>
      )}
    </main>
  );
}
