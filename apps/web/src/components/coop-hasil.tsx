'use client';

/**
 * KP-10/11 — SHU & distribusi bagi hasil di /koperasi.
 *
 * Yang tertulis di layar, berlaku di server:
 *  - Satu pembagian SHU per tahun buku, merujuk keputusan RAT.
 *  - Perhitungan dapat direproduksi persis dari snapshot — diaudit siapa pun.
 *  - Distribusi baru tuntas setelah PENERIMA mengonfirmasi — bukan pengurus,
 *    bukan sistem. Uang berpindah di rekening resmi koperasi, di luar aplikasi.
 */
import { useCallback, useEffect, useState } from 'react';
import { Banknote, Calculator, CheckCircle2, PieChart } from 'lucide-react';

type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;
const rp = (n: number | string) => `Rp ${Number(n).toLocaleString('id-ID')}`;

type MyDist = {
  id: string; kind: string; period: string; amount: number;
  unitName: string | null; note: string | null; confirmedAt: string | null; createdAt: string;
};
type ShuRun = {
  id: string; year: number; totalShu: number; distributed: number; note: string | null;
  createdAt: string; recipients: number; confirmedCount: number;
  saya: { amount: number; confirmed: boolean; distributionId: string; note: string | null } | null;
};
type Preview = {
  year: number; totalShu: number;
  alokasi: Record<string, number>;
  distribusi: { memberId: string; jasaModal: number; jasaAnggota: number; total: number }[];
  totalDibagikan: number; totalDitahan: number; sudahAda: boolean;
};

