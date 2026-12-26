'use client';

/**
 * KP-13 — Pohon Keluarga Usaha. Transparansi hidup dalam bahasa silsilah:
 * KSU Digsan sebagai pusat, Majelis Pelindung sebagai kakek-nenek, pengurus/
 * pengawas sebagai ayah-ibu/kakak-adik, kelompok peran sebagai kerabat,
 * unit usaha sebagai anak-anak.
 *
 * Angka nominal hanya tampil bila server memutuskan penonton berhak —
 * komponen ini sengaja tidak tahu apa pun tentang hak; ia hanya menggambar.
 */
import { useEffect, useState } from 'react';
import { Network } from 'lucide-react';

type PohonNode = {
  id: string; kind: 'pelindung' | 'pengurus' | 'pengawas' | 'grup' | 'pusat' | 'pekerja' | 'unit';
  label: string; sublabel?: string; count?: number;
  nominal?: Record<string, number>;
  children?: PohonNode[];
};

type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;
const rp = (n: number | string) => `Rp ${Number(n).toLocaleString('id-ID')}`;

const WARNA: Record<string, string> = {
  pusat: 'border-emerald-600 bg-emerald-50',
  pelindung: 'border-violet-400 bg-violet-50',
  pengurus: 'border-amber-500 bg-amber-50',
  pengawas: 'border-sky-500 bg-sky-50',
  grup: 'border-slate-300 bg-white',
  unit: 'border-teal-500 bg-teal-50',
  pekerja: 'border-slate-300 bg-white',
};

function Kartu({ node }: { node: PohonNode }) {
  return (
    <div className={`inline-block rounded-xl border-2 px-4 py-3 text-center shadow-sm ${WARNA[node.kind] ?? WARNA.grup}`}>
      <div className="text-sm font-semibold text-slate-900">{node.label}</div>
      {node.sublabel && <div className="mt-0.5 max-w-52 text-xs text-slate-500">{node.sublabel}</div>}
      {typeof node.count === 'number' && node.count > 0 && (
        <div className="mt-1 text-xs font-medium text-slate-600">{node.count} orang</div>
      )}
      {node.nominal && (
        <div className="mt-2 space-y-0.5 border-t border-slate-200 pt-2 text-xs text-slate-700">
          {'totalSimpanan' in node.nominal && <div>Simpanan anggota: <strong>{rp(node.nominal.totalSimpanan)}</strong></div>}
          {'totalPenyertaan' in node.nominal && <div>Penyertaan aktif: <strong>{rp(node.nominal.totalPenyertaan)}</strong></div>}
          {'shuTahunBerjalan' in node.nominal && <div>SHU tahun berjalan: <strong>{rp(node.nominal.shuTahunBerjalan)}</strong></div>}
        </div>
      )}
    </div>
  );
}

export default function CoopPohon({ request }: { request: RequestFn }) {
  const [pohon, setPohon] = useState<PohonNode | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    request<PohonNode>('/coop/pohon')
      .then(setPohon)
      .catch((e) => setErr(e instanceof Error ? e.message : 'Gagal memuat pohon.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (err) return null;
  if (!pohon) {
    return <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">Memuat pohon keluarga usaha…</div>;
  }

  const atas = (pohon.children ?? []).filter((c) => c.kind === 'pelindung');
  const tengah = (pohon.children ?? []).filter((c) => ['pengurus', 'pengawas'].includes(c.kind));
  const grup = (pohon.children ?? []).filter((c) => c.kind === 'grup');
  const anak = (pohon.children ?? []).filter((c) => c.kind === 'unit');

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <Network className="h-5 w-5 text-emerald-600" /> Pohon Keluarga Usaha
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Struktur hidup yang dihitung dari register — bukan gambar tempelan.
        Angka nominal hanya tampil bagi pengurus, pengawas, dan admin.
      </p>

      <div className="mt-5 flex flex-col items-center gap-1 overflow-x-auto pb-2">
        {/* kakek-nenek di puncak */}
        {atas.map((n) => <Kartu key={n.id} node={n} />)}
        {atas.length > 0 && <div className="h-4 w-px bg-slate-300" />}

        {/* ayah-ibu & kakak-adik mengapit pusat */}
        <div className="flex items-center gap-4">
          {tengah.filter((n) => n.kind === 'pengurus').map((n) => <Kartu key={n.id} node={n} />)}
          <div className="h-px w-4 bg-slate-300" />
          <Kartu node={pohon} />
          <div className="h-px w-4 bg-slate-300" />
          {tengah.filter((n) => n.kind === 'pengawas').map((n) => <Kartu key={n.id} node={n} />)}
        </div>

        {/* kerabat kelompok peran */}
        {grup.length > 0 && (
          <>
            <div className="h-4 w-px bg-slate-300" />
            <div className="flex flex-wrap justify-center gap-3">
              {grup.map((n) => <Kartu key={n.id} node={n} />)}
            </div>
          </>
        )}

        {/* anak-anak usaha */}
        {anak.length > 0 && (
          <>
            <div className="h-4 w-px bg-slate-300" />
            <div className="text-xs uppercase tracking-wide text-slate-400">anak-anak usaha</div>
            <div className="flex flex-wrap justify-center gap-3">
              {anak.map((n) => <Kartu key={n.id} node={n} />)}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
