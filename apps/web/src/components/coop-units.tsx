'use client';

/**
 * KP-08/09 — Register anak usaha & akad penyertaan (syirkah) di /koperasi.
 *
 * Yang tertulis di layar, berlaku di server:
 *  - Akad tidak dapat disunting/dihapus — perubahan hanya lewat adendum baru.
 *  - Nisbah bagi hasil bukan kepemilikan; jumlah penyerta aktif tidak melebihi 100%.
 *  - Aplikasi mencatat — tidak mengalirkan dana.
 */
import { useCallback, useEffect, useState } from 'react';
import { Factory, FileText, Landmark, Plus, ScrollText, UserCog } from 'lucide-react';

type Manager = { id: string; memberId: string; name: string; memberNo: string | null; roleNote: string | null; active?: boolean };
type Adendum = { id: string; kind: string; note: string; data: unknown; docUrl: string | null; createdAt: string };
type Participation = {
  id: string; memberId: string; memberName: string; memberNo: string | null;
  amount: number; nisbahPercent: number; akadDate: string; akadDocUrl: string | null;
  status: string; saya: boolean; adendums: Adendum[];
};
type UnitRow = {
  id: string; name: string; slug: string; description: string | null; status: string;
  legalDocUrl: string | null; managers: Manager[]; nisbahTerpakai: number; jumlahPenyerta: number; sayaPenyerta: boolean;
};
type UnitDetail = Omit<UnitRow, 'jumlahPenyerta' | 'sayaPenyerta'> & { participations: Participation[] };