export default function CoopHasil({ request }: { request: RequestFn }) {
  const [mine, setMine] = useState<MyDist[] | null>(null);
  const [shu, setShu] = useState<{ params: Record<string, number>; runs: ShuRun[] } | null>(null);
  const [isPengurus, setIsPengurus] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, s] = await Promise.all([
        request<MyDist[]>('/coop/distributions/mine'),
        request<{ params: Record<string, number>; runs: ShuRun[] }>('/coop/shu'),
      ]);
      setMine(Array.isArray(d) ? d : []);
      setShu(s);
    } catch {
      setMine([]);
    }
    try {
      await request('/coop/pengurus/members');
      setIsPengurus(true);
    } catch { setIsPengurus(false); }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  const flash = (m: string) => { setMsg(m); setErr(''); setTimeout(() => setMsg(''), 6000); };
  const gagal = (e: unknown) => { setErr(e instanceof Error ? e.message : 'Terjadi kesalahan.'); setMsg(''); };

  const confirm = async (id: string) => {
    try {
      await request(`/coop/distributions/${id}/confirm`, { method: 'POST', body: '{}' });
      flash('Penerimaan terkonfirmasi — terima kasih telah membenarkan pembukuan.');
      await load();
    } catch (e) { gagal(e); }
  };

  if ((mine?.length ?? 0) === 0 && (shu?.runs.length ?? 0) === 0 && !isPengurus) return null;

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] p-5 space-y-4">
      <div className="flex items-center gap-2">
        <PieChart size={18} className="text-teal-600" />
        <h2 className="font-semibold text-slate-900 dark:text-white">Hasil &amp; SHU</h2>
      </div>
      <p className="text-xs text-slate-500 dark:text-white/50 leading-relaxed">
        SHU dibagi menurut <strong>jasa</strong> — bukan besar modal semata — dengan rumus yang diputuskan RAT.
        Distribusi adalah pencatatan: dana berpindah di rekening resmi koperasi, dan baru tuntas setelah
        <strong> Anda sendiri</strong> mengonfirmasi penerimaannya.
      </p>

      {msg && <p className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2">{msg}</p>}
      {err && <p className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{err}</p>}

      {/* distribusi saya yang menunggu konfirmasi */}
      {(mine ?? []).filter((d) => !d.confirmedAt).length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3 space-y-2">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Menunggu konfirmasi Anda</p>
          {(mine ?? []).filter((d) => !d.confirmedAt).map((d) => (
            <div key={d.id} className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-white/85">
                  {rp(d.amount)} — {d.kind === 'SHU' ? `SHU ${d.period}` : `bagi hasil ${d.unitName ?? 'unit'} ${d.period}`}
                </p>
                {d.note && <p className="text-[11px] text-slate-500">{d.note}</p>}
              </div>
              <button
                onClick={() => confirm(d.id)}
                className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-amber-600 text-white hover:bg-amber-700"
              >
                <CheckCircle2 size={13} /> Sudah saya terima
              </button>
            </div>
          ))}
        </div>
      )}

      {/* riwayat distribusi */}
      {(mine ?? []).length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Riwayat distribusi saya</p>
          {(mine ?? []).map((d) => (
            <div key={d.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-white/5 last:border-0">
              <span className="text-slate-700 dark:text-white/70">
                {d.kind === 'SHU' ? `SHU ${d.period}` : `Bagi hasil ${d.unitName ?? 'unit'} ${d.period}`}
              </span>
              <span className="flex items-center gap-2">
                <span className="font-medium">{rp(d.amount)}</span>
                {d.confirmedAt
                  ? <span className="text-emerald-600 flex items-center gap-0.5"><CheckCircle2 size={11} /> terkonfirmasi</span>
                  : <span className="text-amber-600">menunggu</span>}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* riwayat pembagian SHU */}
      {(shu?.runs ?? []).length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Pembagian SHU koperasi</p>
          {(shu?.runs ?? []).map((r) => (
            <div key={r.id} className="text-xs py-1.5 border-b border-slate-100 dark:border-white/5 last:border-0">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-800 dark:text-white/80">Tahun buku {r.year}</span>
                <span className="text-slate-500">
                  {rp(r.distributed)} dibagikan kepada {r.recipients} anggota · {r.confirmedCount}/{r.recipients} terkonfirmasi
                </span>
              </div>
              {r.note && <p className="text-[11px] text-slate-400 mt-0.5">{r.note}</p>}
            </div>
          ))}
        </div>
      )}

      {isPengurus && <PengurusShuPanel request={request} params={shu?.params ?? null} onChanged={load} flash={flash} gagal={gagal} />}
    </section>
  );
}

function PengurusShuPanel({ request, params, onChanged, flash, gagal }: {
  request: RequestFn;
  params: Record<string, number> | null;
  onChanged: () => Promise<void>;
  flash: (m: string) => void;
  gagal: (e: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(String(new Date().getFullYear() - 1));
  const [total, setTotal] = useState('');
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState('');
  // laporan hasil unit
  const [units, setUnits] = useState<{ id: string; name: string }[]>([]);
  const [unitId, setUnitId] = useState('');
  const [period, setPeriod] = useState(`${new Date().getFullYear()}-Q${Math.ceil((new Date().getMonth() + 1) / 3)}`);
  const [amount, setAmount] = useState('');
  const [profitNote, setProfitNote] = useState('');

  const doPreview = async () => {
    setBusy('preview');
    try {
      const p = await request<Preview>('/coop/pengurus/shu/preview', {
        method: 'POST', body: JSON.stringify({ year: Number(year), totalShu: Number(total) }),
      });
      setPreview(p);
    } catch (e) { gagal(e); setPreview(null); } finally { setBusy(''); }
  };

  const doDistribute = async () => {
    setBusy('distribute');
    try {
      const r = await request<{ recipients: number; distributed: number }>('/coop/pengurus/shu/distribute', {
        method: 'POST', body: JSON.stringify({ year: Number(year), totalShu: Number(total), note }),
      });
      flash(`SHU tahun buku ${year} terbagi kepada ${r.recipients} anggota (${rp(r.distributed)}) — snapshot perhitungan dibekukan untuk audit.`);
      setPreview(null); setNote('');
      await onChanged();
    } catch (e) { gagal(e); } finally { setBusy(''); }
  };

  const loadUnits = async () => {
    if (units.length) return;
    try {
      const u = await request<{ id: string; name: string }[]>('/coop/units');
      setUnits(Array.isArray(u) ? u : []);
    } catch { /* abaikan */ }
  };

  const doProfitReport = async () => {
    setBusy('profit');
    try {
      const r = await request<{ recipients: number }>(`/coop/pengurus/units/${unitId}/profit-reports`, {
        method: 'POST', body: JSON.stringify({ period, amount: Number(amount), note: profitNote }),
      });
      flash(`Hasil periode ${period} terdistribusi kepada ${r.recipients} penyerta sesuai nisbah akad.`);
      setAmount(''); setProfitNote('');
      await onChanged();
    } catch (e) { gagal(e); } finally { setBusy(''); }
  };

  return (
    <div className="rounded-xl border border-teal-200 dark:border-teal-500/30 p-4 space-y-3">
      <button onClick={() => { setOpen((v) => !v); loadUnits(); }} className="flex items-center gap-2 text-sm font-medium text-teal-700 dark:text-teal-300">
        <Calculator size={15} /> Panel pengurus: SHU &amp; hasil unit {open ? '▾' : '▸'}
      </button>
      {open && (
        <div className="space-y-4 pt-1">
          {params && (
            <p className="text-[11px] text-slate-500 dark:text-white/50">
              Rumus saat ini: cadangan {params.cadangan}% · jasa modal {params.jasaModal}% · jasa anggota {params.jasaAnggota}%
              · pengurus {params.pengurus}% · pendidikan {params.pendidikan}% · sosial {params.sosial}% —
              mengikuti keputusan AD/RAT, bukan hardcode.
            </p>
          )}

          {/* pembagian SHU */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Pembagian SHU tahunan</p>
            <div className="grid grid-cols-2 gap-2">
              <input value={year} onChange={(e) => setYear(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))} placeholder="Tahun buku" className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs" />
              <input value={total} onChange={(e) => setTotal(e.target.value.replace(/[^0-9]/g, ''))} placeholder="SHU yang dibagikan (Rp)" className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs" />
            </div>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Rujukan keputusan RAT (wajib saat membagikan, min. 20 huruf)" className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs" />
            <div className="flex gap-2">
              <button onClick={doPreview} disabled={busy !== '' || !year || !total} className="px-3 py-1.5 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 text-xs disabled:opacity-40">
                {busy === 'preview' ? '…' : 'Pratinjau (tanpa menulis)'}
              </button>
              {preview && !preview.sudahAda && (
                <button onClick={doDistribute} disabled={busy !== '' || note.trim().length < 20} className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs disabled:opacity-40">
                  {busy === 'distribute' ? '…' : 'Bagikan SHU permanen'}
                </button>
              )}
            </div>
            {preview && (
              <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] p-3 space-y-1 text-xs">
                {preview.sudahAda && (
                  <p className="text-rose-600 font-medium">Tahun buku {preview.year} sudah dibagikan — satu pembagian per tahun.</p>
                )}
                <p className="text-slate-600 dark:text-white/60">
                  Alokasi: cadangan {rp(preview.alokasi.cadangan)} · jasa modal {rp(preview.alokasi.jasaModal)} · jasa anggota {rp(preview.alokasi.jasaAnggota)} · dana-dana {rp(preview.alokasi.pengurus + preview.alokasi.pendidikan + preview.alokasi.sosial)}
                </p>
                <p className="font-medium text-slate-800 dark:text-white/80">
                  Dibagikan kepada {preview.distribusi.length} anggota: {rp(preview.totalDibagikan)} — ditahan koperasi {rp(preview.totalDitahan)}
                </p>
                {preview.distribusi.slice(0, 8).map((d) => (
                  <p key={d.memberId} className="text-[11px] text-slate-500">
                    …anggota {d.memberId.slice(-6)}: {rp(d.total)} (modal {rp(d.jasaModal)} + anggota {rp(d.jasaAnggota)})
                  </p>
                ))}
                <p className="text-[10px] text-slate-400">Angka ini dihitung mesin murni dari snapshot pembukuan — identik bila dihitung ulang siapa pun.</p>
              </div>
            )}
          </div>

          {/* laporan hasil unit */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
              <Banknote size={12} /> Laporan hasil unit (bagi hasil syirkah)
            </p>
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs dark:bg-slate-900">
              <option value="">— pilih unit usaha —</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="2026-Q1" className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs" />
              <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Hasil dibagikan (Rp)" className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs" />
            </div>
            <textarea value={profitNote} onChange={(e) => setProfitNote(e.target.value)} rows={2} placeholder="Catatan laporan (wajib, min. 15 huruf) — penyerta berhak memahami asal angkanya" className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs" />
            <button onClick={doProfitReport} disabled={busy !== '' || !unitId || !amount || profitNote.trim().length < 15} className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs disabled:opacity-40">
              {busy === 'profit' ? '…' : 'Laporkan & distribusikan per nisbah'}
            </button>
            <p className="text-[10px] text-slate-400">Satu laporan per periode per unit — tidak dapat ditimpa; koreksi lewat catatan baru.</p>
          </div>
        </div>
      )}
    </div>
  );
}
