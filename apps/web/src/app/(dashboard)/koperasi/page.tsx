'use client';

/**
 * KP-05 — Beranda koperasi KSU Digsan. Bahasa yang dipakai sengaja bahasa
 * keluarga: simpanan adalah bukti kesungguhan, bukan saldo belanja. Aplikasi
 * mencatat, tidak memegang uang — tertulis di layar, bukan fine print.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import CoopGovernance from '@/components/coop-governance';
import CoopUnits from '@/components/coop-units';
import CoopHasil from '@/components/coop-hasil';
import CoopWaris from '@/components/coop-waris';
import CoopPohon from '@/components/coop-pohon';
import CoopPanel from '@/components/coop-panel';
import {
  Home, Loader2, Upload, CheckCircle2, Clock, XCircle, Landmark, Users, BadgeCheck,
} from 'lucide-react';

type Member = {
  id: string; memberNo: string | null; status: string; roleGroup: string;
  joinedAt: string | null; canVote: boolean; createdAt: string;
};
type Entry = {
  id: string; kind: string; direction: string; amount: string;
  status: string; note: string | null; period: string | null;
  rejectNote: string | null; createdAt: string; proofUrl: string | null;
};
type Home2 = {
  member: Member | null;
  entries: Entry[];
  balance: { POKOK: number; WAJIB: number; SUKARELA: number } | null;
  settings: { pokokAmount: string; wajibAmount: string };
};

type PendingMember = {
  id: string; roleGroup: string; createdAt: string; heirName: string | null;
  user: { id: string; name: string; email: string; phone: string | null; identityVerifiedAt: string | null } | null;
};
type PendingEntry = Entry & { member: { memberNo: string | null; user: { id: string; name: string } } };

const rp = (n: number | string) => `Rp ${Number(n).toLocaleString('id-ID')}`;
const ROLE_LABEL: Record<string, string> = {
  PENDIRI: 'Pendiri', PEKERJA: 'Pekerja', KONSUMEN: 'Konsumen', INVESTOR: 'Penyerta', PENDAMPING: 'Pendamping',
};
const KIND_LABEL: Record<string, string> = { POKOK: 'Pokok', WAJIB: 'Wajib', SUKARELA: 'Sukarela' };

export default function KoperasiPage() {
  const { request } = useAuthApi();
  const [home, setHome] = useState<Home2 | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // permohonan
  const [roleGroup, setRoleGroup] = useState('KONSUMEN');
  const [declaredWni, setDeclaredWni] = useState(false);
  const [heirName, setHeirName] = useState('');
  const [heirRelation, setHeirRelation] = useState('');
  const [heirPhone, setHeirPhone] = useState('');

  // setoran
  const [kind, setKind] = useState<'POKOK' | 'WAJIB' | 'SUKARELA'>('POKOK');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<File | null>(null);
  const [direction, setDirection] = useState<'SETOR' | 'TARIK'>('SETOR');
  const proofRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setHome(await request<Home2>('/coop/me'));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await fn();
      setMsg(okMsg);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const apply = () => run(async () => {
    await request('/coop/apply', {
      method: 'POST',
      body: JSON.stringify({
        roleGroup, declaredWni,
        heirName: heirName || undefined,
        heirRelation: heirRelation || undefined,
        heirPhone: heirPhone || undefined,
      }),
    });
  }, 'Permohonan terkirim — menunggu persetujuan pengurus.');

  const deposit = () => run(async () => {
    let proofUrl: string | undefined;
    if (proof) {
      const fd = new FormData();
      fd.append('file', proof);
      const up = await request<{ url: string }>('/coop/savings/proof', { method: 'POST', body: fd } as never);
      proofUrl = up.url;
    }
    await request('/coop/savings', {
      method: 'POST',
      body: JSON.stringify({
        kind, direction, amount: Number(amount),
        note: note || undefined, proofUrl,
      }),
    });
    setAmount('');
    setNote('');
    setProof(null);
  }, direction === 'SETOR'
    ? 'Setoran tercatat — menunggu konfirmasi bendahara. Transferlah ke rekening resmi koperasi.'
    : 'Penarikan diajukan — menunggu persetujuan bendahara.');

  if (!home) {
    return <div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin text-teal-600" /></div>;
  }

  const m = home.member;
  const isAnggota = m?.status === 'ANGGOTA';

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2"
          style={{ fontFamily: 'var(--font-space-grotesk, Space Grotesk, sans-serif)' }}>
          <Home className="w-6 h-6 text-teal-600" /> KSU Digsan
        </h1>
        <p className="text-slate-500 dark:text-white/50 mt-1 text-sm">
          Koperasi Serba Usaha Multi Pihak — usaha bersama berdasar asas kekeluargaan.
        </p>
      </div>

      <div className="rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 px-4 py-3 text-xs text-slate-500 dark:text-white/45 leading-relaxed">
        <strong className="text-slate-600 dark:text-white/60">Batas keras koperasi digital ini:</strong> aplikasi mencatat,
        tidak memegang apalagi mengalirkan uang. Simpanan disetor ke rekening resmi koperasi, dan setiap catatan
        dikonfirmasi bendahara — dua mata untuk setiap rupiah.
      </div>

      {/* ─── Belum mendaftar ─── */}
      {!m && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-5 space-y-4">
          <p className="font-semibold text-slate-800 dark:text-white/85">Menjadi anggota keluarga usaha</p>
          <p className="text-sm text-slate-500 dark:text-white/50 leading-relaxed">
            Satu anggota satu suara — modal tidak membeli kuasa. Keanggotaan dapat diwariskan:
            isi ahli waris agar hak Anda tidak pernah hilang diam-diam.
          </p>

          <select value={roleGroup} onChange={(e) => setRoleGroup(e.target.value)}
            className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-transparent">
            <option value="KONSUMEN">Konsumen — memakai produk/jasa koperasi</option>
            <option value="PEKERJA">Pekerja — bekerja di dalam koperasi/anak usaha</option>
            <option value="INVESTOR">Penyerta — menyokong anak usaha dengan akad bagi hasil</option>
            <option value="PENDAMPING">Pendamping — penasihat/pelindung keluarga usaha</option>
          </select>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input value={heirName} onChange={(e) => setHeirName(e.target.value)} placeholder="Nama ahli waris"
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
            <input value={heirRelation} onChange={(e) => setHeirRelation(e.target.value)} placeholder="Hubungan"
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
            <input value={heirPhone} onChange={(e) => setHeirPhone(e.target.value)} placeholder="HP ahli waris"
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
          </div>

          <label className="flex items-start gap-2 text-sm text-slate-600 dark:text-white/60">
            <input type="checkbox" checked={declaredWni} onChange={(e) => setDeclaredWni(e.target.checked)}
              className="mt-1 accent-teal-600" />
            <span>Saya menyatakan saya warga negara Indonesia dan data yang saya berikan benar.
              Saya memahami bahwa permohonan ini akan ditinjau pengurus.</span>
          </label>

          <button onClick={apply} disabled={busy || !declaredWni}
            className="w-full px-4 py-2.5 text-sm font-medium rounded-xl bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40">
            Ajukan permohonan anggota
          </button>
          <p className="text-xs text-slate-400 dark:text-white/35">
            Syarat: identitas terverifikasi (KTP). Bila belum, selesaikan dulu di{' '}
            <a href="/verifikasi" className="underline">halaman Verifikasi</a>.
          </p>
        </div>
      )}

      {/* ─── Menunggu persetujuan ─── */}
      {m?.status === 'CALON' && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-5 flex items-start gap-3">
          <Clock className="w-6 h-6 text-amber-600 shrink-0" />
          <div>
            <p className="font-semibold text-amber-800 dark:text-amber-300">Permohonan sedang ditinjau pengurus</p>
            <p className="text-sm text-amber-700 dark:text-amber-400/80 mt-1">
              Diajukan {new Date(m.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
              {' '}sebagai kelompok {ROLE_LABEL[m.roleGroup] ?? m.roleGroup}.
            </p>
          </div>
        </div>
      )}
      {m?.status === 'DITOLAK' && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
          Permohonan sebelumnya belum dapat diterima — silakan ajukan ulang dengan perbaikan (formulir di bawah).
        </div>
      )}
      {m?.status === 'DITOLAK' && null}

      {/* ─── Kartu anggota ─── */}
      {isAnggota && (
        <div className="rounded-2xl bg-gradient-to-br from-teal-700 to-teal-900 text-white p-5 space-y-3 shadow-lg">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-widest text-teal-200">Kartu Anggota — KSU Digsan</p>
            <BadgeCheck className="w-5 h-5 text-teal-200" />
          </div>
          <p className="text-2xl font-bold tracking-wide" style={{ fontFamily: 'var(--font-space-grotesk, monospace)' }}>
            {m.memberNo}
          </p>
          <div className="flex items-center justify-between text-xs text-teal-100/80">
            <span>{ROLE_LABEL[m.roleGroup] ?? m.roleGroup}{m.canVote ? ' · berhak suara' : ''}</span>
            <span>sejak {m.joinedAt ? new Date(m.joinedAt).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }) : '-'}</span>
          </div>
        </div>
      )}

      {/* ─── Buku simpanan ─── */}
      {isAnggota && home.balance && (
        <>
          <div className="grid grid-cols-3 gap-3">
            {(['POKOK', 'WAJIB', 'SUKARELA'] as const).map((k) => (
              <div key={k} className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 text-center">
                <p className="text-xs text-slate-400 dark:text-white/40">{KIND_LABEL[k]}</p>
                <p className="text-lg font-bold text-slate-800 dark:text-white/85 mt-1">{rp(home.balance![k])}</p>
                {k !== 'SUKARELA' && <p className="text-[10px] text-slate-400 mt-0.5">tidak dapat ditarik selama menjadi anggota</p>}
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-5 space-y-3">
            <p className="font-semibold text-slate-800 dark:text-white/85 flex items-center gap-2">
              <Landmark className="w-4 h-4 text-teal-600" /> Catat simpanan
            </p>
            <div className="grid grid-cols-2 gap-2">
              <select value={direction} onChange={(e) => setDirection(e.target.value as never)}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent">
                <option value="SETOR">Setoran</option>
                <option value="TARIK">Penarikan (sukarela)</option>
              </select>
              <select value={kind} onChange={(e) => setKind(e.target.value as never)}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent">
                <option value="POKOK">Pokok — sekali seumur keanggotaan ({rp(home.settings.pokokAmount)})</option>
                <option value="WAJIB">Wajib — bulanan ({rp(home.settings.wajibAmount)})</option>
                <option value="SUKARELA">Sukarela — bebas</option>
              </select>
            </div>
            {direction === 'TARIK' && kind !== 'SUKARELA' && (
              <p className="text-xs text-amber-700 bg-amber-50 dark:bg-amber-500/10 rounded-lg px-3 py-2">
                Hanya simpanan sukarela yang dapat ditarik — pokok dan wajib adalah bukti kesungguhan, bukan tabungan.
              </p>
            )}
            <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
              placeholder="Nominal (Rp)" inputMode="numeric"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
            <input value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="Catatan (opsional)"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
            <input ref={proofRef} type="file" accept="image/*" className="hidden" onChange={(e) => setProof(e.target.files?.[0] ?? null)} />
            <button onClick={() => proofRef.current?.click()}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-dashed border-slate-300 dark:border-white/20 text-slate-600 dark:text-white/60">
              <Upload className="w-4 h-4" /> {proof ? `Bukti: ${proof.name}` : 'Unggah bukti transfer'}
            </button>
            <button onClick={deposit}
              disabled={busy || !amount || Number(amount) <= 0 || (direction === 'TARIK' && kind !== 'SUKARELA')}
              className="w-full px-4 py-2.5 text-sm font-medium rounded-xl bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40">
              {busy ? 'Mencatat…' : 'Catat — lalu menunggu konfirmasi bendahara'}
            </button>
          </div>

          {/* riwayat */}
          <div className="space-y-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-white/70">Riwayat buku simpanan</p>
            {home.entries.length === 0 && (
              <p className="text-xs text-slate-400 dark:text-white/35">Belum ada catatan — mulailah dari simpanan pokok.</p>
            )}
            {home.entries.map((e) => (
              <div key={e.id} className="rounded-xl border border-slate-200 dark:border-white/10 px-4 py-3 flex items-center gap-3">
                {e.status === 'DIKONFIRMASI' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  : e.status === 'DITOLAK' ? <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  : <Clock className="w-4 h-4 text-amber-500 shrink-0" />}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-800 dark:text-white/85">
                    {e.direction === 'SETOR' ? 'Setoran' : 'Penarikan'} {KIND_LABEL[e.kind] ?? e.kind}
                    {e.period ? ` · ${e.period}` : ''} — {rp(e.amount)}
                  </p>
                  <p className="text-xs text-slate-400 dark:text-white/35">
                    {new Date(e.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                    {e.status === 'MENUNGGU' ? ' · menunggu bendahara' : ''}
                    {e.status === 'DITOLAK' && e.rejectNote ? ` · ditolak: ${e.rejectNote}` : ''}
                  </p>
                </div>
                {e.proofUrl && (
                  <a href={e.proofUrl} target="_blank" rel="noreferrer" className="text-xs text-teal-600 underline shrink-0">bukti</a>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <PengurusPanel request={request} />
      <CoopUnits request={request} />

      <CoopHasil request={request} />

      <CoopWaris request={request} />

      <CoopPohon request={request} />

      <CoopPanel request={request} />

      <CoopGovernance request={request} isAnggota={isAnggota} myMemberId={m?.id ?? null} />

      {msg && <p className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2">{msg}</p>}
      {error && <p className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{error}</p>}
    </div>
  );
}

/** Panel pengurus — permohonan anggota + konfirmasi simpanan. Hanya tampil bila berhak. */
function PengurusPanel({ request }: { request: <T>(path: string, init?: RequestInit) => Promise<T> }) {
  const [members, setMembers] = useState<PendingMember[] | null>(null);
  const [entries, setEntries] = useState<PendingEntry[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const [mm, ee] = await Promise.all([
        request<PendingMember[]>('/coop/pengurus/members'),
        request<PendingEntry[]>('/coop/pengurus/entries'),
      ]);
      setMembers(mm);
      setEntries(ee);
    } catch {
      setMembers(null); // bukan pengurus — panel memang tidak untuk semua orang
    }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  if (!members) return null;

  const act = async (key: string, fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(key);
    setMsg('');
    setErr('');
    try {
      await fn();
      setMsg(okMsg);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-white/10">
      <p className="font-semibold text-slate-800 dark:text-white/85 flex items-center gap-2">
        <Users className="w-4 h-4 text-teal-600" /> Meja pengurus
      </p>

      {members.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-white/45 uppercase tracking-wide">Permohonan anggota ({members.length})</p>
          {members.map((pm) => (
            <div key={pm.id} className="rounded-xl border border-slate-200 dark:border-white/10 p-4 space-y-2">
              <p className="text-sm font-medium">{pm.user?.name ?? '-'}
                <span className="text-xs font-normal text-slate-400 ml-2">
                  {ROLE_LABEL[pm.roleGroup]} · {pm.user?.email}
                  {pm.user?.identityVerifiedAt ? ' · KTP terverifikasi' : ' · belum terverifikasi'}
                </span>
              </p>
              {pm.heirName && <p className="text-xs text-slate-400">ahli waris: {pm.heirName}</p>}
              <div className="flex gap-2">
                <input value={notes[pm.id] ?? ''} onChange={(e) => setNotes({ ...notes, [pm.id]: e.target.value })}
                  placeholder="Catatan (wajib bila menolak)"
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
                <button disabled={busy === pm.id}
                  onClick={() => act(pm.id, () => request(`/coop/pengurus/members/${pm.id}/approve`, { method: 'POST', body: '{}' }), 'Anggota disetujui — nomor anggota terbit.')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white disabled:opacity-40">
                  Setujui
                </button>
                <button disabled={busy === pm.id || !(notes[pm.id] ?? '').trim()}
                  onClick={() => act(pm.id, () => request(`/coop/pengurus/members/${pm.id}/reject`, { method: 'POST', body: JSON.stringify({ note: notes[pm.id] }) }), 'Permohonan ditolak dengan catatan.')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-600 text-white disabled:opacity-40">
                  Tolak
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {entries && entries.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-white/45 uppercase tracking-wide">Konfirmasi simpanan ({entries.length})</p>
          {entries.map((en) => (
            <div key={en.id} className="rounded-xl border border-slate-200 dark:border-white/10 p-4 space-y-2">
              <p className="text-sm font-medium">
                {en.direction === 'SETOR' ? 'Setoran' : 'Penarikan'} {KIND_LABEL[en.kind]} — {rp(en.amount)}
                <span className="text-xs font-normal text-slate-400 ml-2">
                  {en.member.user.name} ({en.member.memberNo ?? 'calon'})
                </span>
              </p>
              {en.note && <p className="text-xs text-slate-400 italic">&ldquo;{en.note}&rdquo;</p>}
              {en.proofUrl && <a href={en.proofUrl} target="_blank" rel="noreferrer" className="text-xs text-teal-600 underline">lihat bukti transfer</a>}
              <div className="flex gap-2">
                <input value={notes[en.id] ?? ''} onChange={(e) => setNotes({ ...notes, [en.id]: e.target.value })}
                  placeholder="Catatan (wajib bila menolak)"
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />
                <button disabled={busy === en.id}
                  onClick={() => act(en.id, () => request(`/coop/pengurus/entries/${en.id}/confirm`, { method: 'POST', body: '{}' }), 'Simpanan terkonfirmasi — saldo buku berubah.')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white disabled:opacity-40">
                  Konfirmasi
                </button>
                <button disabled={busy === en.id || !(notes[en.id] ?? '').trim()}
                  onClick={() => act(en.id, () => request(`/coop/pengurus/entries/${en.id}/reject`, { method: 'POST', body: JSON.stringify({ note: notes[en.id] }) }), 'Entri ditolak dengan catatan.')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-600 text-white disabled:opacity-40">
                  Tolak
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {members.length === 0 && entries?.length === 0 && (
        <p className="text-xs text-slate-400 dark:text-white/35">Tidak ada antrean — semua permohonan dan bukti sudah diproses.</p>
      )}

      {msg && <p className="text-xs text-emerald-700">{msg}</p>}
      {err && <p className="text-xs text-rose-600">{err}</p>}
    </div>
  );
}