type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;
const rp = (n: number | string) => `Rp ${Number(n).toLocaleString('id-ID')}`;
const tgl = (s: string) => new Date(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

export default function CoopUnits({ request }: { request: RequestFn }) {
  const [units, setUnits] = useState<UnitRow[] | null>(null);
  const [isPengurus, setIsPengurus] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UnitDetail | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // form unit baru
  const [nama, setNama] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      setUnits(await request<UnitRow[]>('/coop/units'));
    } catch {
      setUnits([]);
    }
  }, [request]);

  useEffect(() => {
    load();
    request('/coop/pengurus/members')
      .then(() => setIsPengurus(true))
      .catch(() => setIsPengurus(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const openDetail = async (id: string) => {
    if (openId === id) { setOpenId(null); setDetail(null); return; }
    setOpenId(id);
    setDetail(null);
    try {
      setDetail(await request<UnitDetail>(`/coop/units/${id}`));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal memuat rincian unit.');
    }
  };

  const flash = (m: string) => { setMsg(m); setErr(''); setTimeout(() => setMsg(''), 6000); };
  const gagal = (e: unknown) => { setErr(e instanceof Error ? e.message : 'Terjadi kesalahan.'); setMsg(''); };

  const createUnit = async () => {
    setBusy('unit');
    try {
      await request('/coop/pengurus/units', {
        method: 'POST',
        body: JSON.stringify({ name: nama, description: deskripsi || undefined }),
      });
      setNama(''); setDeskripsi(''); setShowForm(false);
      flash('Unit usaha terdaftar di register koperasi.');
      await load();
    } catch (e) { gagal(e); } finally { setBusy(''); }
  };

  if (!units?.length && !isPengurus) return null;

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] p-5 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Factory size={18} className="text-teal-600" />
          <h2 className="font-semibold text-slate-900 dark:text-white">Unit Usaha Koperasi</h2>
        </div>
        {isPengurus && (
          <button
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-teal-600 text-white hover:bg-teal-700"
          >
            <Plus size={13} /> Daftarkan unit
          </button>
        )}
      </div>
      <p className="text-xs text-slate-500 dark:text-white/50 leading-relaxed">
        Nisbah adalah pembagian <em>hasil</em>, bukan kepemilikan saham — jumlah penyerta aktif satu unit tidak pernah melebihi 100%.
        Akad yang tercatat tidak dapat disunting atau dihapus: perubahan hanya melalui <strong>adendum</strong> baru,
        sehingga sejarahnya tetap utuh. Aplikasi mencatat — tidak mengalirkan dana.
      </p>

      {showForm && isPengurus && (
        <div className="rounded-xl border border-teal-200 dark:border-teal-500/30 p-4 space-y-2">
          <input
            value={nama} onChange={(e) => setNama(e.target.value)}
            placeholder="Nama unit usaha (mis. Toko Sembako Barokah)"
            className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-sm"
          />
          <textarea
            value={deskripsi} onChange={(e) => setDeskripsi(e.target.value)}
            placeholder="Deskripsi singkat usaha (opsional)" rows={2}
            className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-sm"
          />
          <button
            onClick={createUnit} disabled={busy === 'unit' || nama.trim().length < 3}
            className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm disabled:opacity-40"
          >
            {busy === 'unit' ? 'Mencatat…' : 'Catat unit usaha'}
          </button>
        </div>
      )}

      {msg && <p className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2">{msg}</p>}
      {err && <p className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{err}</p>}

      <div className="space-y-2">
        {(units ?? []).map((u) => (
          <div key={u.id} className="rounded-xl border border-slate-200 dark:border-white/10">
            <button onClick={() => openDetail(u.id)} className="w-full text-left px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  {u.name}
                  {u.status !== 'AKTIF' && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/10">TUTUP</span>}
                  {u.sayaPenyerta && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300">Anda penyerta</span>}
                </p>
                <p className="text-xs text-slate-500 dark:text-white/50">
                  {u.jumlahPenyerta} penyerta aktif · nisbah terpakai {u.nisbahTerpakai.toFixed(2)}%
                  {u.managers.length > 0 && ` · pengelola: ${u.managers.map((m) => m.name).join(', ')}`}
                </p>
              </div>
              <span className="text-xs text-teal-600 shrink-0">{openId === u.id ? 'tutup' : 'rincian'}</span>
            </button>
            {openId === u.id && (
              <div className="px-4 pb-4">
                {!detail ? (
                  <p className="text-xs text-slate-400">Memuat…</p>
                ) : (
                  <UnitDetailView
                    detail={detail}
                    request={request}
                    isPengurus={isPengurus}
                    onChanged={async () => {
                      await load();
                      setDetail(await request<UnitDetail>(`/coop/units/${detail.id}`));
                    }}
                    flash={flash}
                    gagal={gagal}
                  />
                )}
              </div>
            )}
          </div>
        ))}
        {units?.length === 0 && (
          <p className="text-xs text-slate-400">Belum ada unit usaha terdaftar — hasil pembibitan Permodalan atau pendaftaran langsung akan tampil di sini.</p>
        )}
      </div>
    </section>
  );
}

function UnitDetailView({ detail, request, isPengurus, onChanged, flash, gagal }: {
  detail: UnitDetail;
  request: RequestFn;
  isPengurus: boolean;
  onChanged: () => Promise<void>;
  flash: (m: string) => void;
  gagal: (e: unknown) => void;
}) {
  const [busy, setBusy] = useState('');
  // akad baru
  const [showAkad, setShowAkad] = useState(false);
  const [members, setMembers] = useState<{ id: string; memberNo: string | null; user: { name: string } | null }[]>([]);
  const [memberId, setMemberId] = useState('');
  const [nilai, setNilai] = useState('');
  const [nisbah, setNisbah] = useState('');
  const [tglAkad, setTglAkad] = useState('');
  const [akadDoc, setAkadDoc] = useState<File | null>(null);
  // adendum
  const [adendumFor, setAdendumFor] = useState<string | null>(null);
  const [adKind, setAdKind] = useState('NISBAH');
  const [adNote, setAdNote] = useState('');
  const [adValue, setAdValue] = useState('');
  const [adStatus, setAdStatus] = useState('BERAKHIR');
  const [adDoc, setAdDoc] = useState<File | null>(null);
  // dokumen legal
  const [legalDoc, setLegalDoc] = useState<File | null>(null);

  const uploadDoc = async (file: File): Promise<string> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await request<{ url: string }>('/coop/pengurus/upload-doc', { method: 'POST', body: fd });
    return res.url;
  };

  const loadMembers = async () => {
    if (members.length) return;
    try {
      const all = await request<{ id: string; memberNo: string | null; user: { name: string } | null }[]>('/coop/pengurus/members/all');
      setMembers(all);
    } catch { /* panel hanya untuk pengurus */ }
  };

  const submitAkad = async () => {
    setBusy('akad');
    try {
      const akadDocUrl = akadDoc ? await uploadDoc(akadDoc) : undefined;
      await request(`/coop/pengurus/units/${detail.id}/akad`, {
        method: 'POST',
        body: JSON.stringify({
          memberId, amount: Number(nilai), nisbahPercent: Number(nisbah), akadDate: tglAkad, akadDocUrl,
        }),
      });
      setShowAkad(false); setMemberId(''); setNilai(''); setNisbah(''); setTglAkad(''); setAkadDoc(null);
      flash('Akad penyertaan tercatat permanen — tidak dapat disunting, perubahan hanya lewat adendum.');
      await onChanged();
    } catch (e) { gagal(e); } finally { setBusy(''); }
  };

  const submitAdendum = async (pid: string) => {
    setBusy('adendum');
    try {
      const docUrl = adDoc ? await uploadDoc(adDoc) : undefined;
      const data: Record<string, unknown> = {};
      if (adKind === 'NISBAH') data.nisbahPercent = Number(adValue);
      if (adKind === 'NILAI') data.amount = Number(adValue);
      if (adKind === 'STATUS') data.status = adStatus;
      await request(`/coop/pengurus/akad/${pid}/adendum`, {
        method: 'POST',
        body: JSON.stringify({ kind: adKind, note: adNote, data, docUrl }),
      });
      setAdendumFor(null); setAdNote(''); setAdValue(''); setAdDoc(null);
      flash('Adendum tercatat — akad asli tetap utuh, perubahan menjadi sejarah baru.');
      await onChanged();
    } catch (e) { gagal(e); } finally { setBusy(''); }
  };

  const submitLegalDoc = async () => {
    if (!legalDoc) return;
    setBusy('legal');
    try {
      const url = await uploadDoc(legalDoc);
      await request(`/coop/pengurus/units/${detail.id}/update`, {
        method: 'POST', body: JSON.stringify({ legalDocUrl: url }),
      });
      setLegalDoc(null);
      flash('Dokumen legal unit terunggah.');
      await onChanged();
    } catch (e) { gagal(e); } finally { setBusy(''); }
  };

  const aktif = detail.participations.filter((p) => p.status === 'AKTIF');
  const nonaktif = detail.participations.filter((p) => p.status !== 'AKTIF');

  return (
    <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-white/5">
      {detail.description && <p className="text-xs text-slate-600 dark:text-white/60">{detail.description}</p>}

      {/* dokumen legal */}
      <div className="flex items-center gap-2 flex-wrap text-xs">
        <Landmark size={13} className="text-slate-400" />
        {detail.legalDocUrl ? (
          <a href={detail.legalDocUrl} target="_blank" rel="noreferrer" className="text-teal-600 underline">Dokumen legal unit</a>
        ) : (
          <span className="text-slate-400">Dokumen legal belum terunggah</span>
        )}
        {isPengurus && (
          <span className="inline-flex items-center gap-1">
            <input type="file" accept="image/*,.pdf" onChange={(e) => setLegalDoc(e.target.files?.[0] ?? null)} className="text-[10px] w-44" />
            {legalDoc && (
              <button onClick={submitLegalDoc} disabled={busy === 'legal'} className="px-2 py-1 rounded bg-teal-600 text-white disabled:opacity-40">
                {busy === 'legal' ? '…' : 'unggah'}
              </button>
            )}
          </span>
        )}
      </div>

      {/* akad penyerta */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
            <ScrollText size={12} /> Akad penyertaan aktif
          </p>
          {isPengurus && detail.status === 'AKTIF' && (
            <button
              onClick={() => { setShowAkad((v) => !v); loadMembers(); }}
              className="text-xs px-2 py-1 rounded-lg bg-teal-600 text-white"
            >
              <Plus size={11} className="inline" /> Catat akad
            </button>
          )}
        </div>

        {showAkad && isPengurus && (
          <div className="rounded-lg border border-teal-200 dark:border-teal-500/30 p-3 space-y-2 text-sm">
            <select value={memberId} onChange={(e) => setMemberId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs dark:bg-slate-900">
              <option value="">— pilih penyerta (anggota aktif) —</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.user?.name ?? '?'} {m.memberNo ? `(${m.memberNo})` : ''}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input value={nilai} onChange={(e) => setNilai(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Nilai penyertaan (Rp)" className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs" />
              <input value={nisbah} onChange={(e) => setNisbah(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="Nisbah bagi hasil (%)" className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs" />
            </div>
            <input type="date" value={tglAkad} onChange={(e) => setTglAkad(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs" />
            <div className="flex items-center gap-2">
              <input type="file" accept="image/*,.pdf" onChange={(e) => setAkadDoc(e.target.files?.[0] ?? null)} className="text-[10px]" />
            </div>
            <p className="text-[10px] text-slate-400">Sisa nisbah tersedia: {(100 - detail.nisbahTerpakai).toFixed(2)}%. Sekali dicatat, akad tidak dapat disunting — perubahan hanya lewat adendum.</p>
            <button
              onClick={submitAkad}
              disabled={busy === 'akad' || !memberId || !nilai || !nisbah || !tglAkad}
              className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs disabled:opacity-40"
            >
              {busy === 'akad' ? 'Mencatat…' : 'Catat akad permanen'}
            </button>
          </div>
        )}

        {aktif.length === 0 && <p className="text-xs text-slate-400">Belum ada akad penyertaan aktif.</p>}
        {aktif.map((p) => (
          <div key={p.id} className="rounded-lg bg-slate-50 dark:bg-white/[0.03] px-3 py-2 space-y-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs font-medium text-slate-800 dark:text-white/80">
                {p.memberName} {p.memberNo && <span className="text-slate-400">({p.memberNo})</span>}
                {p.saya && <span className="ml-1 text-[10px] px-1 rounded bg-teal-100 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300">Anda</span>}
              </p>
              <p className="text-xs text-slate-500">{rp(p.amount)} · nisbah {p.nisbahPercent}%</p>
            </div>
            <p className="text-[11px] text-slate-400">
              Akad {tgl(p.akadDate)}
              {p.akadDocUrl && <> · <a href={p.akadDocUrl} target="_blank" rel="noreferrer" className="text-teal-600 underline">dokumen akad</a></>}
            </p>
            {p.adendums.length > 0 && (
              <div className="pl-2 border-l-2 border-teal-200 dark:border-teal-500/30 space-y-1 mt-1">
                {p.adendums.map((a) => (
                  <p key={a.id} className="text-[11px] text-slate-500 dark:text-white/50">
                    <span className="font-medium">{a.kind}</span> · {tgl(a.createdAt)} — {a.note}
                    {a.docUrl && <> · <a href={a.docUrl} target="_blank" rel="noreferrer" className="text-teal-600 underline">dokumen</a></>}
                  </p>
                ))}
              </div>
            )}
            {isPengurus && (
              <button onClick={() => setAdendumFor(adendumFor === p.id ? null : p.id)} className="text-[11px] text-teal-600 underline">
                {adendumFor === p.id ? 'batalkan' : 'tambah adendum'}
              </button>
            )}
            {adendumFor === p.id && isPengurus && (
              <div className="rounded-lg border border-teal-200 dark:border-teal-500/30 p-2 space-y-2 mt-1">
                <select value={adKind} onChange={(e) => setAdKind(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1 text-xs dark:bg-slate-900">
                  <option value="NISBAH">Perubahan nisbah</option>
                  <option value="NILAI">Perubahan nilai penyertaan</option>
                  <option value="DOKUMEN">Dokumen tambahan</option>
                  <option value="STATUS">Perubahan status (berakhir/dialihkan/diwariskan)</option>
                </select>
                {(adKind === 'NISBAH' || adKind === 'NILAI') && (
                  <input value={adValue} onChange={(e) => setAdValue(e.target.value.replace(/[^0-9.]/g, ''))} placeholder={adKind === 'NISBAH' ? 'Nisbah baru (%)' : 'Nilai baru (Rp)'} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1 text-xs" />
                )}
                {adKind === 'STATUS' && (
                  <select value={adStatus} onChange={(e) => setAdStatus(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1 text-xs dark:bg-slate-900">
                    <option value="BERAKHIR">Berakhir</option>
                    <option value="DIALIHKAN">Dialihkan</option>
                    <option value="DIWARISKAN">Diwariskan</option>
                  </select>
                )}
                <textarea value={adNote} onChange={(e) => setAdNote(e.target.value)} rows={2} placeholder="Alasan adendum secara tertulis (wajib, minimal 15 huruf)" className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2 py-1 text-xs" />
                <input type="file" accept="image/*,.pdf" onChange={(e) => setAdDoc(e.target.files?.[0] ?? null)} className="text-[10px]" />
                <button onClick={() => submitAdendum(p.id)} disabled={busy === 'adendum' || adNote.trim().length < 15} className="px-3 py-1 rounded-lg bg-teal-600 text-white text-xs disabled:opacity-40">
                  {busy === 'adendum' ? 'Mencatat…' : 'Catat adendum'}
                </button>
              </div>
            )}
          </div>
        ))}

        {nonaktif.length > 0 && (
          <div className="space-y-1 pt-1">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Riwayat akad (terminal — tidak dibuka kembali)</p>
            {nonaktif.map((p) => (
              <p key={p.id} className="text-[11px] text-slate-400">
                {p.memberName} · {rp(p.amount)} · {p.status} · akad {tgl(p.akadDate)}
                {p.adendums.length > 0 && ` · ${p.adendums.length} adendum`}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* pengelola */}
      {detail.managers.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1"><UserCog size={12} /> Pengelola</p>
          {detail.managers.map((m) => (
            <p key={m.id} className="text-xs text-slate-600 dark:text-white/60">
              {m.name} {m.memberNo && <span className="text-slate-400">({m.memberNo})</span>}
              {m.roleNote && ` — ${m.roleNote}`}
              {m.active === false && <span className="text-rose-400"> · diberhentikan</span>}
            </p>
          ))}
        </div>
      )}
      <p className="text-[10px] text-slate-400 flex items-center gap-1">
        <FileText size={10} /> Nilai penyertaan adalah catatan kesepakatan — dana berpindah langsung antar pihak, bukan melalui aplikasi.
      </p>
    </div>
  );
}
