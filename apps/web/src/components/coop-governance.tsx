'use client';

/**
 * KP-06/07 — Tata kelola koperasi: RAT digital, register peran, veto Pelindung.
 * Bahasa sengaja bahasa keluarga; fakta hukum (satu anggota satu suara, riwayat
 * permanen) disampaikan apa adanya di layar.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  Loader2, Vote, Users, ShieldAlert, ScrollText, ChevronDown, ChevronUp,
  CheckCircle2, Gavel, Upload,
} from 'lucide-react';

type Meeting = {
  id: string; kind: string; title: string; scheduledAt: string; status: string;
  quorumPercent: number; minutesUrl: string | null;
  quorum: { ok: boolean; percent: number; required: number };
  _count: { attendances: number; resolutions: number };
};
type Resolution = {
  id: string; title: string; body: string | null; status: string;
  votingClosesAt: string | null; outcome: string | null;
  tally: { setuju: number; tolak: number; abstain: number }; totalVotes: number;
};
type MeetingDetail = Meeting & {
  resolutions: Resolution[];
  attendances: { at: string; name: string; memberNo: string | null }[];
  totalAnggota: number;
};
type RoleRow = {
  id: string; role: string; periodStart: string; periodEnd: string | null;
  skUrl: string | null; memberId: string; memberNo: string | null; name: string; active: boolean;
};
type VetoRow = {
  id: string; subjectKind: string; subjectLabel: string; reason: string;
  createdAt: string; by: string; memberNo: string | null;
};
type MemberRow = { id: string; memberNo: string | null; status: string; user: { name: string } };

const dt = (s: string) => new Date(s).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const ROLE_LABEL: Record<string, string> = {
  KETUA: 'Ketua', SEKRETARIS: 'Sekretaris', BENDAHARA: 'Bendahara', PENGAWAS: 'Pengawas', PELINDUNG: 'Pelindung',
};

export default function CoopGovernance({ request, isAnggota, myMemberId }: {
  request: <T>(path: string, init?: RequestInit) => Promise<T>;
  isAnggota: boolean;
  myMemberId: string | null;
}) {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [vetoes, setVetoes] = useState<VetoRow[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MeetingDetail | null>(null);
  const [isPengurus, setIsPengurus] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  // formulir pengurus
  const [mTitle, setMTitle] = useState('');
  const [mDate, setMDate] = useState('');
  const [resTitle, setResTitle] = useState('');
  const [closeAt, setCloseAt] = useState('');
  const [minutesFile, setMinutesFile] = useState<File | null>(null);
  const [appointee, setAppointee] = useState('');
  const [appointRole, setAppointRole] = useState('SEKRETARIS');
  const [allMembers, setAllMembers] = useState<MemberRow[]>([]);
  // formulir veto
  const [vetoKind, setVetoKind] = useState('RESOLUTION');
  const [vetoLabel, setVetoLabel] = useState('');
  const [vetoReason, setVetoReason] = useState('');

  const load = useCallback(async () => {
    try {
      const [mm, rr, vv] = await Promise.all([
        request<Meeting[]>('/coop/meetings'),
        request<RoleRow[]>('/coop/roles'),
        request<VetoRow[]>('/coop/vetoes'),
      ]);
      setMeetings(Array.isArray(mm) ? mm : []);
      setRoles(Array.isArray(rr) ? rr : []);
      setVetoes(Array.isArray(vv) ? vv : []);
    } catch { /* belum ada data — tampil kosong, bukan error */ }
    try {
      await request('/coop/pengurus/members');
      setIsPengurus(true);
      const all = await request<MemberRow[]>('/coop/pengurus/members/all');
      setAllMembers(Array.isArray(all) ? all.filter((a) => a.status === 'ANGGOTA') : []);
    } catch { setIsPengurus(false); }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  const openDetail = async (id: string) => {
    if (openId === id) { setOpenId(null); setDetail(null); return; }
    setOpenId(id);
    try {
      setDetail(await request<MeetingDetail>(`/coop/meetings/${id}`));
    } catch { setDetail(null); }
  };

  const act = async (key: string, fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(key);
    setMsg('');
    setErr('');
    try {
      await fn();
      setMsg(okMsg);
      if (openId) {
        try { setDetail(await request<MeetingDetail>(`/coop/meetings/${openId}`)); } catch { /* diam */ }
      }
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const vote = (resId: string, choice: string) =>
    act(`v${resId}${choice}`, () => request(`/coop/resolutions/${resId}/vote`, {
      method: 'POST', body: JSON.stringify({ choice }),
    }), 'Suara Anda tercatat — tidak dapat diubah lagi, dan itulah yang membuatnya berarti.');

  const uploadDoc = async (file: File): Promise<string> => {
    const fd = new FormData();
    fd.append('file', file);
    const up = await request<{ url: string }>('/coop/pengurus/upload-doc', { method: 'POST', body: fd } as never);
    return up.url;
  };

  const iamPelindung = roles.some((r) => r.role === 'PELINDUNG' && r.active && r.memberId === myMemberId);

  return (
    <div className="space-y-6 pt-6 border-t border-slate-200 dark:border-white/10">
      <div>
        <p className="font-semibold text-slate-800 dark:text-white/85 flex items-center gap-2">
          <Vote className="w-4 h-4 text-teal-600" /> Tata kelola
        </p>
        <p className="text-xs text-slate-400 dark:text-white/35 mt-0.5">
          Satu anggota satu suara — modal tidak membeli kuasa. Riwayat rapat, peran, dan veto bersifat permanen dan terbaca seluruh anggota.
        </p>
      </div>

      {/* ─── Rapat anggota ─── */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-500 dark:text-white/45 uppercase tracking-wide flex items-center gap-1.5">
          <ScrollText className="w-3.5 h-3.5" /> Rapat anggota
        </p>
        {meetings.length === 0 && (
          <p className="text-xs text-slate-400 dark:text-white/35">Belum ada rapat yang dijadwalkan pengurus.</p>
        )}
        {meetings.map((mt) => (
          <div key={mt.id} className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
            <button onClick={() => openDetail(mt.id)}
              className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03]">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 dark:text-white/85">{mt.title}</p>
                <p className="text-xs text-slate-400 dark:text-white/35">
                  {dt(mt.scheduledAt)} · {mt.status === 'DIJADWALKAN' ? 'terjadwal' : mt.status === 'BERLANGSUNG' ? 'sedang berlangsung' : 'selesai'}
                  {' · '}hadir {mt._count.attendances} (kuorum {mt.quorumPercent}% {mt.quorum.ok ? 'terpenuhi' : 'belum'})
                </p>
              </div>
              {openId === mt.id ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </button>

            {openId === mt.id && detail && (
              <div className="px-4 pb-4 space-y-3 border-t border-slate-100 dark:border-white/5">
                {mt.status === 'BERLANGSUNG' && isAnggota && (
                  <button disabled={busy === 'att'}
                    onClick={() => act('att', () => request(`/coop/meetings/${mt.id}/attend`, { method: 'POST' }), 'Kehadiran Anda tercatat dalam daftar hadir.')}
                    className="mt-3 px-4 py-2 text-sm rounded-lg bg-teal-600 text-white font-medium disabled:opacity-50">
                    {busy === 'att' ? '…' : 'Tandai saya hadir'}
                  </button>
                )}
                {detail.attendances.length > 0 && (
                  <p className="text-xs text-slate-400 dark:text-white/35 mt-2">
                    Daftar hadir: {detail.attendances.map((a) => a.name).join(', ')}
                  </p>
                )}

                {detail.resolutions.map((r) => (
                  <div key={r.id} className="rounded-lg bg-slate-50 dark:bg-white/[0.04] px-3 py-2.5 space-y-2">
                    <div className="flex items-start gap-2">
                      <div className="flex-1">
                        <p className="text-sm font-medium text-slate-800 dark:text-white/85">{r.title}</p>
                        {r.body && <p className="text-xs text-slate-500 dark:text-white/45 mt-0.5">{r.body}</p>}
                        <p className="text-xs text-slate-400 dark:text-white/35 mt-1">
                          {r.status === 'DRAF' ? 'belum dibuka' : r.status === 'DIBUKA'
                            ? `pemungutan terbuka${r.votingClosesAt ? ` sampai ${dt(r.votingClosesAt)}` : ''}`
                            : `ditutup — ${r.outcome === 'DITERIMA' ? 'diterima' : 'ditolak'}`}
                          {' · '}SETUJU {r.tally.setuju} · TOLAK {r.tally.tolak} · ABSTAIN {r.tally.abstain}
                        </p>
                      </div>
                      {r.outcome && (
                        <span className={`text-xs px-2 py-0.5 rounded-full ${r.outcome === 'DITERIMA' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                          {r.outcome}
                        </span>
                      )}
                    </div>
                    {r.status === 'DIBUKA' && isAnggota && (
                      <div className="flex gap-2">
                        {(['SETUJU', 'TOLAK', 'ABSTAIN'] as const).map((c) => (
                          <button key={c} disabled={!!busy}
                            onClick={() => vote(r.id, c)}
                            className={`px-3 py-1.5 text-xs rounded-lg font-medium disabled:opacity-50 ${
                              c === 'SETUJU' ? 'bg-emerald-600 text-white' : c === 'TOLAK' ? 'bg-rose-600 text-white' : 'bg-slate-300 dark:bg-white/15 text-slate-700 dark:text-white/70'
                            }`}>
                            {busy === `v${r.id}${c}` ? '…' : c}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* kendali pengurus per resolusi */}
                    {isPengurus && r.status === 'DRAF' && (
                      <div className="flex items-center gap-2">
                        <input type="datetime-local" value={closeAt} onChange={(e) => setCloseAt(e.target.value)}
                          className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-white/10 bg-transparent" />
                        <button disabled={!!busy}
                          onClick={() => act(`open${r.id}`, () => request(`/coop/pengurus/resolutions/${r.id}/open`, {
                            method: 'POST',
                            body: JSON.stringify(closeAt ? { votingClosesAt: new Date(closeAt).toISOString() } : {}),
                          }), 'Pemungutan suara dibuka — seluruh anggota diberitahu.')}
                          className="px-3 py-1.5 text-xs rounded-lg bg-teal-600 text-white font-medium disabled:opacity-50">
                          Buka pemungutan{closeAt ? ' (daring, berbatas)' : ''}
                        </button>
                      </div>
                    )}
                    {isPengurus && r.status === 'DIBUKA' && (
                      <button disabled={!!busy}
                        onClick={() => act(`close${r.id}`, () => request(`/coop/pengurus/resolutions/${r.id}/close`, { method: 'POST' }),
                          'Resolusi ditutup — hasil tersimpan permanen.')}
                        className="px-3 py-1.5 text-xs rounded-lg bg-slate-700 text-white font-medium disabled:opacity-50">
                        Tutup &amp; tetapkan hasil
                      </button>
                    )}
                  </div>
                ))}

                {/* kendali rapat oleh pengurus */}
                {isPengurus && (
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/5">
                    {mt.status === 'DIJADWALKAN' && (
                      <button disabled={!!busy}
                        onClick={() => act('openm', () => request(`/coop/pengurus/meetings/${mt.id}/open`, { method: 'POST' }), 'Rapat dibuka — anggota dapat menandai kehadiran.')}
                        className="px-3 py-1.5 text-xs rounded-lg bg-teal-600 text-white font-medium disabled:opacity-50">
                        Buka rapat
                      </button>
                    )}
                    {mt.status !== 'SELESAI' && (
                      <div className="flex gap-2">
                        <input value={resTitle} onChange={(e) => setResTitle(e.target.value)} placeholder="Judul resolusi baru"
                          className="flex-1 px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-white/10 bg-transparent" />
                        <button disabled={!!busy || resTitle.trim().length < 5}
                          onClick={() => act('addr', async () => {
                            await request(`/coop/pengurus/meetings/${mt.id}/resolutions`, {
                              method: 'POST', body: JSON.stringify({ title: resTitle }),
                            });
                            setResTitle('');
                          }, 'Resolusi ditambahkan sebagai draf.')}
                          className="px-3 py-1.5 text-xs rounded-lg bg-slate-700 text-white font-medium disabled:opacity-50">
                          + Resolusi
                        </button>
                      </div>
                    )}
                    {mt.status === 'BERLANGSUNG' && (
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <input type="file" accept="image/*,application/pdf" className="hidden"
                            onChange={(e) => setMinutesFile(e.target.files?.[0] ?? null)} />
                          {minutesFile ? minutesFile.name : 'Pilih berkas berita acara (wajib)'}
                        </label>
                        <button disabled={!!busy || !minutesFile}
                          onClick={() => act('concl', async () => {
                            const url = await uploadDoc(minutesFile as File);
                            await request(`/coop/pengurus/meetings/${mt.id}/conclude`, {
                              method: 'POST', body: JSON.stringify({ minutesUrl: url }),
                            });
                            setMinutesFile(null);
                          }, 'Rapat ditutup — berita acara tersimpan sebagai dokumen resmi.')}
                          className="px-3 py-1.5 text-xs rounded-lg bg-emerald-700 text-white font-medium disabled:opacity-50">
                          Tutup rapat
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {mt.minutesUrl && (
                  <a href={mt.minutesUrl} target="_blank" rel="noreferrer" className="inline-block text-xs text-teal-600 underline">
                    Berita acara (dokumen resmi)
                  </a>
                )}
              </div>
            )}
          </div>
        ))}

        {isPengurus && (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 px-4 py-3 space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-white/45">Jadwalkan rapat baru (pengurus)</p>
            <div className="flex flex-wrap gap-2">
              <input value={mTitle} onChange={(e) => setMTitle(e.target.value)} placeholder="Judul — mis. RAT 2026"
                className="flex-1 min-w-[180px] px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-white/10 bg-transparent" />
              <input type="datetime-local" value={mDate} onChange={(e) => setMDate(e.target.value)}
                className="px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-white/10 bg-transparent" />
              <button disabled={!!busy || mTitle.trim().length < 5 || !mDate}
                onClick={() => act('cm', async () => {
                  await request('/coop/pengurus/meetings', {
                    method: 'POST',
                    body: JSON.stringify({ title: mTitle, scheduledAt: new Date(mDate).toISOString() }),
                  });
                  setMTitle(''); setMDate('');
                }, 'Rapat terjadwal.')}
                className="px-3 py-1.5 text-xs rounded-lg bg-teal-600 text-white font-medium disabled:opacity-50">
                Jadwalkan
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ─── Register peran ─── */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-500 dark:text-white/45 uppercase tracking-wide flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5" /> Register peran — semua periode, tanpa penghapusan
        </p>
        {roles.length === 0 && (
          <p className="text-xs text-slate-400 dark:text-white/35">
            Kepengurusan resmi belum ditetapkan — sementara ini pengelolaan dilakukan admin yayasan/aplikasi dan tercatat jujur di jejak audit.
          </p>
        )}
        {roles.map((r) => (
          <div key={r.id} className={`rounded-lg px-3 py-2 flex items-center gap-3 text-sm border ${r.active ? 'border-teal-200 dark:border-teal-500/30 bg-teal-50/50 dark:bg-teal-500/5' : 'border-slate-200 dark:border-white/10 opacity-70'}`}>
            <div className="flex-1">
              <p className="font-medium text-slate-800 dark:text-white/85">
                {ROLE_LABEL[r.role] ?? r.role} — {r.name} {r.memberNo ? `(${r.memberNo})` : ''}
              </p>
              <p className="text-xs text-slate-400 dark:text-white/35">
                sejak {new Date(r.periodStart).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                {r.periodEnd ? ` sampai ${new Date(r.periodEnd).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}` : ' · masih menjabat'}
              </p>
            </div>
            {r.skUrl && <a href={r.skUrl} target="_blank" rel="noreferrer" className="text-xs text-teal-600 underline">SK</a>}
            {isPengurus && r.active && (
              <button disabled={!!busy}
                onClick={() => act(`end${r.id}`, () => request(`/coop/pengurus/roles/${r.id}/end`, { method: 'POST', body: JSON.stringify({}) }),
                  'Periode ditutup — riwayat tetap tersimpan selamanya.')}
                className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-white/15 disabled:opacity-50">
                Akhiri periode
              </button>
            )}
          </div>
        ))}

        {isPengurus && allMembers.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-white/15 px-3 py-2">
            <select value={appointee} onChange={(e) => setAppointee(e.target.value)}
              className="px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-white/10 bg-transparent">
              <option value="">— pilih anggota —</option>
              {allMembers.map((am) => (
                <option key={am.id} value={am.id}>{am.user.name} {am.memberNo ? `(${am.memberNo})` : ''}</option>
              ))}
            </select>
            <select value={appointRole} onChange={(e) => setAppointRole(e.target.value)}
              className="px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-white/10 bg-transparent">
              {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button disabled={!!busy || !appointee}
              onClick={() => act('appt', () => request('/coop/pengurus/roles', {
                method: 'POST', body: JSON.stringify({ memberId: appointee, role: appointRole }),
              }), 'Penetapan tercatat di register peran.')}
              className="px-3 py-1.5 text-xs rounded-lg bg-teal-600 text-white font-medium disabled:opacity-50">
              Tetapkan
            </button>
            <p className="w-full text-[11px] text-slate-400 dark:text-white/35">
              Pengawas tidak dapat merangkap pengurus; pelindung tidak memegang peran lain — sistem menolaknya, bukan sekadar etika.
            </p>
          </div>
        )}
      </div>

      {/* ─── Register veto ─── */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-500 dark:text-white/45 uppercase tracking-wide flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5" /> Register veto Majelis Pelindung
        </p>
        <p className="text-[11px] text-slate-400 dark:text-white/35">
          Pelindung menjaga ruh koperasi tanpa hak ekonomi. Veto selalu tertulis dan permanen — apa yang diveto, kapan, oleh siapa.
        </p>
        {vetoes.length === 0 && (
          <p className="text-xs text-slate-400 dark:text-white/35">Belum ada veto — semoga tidak pernah perlu.</p>
        )}
        {vetoes.map((v) => (
          <div key={v.id} className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/5 px-3 py-2">
            <p className="text-sm font-medium text-slate-800 dark:text-white/85 flex items-center gap-1.5">
              <Gavel className="w-3.5 h-3.5 text-amber-600" /> {v.subjectLabel}
            </p>
            <p className="text-xs text-slate-500 dark:text-white/45 mt-0.5">{v.reason}</p>
            <p className="text-[11px] text-slate-400 dark:text-white/35 mt-1">
              oleh {v.by}{v.memberNo ? ` (${v.memberNo})` : ''} · {dt(v.createdAt)}
            </p>
          </div>
        ))}

        {iamPelindung && (
          <div className="rounded-xl border border-dashed border-amber-300 dark:border-amber-500/30 px-3 py-2 space-y-2">
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400">Anda memegang peran Pelindung — ajukan veto tertulis</p>
            <div className="flex flex-wrap gap-2">
              <select value={vetoKind} onChange={(e) => setVetoKind(e.target.value)}
                className="px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-white/10 bg-transparent">
                <option value="RESOLUTION">Resolusi</option>
                <option value="DISTRIBUSI">Distribusi hasil</option>
                <option value="AKAD">Akad penyertaan</option>
                <option value="PERAN">Penetapan peran</option>
                <option value="LAINNYA">Lainnya</option>
              </select>
              <input value={vetoLabel} onChange={(e) => setVetoLabel(e.target.value)} placeholder="Apa yang diveto — sebutkan jelas"
                className="flex-1 min-w-[180px] px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-white/10 bg-transparent" />
            </div>
            <textarea value={vetoReason} onChange={(e) => setVetoReason(e.target.value)} rows={2}
              placeholder="Alasan tertulis (minimal 20 huruf) — anggota berhak memahami pertimbangan Anda"
              className="w-full px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-white/10 bg-transparent" />
            <button disabled={!!busy}
              onClick={() => act('veto', async () => {
                await request('/coop/vetoes', {
                  method: 'POST',
                  body: JSON.stringify({ subjectKind: vetoKind, subjectLabel: vetoLabel, reason: vetoReason }),
                });
                setVetoLabel(''); setVetoReason('');
              }, 'Veto tercatat permanen dan seluruh pengurus diberitahu.')}
              className="px-3 py-1.5 text-xs rounded-lg bg-amber-600 text-white font-medium disabled:opacity-50">
              Catat veto — permanen, tidak dapat diubah
            </button>
          </div>
        )}
      </div>

      {msg && <p className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />{msg}</p>}
      {err && <p className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{err}</p>}
    </div>
  );
}
