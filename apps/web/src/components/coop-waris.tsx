'use client';

/**
 * KP-12 — Pewarisan di /koperasi (pengurus).
 *
 * Yang tertulis di layar, berlaku di server:
 *  - Hak anggota yang wafat tidak hilang: dibekukan dalam snapshot, lalu
 *    dilanjutkan ke keanggotaan ahli waris atau dicairkan di luar aplikasi.
 *  - Keputusan wajib bercatatan dan tidak dapat dibuka kembali.
 *  - Aplikasi mencatat — tidak mengalirkan dana.
 */
import { useCallback, useEffect, useState } from 'react';
import { HeartHandshake, ScrollText } from 'lucide-react';

type MemberRow = { id: string; memberNo: string | null; status: string; user: { name: string } };
type InheritanceRow = {
  id: string; status: string;
  deceasedName: string; deceasedNumber: string | null;
  heirName: string | null; heirRelation: string | null; heirPhone: string | null;
  heirMemberNumber: string | null; heirMemberName: string | null;
  savings: Record<string, number>; akad: Array<{ unitName: string; amount: number; nisbahPercent: number }>;
  totalSavings: number; totalAkad: number;
  note: string | null; resolutionNote: string | null;
  createdAt: string; resolvedAt: string | null;
};

type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;
const rp = (n: number | string) => `Rp ${Number(n).toLocaleString('id-ID')}`;
const tgl = (s: string) => new Date(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

export default function CoopWaris({ request }: { request: RequestFn }) {
  const [rows, setRows] = useState<InheritanceRow[] | null>(null);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [isPengurus, setIsPengurus] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  // form wafat
  const [showWafat, setShowWafat] = useState(false);
  const [wMemberId, setWMemberId] = useState('');
  const [wNote, setWNote] = useState('');
  const [wHeirName, setWHeirName] = useState('');
  const [wHeirRelation, setWHeirRelation] = useState('');
  const [wHeirPhone, setWHeirPhone] = useState('');

  // form tindakan
  const [actId, setActId] = useState<string | null>(null);
  const [actKind, setActKind] = useState<'continue' | 'payout'>('continue');
  const [actHeir, setActHeir] = useState('');
  const [actNote, setActNote] = useState('');

  const flash = (m: string) => { setMsg(m); setErr(''); setTimeout(() => setMsg(''), 7000); };
  const gagal = (e: unknown) => { setErr(e instanceof Error ? e.message : 'Terjadi kesalahan.'); setMsg(''); };

  const load = useCallback(async () => {
    try {
      setRows(await request<InheritanceRow[]>('/coop/pengurus/inheritances'));
      setIsPengurus(true);
    } catch {
      setRows([]);
      setIsPengurus(false);
    }
  }, [request]);

  useEffect(() => {
    load();
    request<MemberRow[]>('/coop/pengurus/members/all')
      .then((m) => setMembers(Array.isArray(m) ? m : []))
      .catch(() => setMembers([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  if (!isPengurus) return null;

  const aktif = members.filter((m) => m.status === 'ANGGOTA');

  const submitWafat = async () => {
    setBusy('wafat');
    try {
      await request(`/coop/pengurus/members/${wMemberId}/decease`, {
        method: 'POST',
        body: JSON.stringify({
          note: wNote,
          heirName: wHeirName || undefined, heirRelation: wHeirRelation || undefined, heirPhone: wHeirPhone || undefined,
        }),
      });
      flash('Wafat tercatat. Hak almarhum/almarhumah dibekukan dalam snapshot warisan — tidak ada yang hilang.');
      setShowWafat(false); setWMemberId(''); setWNote(''); setWHeirName(''); setWHeirRelation(''); setWHeirPhone('');
      await load();
    } catch (e) { gagal(e); }
    finally { setBusy(''); }
  };

  const submitAct = async () => {
    if (!actId) return;
    setBusy(actId);
    try {
      const path = actKind === 'continue'
        ? `/coop/pengurus/inheritances/${actId}/continue`
        : `/coop/pengurus/inheritances/${actId}/payout`;
      await request(path, {
        method: 'POST',
        body: JSON.stringify(actKind === 'continue' ? { heirMemberId: actHeir, note: actNote } : { note: actNote }),
      });
      flash(actKind === 'continue'
        ? 'Hak waris dilanjutkan ke keanggotaan ahli waris — tercatat permanen.'
        : 'Pencairan waris tercatat. Penyerahan nyata tetap terjadi di luar aplikasi.');
      setActId(null); setActHeir(''); setActNote('');
      await load();
    } catch (e) { gagal(e); }
    finally { setBusy(''); }
  };

  const badge = (s: string) =>
    s === 'TERCATAT' ? 'bg-amber-100 text-amber-800' : s === 'DILANJUTKAN' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700';

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <HeartHandshake className="h-5 w-5 text-rose-600" /> Pewarisan
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Hak anggota yang wafat tidak hilang — dibekukan, tercatat, dan dipindahkan dengan
            keputusan bercatatan yang tidak dapat dibuka kembali. Aplikasi mencatat, tidak mengalirkan dana.
          </p>
        </div>
        <button
          onClick={() => setShowWafat((v) => !v)}
          className="shrink-0 rounded-lg bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-700"
        >
          Catat wafat
        </button>
      </div>

      {msg && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p>}
      {err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}

      {showWafat && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50/50 p-4">
          <h3 className="text-sm font-semibold text-slate-900">Pencatatan wafat</h3>
          <p className="mt-1 text-xs text-slate-600">
            Status berubah permanen menjadi WAFAT. Snapshot simpanan dan penyertaan akad dibekukan saat ini juga.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              <span className="font-medium text-slate-700">Anggota</span>
              <select value={wMemberId} onChange={(e) => setWMemberId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                <option value="">— pilih anggota —</option>
                {aktif.map((m) => (
                  <option key={m.id} value={m.id}>{m.user.name} ({m.memberNo ?? 'belum bernomor'})</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="font-medium text-slate-700">Catatan (wajib, min. 15 huruf)</span>
              <input value={wNote} onChange={(e) => setWNote(e.target.value)}
                placeholder="Tanggal wafat dan rujukan kabar keluarga"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="text-sm">
              <span className="font-medium text-slate-700">Nama ahli waris (bila diketahui)</span>
              <input value={wHeirName} onChange={(e) => setWHeirName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="text-sm">
              <span className="font-medium text-slate-700">Hubungan / telepon</span>
              <div className="mt-1 flex gap-2">
                <input value={wHeirRelation} onChange={(e) => setWHeirRelation(e.target.value)} placeholder="anak"
                  className="w-1/2 rounded-lg border border-slate-300 px-3 py-2" />
                <input value={wHeirPhone} onChange={(e) => setWHeirPhone(e.target.value)} placeholder="+62…"
                  className="w-1/2 rounded-lg border border-slate-300 px-3 py-2" />
              </div>
            </label>
          </div>
          <button onClick={submitWafat} disabled={!wMemberId || busy === 'wafat'}
            className="mt-3 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50">
            {busy === 'wafat' ? 'Mencatat…' : 'Catat wafat permanen'}
          </button>
        </div>
      )}

      <div className="mt-4 space-y-3">
        {(rows ?? []).length === 0 && (
          <p className="text-sm text-slate-500">Belum ada alur waris tercatat.</p>
        )}
        {(rows ?? []).map((r) => (
          <div key={r.id} className="rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-900">{r.deceasedName}</span>
              <span className="text-xs text-slate-500">{r.deceasedNumber}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge(r.status)}`}>{r.status}</span>
              <span className="ml-auto text-xs text-slate-500">{tgl(r.createdAt)}</span>
            </div>
            <div className="mt-2 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
              <div>
                Hak simpanan dibekukan: <strong>{rp(r.totalSavings)}</strong>
                <span className="text-xs text-slate-500">
                  {' '}({['POKOK', 'WAJIB', 'SUKARELA'].map((k) => `${k.toLowerCase()} ${rp(r.savings?.[k] ?? 0)}`).join(', ')})
                </span>
              </div>
              <div>
                Penyertaan akad: <strong>{rp(r.totalAkad)}</strong>
                {r.akad.length > 0 && (
                  <span className="text-xs text-slate-500">
                    {' '}({r.akad.map((a) => `${a.unitName} ${a.nisbahPercent}%`).join(', ')})
                  </span>
                )}
              </div>
            </div>
            {r.heirName && (
              <p className="mt-1 text-sm text-slate-600">
                Ahli waris tercatat: {r.heirName}{r.heirRelation ? ` (${r.heirRelation})` : ''}{r.heirPhone ? ` — ${r.heirPhone}` : ''}
              </p>
            )}
            {r.heirMemberName && (
              <p className="mt-1 text-sm text-emerald-700">
                Dilanjutkan ke keanggotaan {r.heirMemberName} ({r.heirMemberNumber})
              </p>
            )}
            {r.resolutionNote && (
              <p className="mt-1 flex items-start gap-1 text-xs text-slate-500">
                <ScrollText className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {r.resolutionNote}
              </p>
            )}

            {r.status === 'TERCATAT' && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={() => { setActId(r.id); setActKind('continue'); setActNote(''); setActHeir(''); }}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  Lanjutkan ke ahli waris
                </button>
                <button
                  onClick={() => { setActId(r.id); setActKind('payout'); setActNote(''); }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Catat pencairan
                </button>
              </div>
            )}

            {actId === r.id && (
              <div className="mt-3 rounded-lg border border-slate-300 bg-slate-50 p-3">
                {actKind === 'continue' ? (
                  <>
                    <p className="text-xs text-slate-600">
                      Hak simpanan dan penyertaan berpindah ke buku ahli waris. Penyertaan lama diterminasi
                      DIWARISKAN — riwayat tidak disunting. Ahli waris harus sudah menjadi anggota aktif.
                    </p>
                    <label className="mt-2 block text-sm">
                      <span className="font-medium text-slate-700">Anggota ahli waris</span>
                      <select value={actHeir} onChange={(e) => setActHeir(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                        <option value="">— pilih anggota —</option>
                        {aktif.map((m) => (
                          <option key={m.id} value={m.id}>{m.user.name} ({m.memberNo ?? 'belum bernomor'})</option>
                        ))}
                      </select>
                    </label>
                  </>
                ) : (
                  <p className="text-xs text-slate-600">
                    Pencairan terjadi di luar aplikasi — aplikasi mencatat keputusan dan mengosongkan buku pewaris.
                  </p>
                )}
                <label className="mt-2 block text-sm">
                  <span className="font-medium text-slate-700">Catatan keputusan (wajib)</span>
                  <textarea value={actNote} onChange={(e) => setActNote(e.target.value)} rows={2}
                    placeholder={actKind === 'continue'
                      ? 'Dasar musyawarah keluarga / keputusan pengurus'
                      : 'Kepada siapa dan bagaimana hak diserahkan'}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
                <div className="mt-2 flex gap-2">
                  <button onClick={submitAct} disabled={busy === r.id || (actKind === 'continue' && !actHeir)}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">
                    {busy === r.id ? 'Memproses…' : 'Tetapkan — tidak dapat dibuka kembali'}
                  </button>
                  <button onClick={() => setActId(null)} className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
