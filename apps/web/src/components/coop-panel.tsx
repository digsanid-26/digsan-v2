'use client';

/**
 * KP-14 — Panel pengurus di /koperasi: persetujuan menunggu, tunggakan wajib,
 * agenda RAT, laporan per anak usaha, saldo pembukuan, dan ekspor CSV untuk
 * akuntan/konsultan. Semua angka dihitung langsung dari buku oleh server.
 */
import { useEffect, useState } from 'react';
import { ClipboardList, Download, Users } from 'lucide-react';
import { authedFetch } from '@/lib/session';

type Dashboard = {
  bulanIni: string;
  menungguPersetujuan: number;
  entriMenunggu: number;
  jumlahAnggotaAktif: number;
  tunggakanWajib: { count: number; members: Array<{ memberId: string; memberNo: string | null; name: string }> };
  agenda: Array<{ id: string; title: string; kind: string; scheduledAt: string; status: string }>;
  perUnit: Array<{
    id: string; name: string; status: string; penyertaanAktif: number;
    laporanTerakhir: Array<{ period: string; amount: number }>;
  }>;
  saldoSimpanan: Record<string, number>;
};

type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;
const rp = (n: number | string) => `Rp ${Number(n).toLocaleString('id-ID')}`;
const tgl = (s: string) => new Date(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

export default function CoopPanel({ request }: { request: RequestFn }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [isPengurus, setIsPengurus] = useState(false);

  useEffect(() => {
    request<Dashboard>('/coop/pengurus/dashboard')
      .then((d) => { setData(d); setIsPengurus(true); })
      .catch(() => setIsPengurus(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!isPengurus || !data) return null;

  const unduh = async (path: string, nama: string) => {
    try {
    // unduh lewat fetch ber-autentikasi lalu blob — tautan langsung tidak membawa sesi.
    // CSV adalah teks mentah (bukan amplop JSON), jadi baca sebagai text.
    const res = await authedFetch(path, { headers: { accept: 'text/csv' } });
    if (!res.ok) throw new Error(`Unduhan gagal (HTTP ${res.status}).`);
    const blob = new Blob([await res.text()], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nama; a.click();
    URL.revokeObjectURL(url);
    } catch { /* unduhan gagal — pengguna mencoba lagi */ }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <ClipboardList className="h-5 w-5 text-indigo-600" /> Panel Pengurus
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Angka dihitung langsung dari buku — bukan ringkasan terpisah yang bisa menyimpang.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button onClick={() => unduh('/coop/pengurus/export/savings.csv', 'simpanan-koperasi.csv')}
            className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="h-3.5 w-3.5" /> Simpanan CSV
          </button>
          <button onClick={() => unduh('/coop/pengurus/export/distributions.csv', 'distribusi-koperasi.csv')}
            className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="h-3.5 w-3.5" /> Distribusi CSV
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="text-2xl font-bold text-slate-900">{data.menungguPersetujuan}</div>
          <div className="text-xs text-slate-500">permohonan menunggu persetujuan</div>
        </div>
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="text-2xl font-bold text-slate-900">{data.entriMenunggu}</div>
          <div className="text-xs text-slate-500">entri menunggu konfirmasi bendahara</div>
        </div>
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="text-2xl font-bold text-slate-900">{data.jumlahAnggotaAktif}</div>
          <div className="text-xs text-slate-500">anggota aktif</div>
        </div>
        <div className={`rounded-lg border p-3 ${data.tunggakanWajib.count > 0 ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
          <div className="text-2xl font-bold text-slate-900">{data.tunggakanWajib.count}</div>
          <div className="text-xs text-slate-500">belum setor wajib {data.bulanIni}</div>
        </div>
      </div>

      {data.tunggakanWajib.members.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3">
          <div className="flex items-center gap-1 text-sm font-medium text-amber-900">
            <Users className="h-4 w-4" /> Tunggakan wajib bulan ini
          </div>
          <ul className="mt-1 space-y-0.5 text-xs text-amber-800">
            {data.tunggakanWajib.members.map((m) => (
              <li key={m.memberId}>{m.name} <span className="text-amber-600">({m.memberNo ?? '—'})</span></li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Agenda rapat</h3>
          {data.agenda.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">Belum ada rapat terjadwal.</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {data.agenda.map((m) => (
                <li key={m.id} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <span className="font-medium text-slate-800">{m.title}</span>
                  <span className="ml-2 text-xs text-slate-500">{m.kind} — {tgl(m.scheduledAt)} — {m.status.toLowerCase()}</span>
                </li>
              ))}
            </ul>
          )}

          <h3 className="mt-4 text-sm font-semibold text-slate-800">Saldo pembukuan simpanan</h3>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {(['POKOK', 'WAJIB', 'SUKARELA'] as const).map((k) => (
              <div key={k} className="rounded-lg border border-slate-200 p-2 text-center">
                <div className="text-sm font-bold text-slate-900">{rp(data.saldoSimpanan[k] ?? 0)}</div>
                <div className="text-xs text-slate-500">{k.toLowerCase()}</div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-slate-800">Laporan per anak usaha</h3>
          {data.perUnit.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">Belum ada anak usaha terdaftar.</p>
          ) : (
            <ul className="mt-1 space-y-2">
              {data.perUnit.map((u) => (
                <li key={u.id} className="rounded-lg border border-slate-200 px-3 py-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-medium text-slate-800">{u.name}</span>
                    <span className="text-xs text-slate-500">penyertaan aktif {rp(u.penyertaanAktif)}</span>
                  </div>
                  {u.laporanTerakhir.length > 0 ? (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {u.laporanTerakhir.map((l) => (
                        <span key={l.period} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                          {l.period}: {rp(l.amount)}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-1 text-xs text-slate-400">belum ada laporan hasil</div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
