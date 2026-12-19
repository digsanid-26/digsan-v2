'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import MemberAiButton from '@/app/components/MemberAiButton';
import { mediaUrl } from '@/lib/media';
import { Coins, ArrowRightLeft, ShieldCheck, ShieldOff, Loader2, Sparkles } from 'lucide-react';

type HistoryRow = {
  id: string; amount: number; kind: string; taskKey: string | null;
  expiresAt: string | null; createdAt: string;
};
type Wallet = {
  balance: number;
  history: HistoryRow[];
  exchange: { pointsPerCredit: number; dailyLimit: number; monthlyLimit: number };
  quota: { monthlyCredits: number };
};
type MemberTask = {
  taskKey: string; creditsNeeded: number; balance: number; sufficient: boolean;
  consented: boolean; audience: string; modality: string;
};

const KIND_LABEL: Record<string, string> = {
  quota_grant: 'Kuota bulanan',
  quota_expire: 'Kuota hangus',
  exchange: 'Tukar poin',
  reserve: 'Pemakaian',
  settle: 'Pengembalian selisih',
  refund: 'Pengembalian penuh',
  admin_adjust: 'Penyesuaian admin',
};

// Tugas anggota yang tersedia saat ini.
const MEMBER_TASKS = [
  { key: 'member.bio.write', label: 'Bantu tulis bio profil', desc: 'AI merapikan bio Anda dengan Bahasa Indonesia yang hangat.' },
  { key: 'member.card', label: 'Kartu ucapan keluarga', desc: 'Teks ucapan untuk momen keluarga — Lebaran, ulang tahun, dan lainnya.' },
  { key: 'member.photo.restore', label: 'Pulihkan foto lama', desc: 'Perbaiki goresan, pertajam, dan warnai foto hitam-putih.' },
  { key: 'member.avatar.style', label: 'Avatar bergaya', desc: 'Avatar profil dari foto diri sendiri — ilustrasi, cat air, batik, kartun.' },
  { key: 'member.family.story', label: 'Kisah keluarga', desc: 'Kisah naratif dari fakta silsilah Anda — hubungan tidak ditebak.' },
  { key: 'member.oral.history', label: 'Sejarah lisan', desc: 'Rekaman cerita ditranskripsikan dan dirapikan menjadi catatan.' },
  { key: 'member.memorial.draft', label: 'Draf kenangan Persemayaman', desc: 'Teks khidmat untuk mengenang almarhum/ah.' },
  { key: 'member.translate', label: 'Terjemahan dokumen', desc: 'Jawa, Sunda, Belanda lama ke Bahasa Indonesia.' },
];

export default function KreditAiPage() {
  const { request } = useAuthApi();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [error, setError] = useState('');
  const [points, setPoints] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [tasks, setTasks] = useState<Record<string, MemberTask>>({});
  const [busyConsent, setBusyConsent] = useState('');
  const [momen, setMomen] = useState('Lebaran');
  const [untuk, setUntuk] = useState('');
  const [catatan, setCatatan] = useState('');
  const [kartu, setKartu] = useState('');
  const [namaSaya, setNamaSaya] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoSubject, setPhotoSubject] = useState<'self' | 'child_in_custody' | 'managed_person'>('self');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [restored, setRestored] = useState<{ url: string; originalUrl: string } | null>(null);
  const [photoConsentNeeded, setPhotoConsentNeeded] = useState(false);
  const [photoMode, setPhotoMode] = useState<'restore' | 'avatar'>('restore');
  const [avatarStyle, setAvatarStyle] = useState('ilustrasi');
  const [story, setStory] = useState('');
  const [storyBusy, setStoryBusy] = useState(false);
  const [storyConsentNeeded, setStoryConsentNeeded] = useState(false);
  const [trTeks, setTrTeks] = useState('');
  const [trDari, setTrDari] = useState('Jawa');
  const [trHasil, setTrHasil] = useState('');
  const [memNama, setMemNama] = useState('');
  const [memFakta, setMemFakta] = useState('');
  const [memKenangan, setMemKenangan] = useState('');
  const [memHasil, setMemHasil] = useState('');
  // Sejarah lisan (AI-21)
  type OralTarget = { id: string; displayName: string; relation?: string | null };
  type OralNote = { id: string; text: string; audioUrl: string | null; createdAt: string };
  const [oralTargets, setOralTargets] = useState<OralTarget[]>([]);
  const [oralPerson, setOralPerson] = useState('');
  const [oralTeller, setOralTeller] = useState('');
  const [oralFile, setOralFile] = useState<File | null>(null);
  const [oralBusy, setOralBusy] = useState(false);
  const [oralNotes, setOralNotes] = useState<OralNote[]>([]);
  const [oralConsentNeeded, setOralConsentNeeded] = useState(false);

  const load = useCallback(async () => {
    try {
      const w = await request('/ai/wallet');
      setWallet((w as { data?: Wallet }).data ?? (w as Wallet));
    } catch (e) { setError((e as Error).message); }
  }, [request]);

  const loadEstimates = useCallback(async () => {
    const out: Record<string, MemberTask> = {};
    for (const t of MEMBER_TASKS) {
      try {
        const r = await request(`/ai/estimate/${t.key}`);
        out[t.key] = ((r as { data?: MemberTask }).data ?? r) as MemberTask;
      } catch { /* tugas belum aktif */ }
    }
    setTasks(out);
  }, [request]);

  useEffect(() => { load(); loadEstimates(); }, [load, loadEstimates]);

  // Daftar subjek cerita: diri sendiri + profil yang dikelola
  useEffect(() => {
    (async () => {
      try {
        const r = await request('/genealogy/me/stewardships');
        const d = (r as { data?: { me?: { personId: string } | null; persons?: { id: string; displayName: string; relation?: string | null }[] } }).data
          ?? (r as { me?: { personId: string } | null; persons?: { id: string; displayName: string; relation?: string | null }[] });
        const targets: OralTarget[] = [];
        if (d.me?.personId) targets.push({ id: d.me.personId, displayName: 'Diri saya sendiri' });
        for (const p of d.persons ?? []) targets.push({ id: p.id, displayName: p.displayName, relation: p.relation });
        setOralTargets(targets);
        if (targets.length && !oralPerson) setOralPerson(targets[0].id);
      } catch { /* silsilah belum ada — seksi ini tidak bisa dipakai */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const loadOralNotes = useCallback(async (personId: string) => {
    if (!personId) { setOralNotes([]); return; }
    try {
      const r = await request(`/ai/oral-history/${personId}`);
      setOralNotes(((r as { data?: OralNote[] }).data ?? r) as OralNote[]);
    } catch { setOralNotes([]); }
  }, [request]);

  useEffect(() => { loadOralNotes(oralPerson); }, [oralPerson, loadOralNotes]);

  const doOralHistory = async () => {
    if (!oralFile || !oralPerson || oralBusy) return;
    setOralBusy(true); setError(''); setOralConsentNeeded(false);
    try {
      const { getTokens } = await import('@/lib/auth');
      const fd = new FormData();
      fd.append('file', oralFile);
      fd.append('personId', oralPerson);
      if (oralTeller.trim()) fd.append('storyteller', oralTeller.trim());
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/ai/oral-history`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getTokens()?.accessToken ?? ''}` },
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as { message?: string }).message ?? 'Transkripsi gagal');
      setOralFile(null); setOralTeller('');
      await loadOralNotes(oralPerson);
      load();
      setMsg('Cerita tersimpan sebagai catatan di profil — audio asli tetap dapat diputar.');
    } catch (e) {
      const m = (e as Error).message;
      if (/persetujuan/i.test(m)) setOralConsentNeeded(true);
      setError(m);
    } finally { setOralBusy(false); }
  };

  const doStory = async () => {
    if (storyBusy) return;
    setStoryBusy(true); setError(''); setStory(''); setStoryConsentNeeded(false);
    try {
      const r = await request('/ai/story', { method: 'POST', body: '{}' });
      const d = (r as { data?: { story: string } }).data ?? (r as { story: string });
      setStory(d.story ?? '');
      load();
    } catch (e) {
      const m = (e as Error).message;
      if (/persetujuan/i.test(m)) setStoryConsentNeeded(true);
      setError(m);
    } finally { setStoryBusy(false); }
  };

  const doRestore = async (mode: 'restore' | 'avatar') => {
    if (!photoFile || photoBusy) return;
    setPhotoBusy(true); setError(''); setRestored(null); setPhotoConsentNeeded(false); setPhotoMode(mode);
    try {
      // 1. unggah foto asli (tidak pernah diubah)
      // unggah memakai fetch langsung — FormData butuh boundary multipart, bukan JSON
      const { getTokens } = await import('@/lib/auth');
      const fd = new FormData();
      fd.append('file', photoFile);
      const upRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/ai/photo/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getTokens()?.accessToken ?? ''}` },
        body: fd,
      });
      const upJson = await upRes.json().catch(() => ({}));
      if (!upRes.ok) throw new Error((upJson as { message?: string }).message ?? 'Gagal mengunggah foto');
      const asset = ((upJson as { data?: { id: string } }).data ?? upJson) as { id: string };
      // 2. pulihkan, atau buat avatar (hanya foto diri sendiri)
      const r = mode === 'restore'
        ? await request('/ai/photo/restore', { method: 'POST', body: JSON.stringify({ mediaAssetId: asset.id, subject: photoSubject }) })
        : await request('/ai/photo/avatar', { method: 'POST', body: JSON.stringify({ mediaAssetId: asset.id, style: avatarStyle }) });
      const d = (r as { data?: { url: string; originalUrl: string } }).data ?? (r as { url: string; originalUrl: string });
      setRestored(d);
      load();
    } catch (e) {
      const m = (e as Error).message;
      if (/persetujuan/i.test(m)) setPhotoConsentNeeded(true);
      setError(m);
    } finally { setPhotoBusy(false); }
  };

  const doExchange = async () => {
    const p = parseInt(points, 10);
    if (!p || busy) return;
    setBusy(true); setError(''); setMsg('');
    try {
      const r = await request('/ai/wallet/exchange', { method: 'POST', body: JSON.stringify({ points: p }) });
      const d = (r as { data?: { credits: number } }).data ?? (r as { credits: number });
      setMsg(`${d.credits} Kredit AI ditambahkan ke dompet Anda.`);
      setPoints('');
      await load(); await loadEstimates();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const toggleConsent = async (taskKey: string, consented: boolean) => {
    if (busyConsent) return;
    setBusyConsent(taskKey); setError('');
    try {
      if (consented) await request(`/ai/consent/${taskKey}`, { method: 'DELETE' });
      else await request('/ai/consent', { method: 'POST', body: JSON.stringify({ taskKey }) });
      await loadEstimates();
    } catch (e) { setError((e as Error).message); } finally { setBusyConsent(''); }
  };

  const card = 'rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-white/5';
  const input = 'rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/10 dark:bg-black/20 dark:text-white';

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Dompet Kredit AI</h1>
        <p className="text-sm text-slate-500 dark:text-white/50">
          Kredit AI dipakai untuk fitur pintar seperti penulisan bio dan foto keluarga.
          Satu arah — kredit tidak bisa ditukar kembali menjadi poin atau uang.
        </p>
      </div>

      {error && <div className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</div>}
      {msg && <div className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{msg}</div>}

      {/* Saldo */}
      <div className={card + ' flex items-center gap-4'}>
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-500/20">
          <Coins className="text-amber-600 dark:text-amber-300" size={22} />
        </div>
        <div>
          <p className="text-3xl font-bold text-slate-900 dark:text-white">{wallet ? wallet.balance : '…'} <span className="text-base font-medium text-slate-500">kredit</span></p>
          <p className="text-xs text-slate-500 dark:text-white/50">
            {wallet?.quota.monthlyCredits ? `Kuota gratis ${wallet.quota.monthlyCredits} kredit/bulan (hangus akhir bulan) · ` : ''}
            Kredit hasil tukar berlaku 12 bulan
          </p>
        </div>
      </div>

      {/* Tukar poin */}
      <div className={card}>
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><ArrowRightLeft size={15} /> Tukar poin menjadi kredit</h2>
        {wallet && wallet.exchange.pointsPerCredit > 0 ? (
          <>
            <p className="mb-3 text-xs text-slate-500 dark:text-white/50">
              Kurs: {wallet.exchange.pointsPerCredit} poin = 1 kredit · batas {wallet.exchange.dailyLimit} kredit/hari, {wallet.exchange.monthlyLimit} kredit/bulan.
              Hanya poin yang dapat ditukar — poin Ibadah tidak pernah ikut.
            </p>
            <div className="flex items-center gap-2">
              <input value={points} onChange={(e) => setPoints(e.target.value.replace(/\D/g, ''))} placeholder={`kelipatan ${wallet.exchange.pointsPerCredit}`} className={input + ' w-44'} />
              <button onClick={doExchange} disabled={busy || !points} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                {busy && <Loader2 size={13} className="animate-spin" />} Tukar
              </button>
              {points && wallet.exchange.pointsPerCredit > 0 && parseInt(points, 10) >= wallet.exchange.pointsPerCredit && (
                <span className="text-xs text-slate-500">= {Math.floor(parseInt(points, 10) / wallet.exchange.pointsPerCredit)} kredit</span>
              )}
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-500 dark:text-white/50">Penukaran belum dibuka — pengelola belum menetapkan kurs.</p>
        )}
      </div>

      {/* Fitur + persetujuan + estimasi biaya */}
      <div className={card}>
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><Sparkles size={15} /> Fitur AI untuk Anda</h2>
        <p className="mb-3 text-xs text-slate-500 dark:text-white/50">
          Perkiraan biaya selalu ditampilkan sebelum Anda memakai fitur. Data Anda diproses penyedia AI
          pihak ketiga (mode tanpa penyimpanan) — berikan persetujuan per fitur, bisa dicabut kapan saja.
        </p>
        <div className="space-y-3">
          {MEMBER_TASKS.map((t) => {
            const est = tasks[t.key];
            return (
              <div key={t.key} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 p-3 dark:border-white/5">
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-white">{t.label}</p>
                  <p className="text-xs text-slate-500 dark:text-white/50">{t.desc}</p>
                  {est && (
                    <p className="mt-1 text-xs text-amber-600 dark:text-amber-300">
                      Perkiraan {est.creditsNeeded} kredit/pemakaian{!est.sufficient && ' — saldo tidak cukup'}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => toggleConsent(t.key, Boolean(est?.consented))}
                  disabled={busyConsent === t.key || !est}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${est?.consented ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-white/70' : 'bg-emerald-600 text-white'}`}
                >
                  {busyConsent === t.key ? <Loader2 size={12} className="animate-spin" /> : est?.consented ? <ShieldOff size={12} /> : <ShieldCheck size={12} />}
                  {est?.consented ? 'Cabut persetujuan' : 'Setujui pemrosesan'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Kartu ucapan (AI-18) */}
      <div className={card}>
        <h2 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">Buat kartu ucapan</h2>
        <p className="mb-3 text-xs text-slate-500 dark:text-white/50">Teks ucapan siap kirim untuk keluarga — tinggal salin.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <select value={momen} onChange={(e) => setMomen(e.target.value)} className={input}>
            {['Lebaran', 'Natal', 'Imlek', 'Nyepi', 'Waisak', 'Ulang tahun', 'Pernikahan', 'Duka cita'].map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <input value={untuk} onChange={(e) => setUntuk(e.target.value)} placeholder="Untuk (mis. Bude Painem)" className={input} />
          <input value={namaSaya} onChange={(e) => setNamaSaya(e.target.value)} placeholder="Dari (nama Anda)" className={input} />
          <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan tambahan (boleh kosong)" className={input} />
        </div>
        <div className="mt-3">
          <MemberAiButton
            taskKey="member.card"
            label="Tulis ucapan"
            disabled={!untuk.trim() || !namaSaya.trim()}
            vars={() => ({ momen, untuk, dari: namaSaya, catatan: catatan || '-' })}
            onResult={(text) => setKartu(text)}
          />
        </div>
        {kartu && (
          <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-black/30">
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 dark:text-white/90">{kartu}</pre>
            <button onClick={() => navigator.clipboard.writeText(kartu)} className="mt-2 text-xs text-emerald-600 underline">Salin</button>
          </div>
        )}
      </div>

      {/* Pemulihan foto (AI-19) */}
      <div className={card}>
        <h2 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">Pulihkan foto lama</h2>
        <p className="mb-3 text-xs text-slate-500 dark:text-white/50">
          Perbaiki goresan, pertajam, dan warnai foto hitam-putih. Foto asli tetap tersimpan utuh;
          hasil berlabel "Dipulihkan dengan AI". Hanya foto diri sendiri, anak yang diwalikan,
          atau profil yang Anda kelola — tukar wajah tidak tersedia.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} className="text-xs text-slate-500" />
          <select value={photoSubject} onChange={(e) => setPhotoSubject(e.target.value as typeof photoSubject)} className={input}>
            <option value="self">Foto diri sendiri</option>
            <option value="child_in_custody">Anak yang diwalikan</option>
            <option value="managed_person">Profil yang saya kelola</option>
          </select>
          <button onClick={() => doRestore('restore')} disabled={!photoFile || photoBusy} className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50">
            {photoBusy && photoMode === 'restore' && <Loader2 size={12} className="animate-spin" />} Pulihkan
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 dark:border-white/5">
          <span className="text-xs text-slate-500 dark:text-white/50">Atau jadikan avatar (hanya foto diri sendiri):</span>
          <select value={avatarStyle} onChange={(e) => setAvatarStyle(e.target.value)} className={input}>
            <option value="ilustrasi">Ilustrasi</option>
            <option value="cat_air">Cat air</option>
            <option value="batik">Bingkai batik</option>
            <option value="kartun">Kartun 3D</option>
          </select>
          <button onClick={() => doRestore('avatar')} disabled={!photoFile || photoBusy} className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50">
            {photoBusy && photoMode === 'avatar' && <Loader2 size={12} className="animate-spin" />} Buat avatar
          </button>
        </div>
        {photoConsentNeeded && (
          <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-300">
            Berikan persetujuan untuk "{photoMode === 'restore' ? 'Pulihkan foto lama' : 'Avatar bergaya'}" di bagian Fitur AI untuk Anda di atas, lalu ulangi.
          </p>
        )}
        {restored && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <p className="mb-1 text-[10px] text-slate-400">Asli</p>
              <img src={mediaUrl(restored.originalUrl)} alt="asli" className="w-full rounded-lg border border-slate-200 dark:border-white/10" />
            </div>
            <div>
              <p className="mb-1 text-[10px] text-violet-500">{photoMode === 'restore' ? 'Dipulihkan dengan AI' : 'Dibuat dengan AI'}</p>
              <img src={mediaUrl(restored.url)} alt="dipulihkan" className="w-full rounded-lg border border-violet-200 dark:border-violet-500/30" />
            </div>
          </div>
        )}
      </div>

      {/* Kisah keluarga (AI-20) */}
      <div className={card}>
        <h2 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">Kisah keluarga</h2>
        <p className="mb-3 text-xs text-slate-500 dark:text-white/50">
          AI menulis kisah dari silsilah Anda sendiri — hubungan dihitung dari pohon, bukan ditebak.
          Orang hidup ber-privasi PRIVATE tidak pernah disertakan.
        </p>
        <button onClick={doStory} disabled={storyBusy} className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50">
          {storyBusy && <Loader2 size={12} className="animate-spin" />} Tulis kisah keluarga saya
        </button>
        {storyConsentNeeded && (
          <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-300">
            Berikan persetujuan untuk "Kisah keluarga" di bagian Fitur AI untuk Anda di atas, lalu ulangi.
          </p>
        )}
        {story && (
          <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-black/30">
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 dark:text-white/90">{story}</pre>
            <button onClick={() => navigator.clipboard.writeText(story)} className="mt-2 text-xs text-emerald-600 underline">Salin</button>
          </div>
        )}
      </div>

      {/* Sejarah lisan (AI-21) */}
      <div className={card}>
        <h2 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">Sejarah lisan</h2>
        <p className="mb-3 text-xs text-slate-500 dark:text-white/50">
          Unggah rekaman cerita keluarga — AI mentranskripsikan dan merapikannya menjadi catatan naratif
          yang tertaut di profil. Rekaman asli tetap tersimpan dan dapat diputar ulang; AI tidak menambah fakta.
        </p>
        {oralTargets.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-white/50">Isi silsilah keluarga Anda lebih dulu untuk memakai fitur ini.</p>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <select value={oralPerson} onChange={(e) => setOralPerson(e.target.value)} className={input}>
                {oralTargets.map((t) => (
                  <option key={t.id} value={t.id}>{t.displayName}{t.relation ? ` (${t.relation})` : ''}</option>
                ))}
              </select>
              <input value={oralTeller} onChange={(e) => setOralTeller(e.target.value)} placeholder="Pencerita (mis. Eyang Painem)" className={input} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input type="file" accept="audio/*,video/mp4" onChange={(e) => setOralFile(e.target.files?.[0] ?? null)} className="text-xs text-slate-500" />
              <button onClick={doOralHistory} disabled={!oralFile || oralBusy} className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50">
                {oralBusy && <Loader2 size={12} className="animate-spin" />} Unggah &amp; transkripsikan
              </button>
            </div>
            {oralConsentNeeded && (
              <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-300">
                Berikan persetujuan untuk "Sejarah lisan" di bagian Fitur AI untuk Anda di atas, lalu ulangi.
              </p>
            )}
            {oralNotes.length > 0 && (
              <div className="mt-3 space-y-2">
                <p className="text-xs font-medium text-slate-600 dark:text-white/70">Catatan tersimpan ({oralNotes.length})</p>
                {oralNotes.map((n) => (
                  <div key={n.id} className="rounded-lg bg-slate-50 p-3 dark:bg-black/30">
                    <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 dark:text-white/90">{n.text}</pre>
                    <div className="mt-2 flex items-center gap-3">
                      {n.audioUrl && <audio controls preload="none" src={mediaUrl(n.audioUrl)} className="h-8 w-56" />}
                      <span className="text-[10px] text-slate-400">{new Date(n.createdAt).toLocaleString('id-ID')}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Terjemahan + Persemayaman (AI-22) */}
      <div className={card}>
        <h2 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">Terjemahan dokumen keluarga</h2>
        <p className="mb-3 text-xs text-slate-500 dark:text-white/50">Jawa, Sunda, atau Belanda lama ke Bahasa Indonesia — berguna untuk surat dan dokumen lama keluarga.</p>
        <div className="grid gap-2">
          <select value={trDari} onChange={(e) => setTrDari(e.target.value)} className={input + ' w-48'}>
            {['Jawa', 'Sunda', 'Belanda lama'].map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <textarea value={trTeks} onChange={(e) => setTrTeks(e.target.value)} rows={3} placeholder="Tempel teks asli di sini…" className={input} />
        </div>
        <div className="mt-2">
          <MemberAiButton
            taskKey="member.translate"
            label="Terjemahkan"
            disabled={!trTeks.trim()}
            vars={() => ({ dari: trDari, ke: 'Bahasa Indonesia', teks: trTeks })}
            onResult={(t) => setTrHasil(t)}
          />
        </div>
        {trHasil && (
          <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-black/30">
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 dark:text-white/90">{trHasil}</pre>
            <button onClick={() => navigator.clipboard.writeText(trHasil)} className="mt-2 text-xs text-emerald-600 underline">Salin</button>
          </div>
        )}
      </div>

      <div className={card}>
        <h2 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">Draf kenangan Persemayaman</h2>
        <p className="mb-3 text-xs text-slate-500 dark:text-white/50">Teks khidmat untuk mengenang almarhum/ah. Hasilnya draf — Anda yang menyunting dan menerbitkan.</p>
        <div className="grid gap-2">
          <input value={memNama} onChange={(e) => setMemNama(e.target.value)} placeholder="Nama almarhum/ah" className={input} />
          <input value={memFakta} onChange={(e) => setMemFakta(e.target.value)} placeholder="Fakta singkat (mis. lahir 1948 di Yogyakarta, petani, 4 anak)" className={input} />
          <textarea value={memKenangan} onChange={(e) => setMemKenangan(e.target.value)} rows={2} placeholder="Kenangan yang ingin disampaikan…" className={input} />
        </div>
        <div className="mt-2">
          <MemberAiButton
            taskKey="member.memorial.draft"
            label="Tulis draf kenangan"
            disabled={!memNama.trim() || !memFakta.trim()}
            vars={() => ({ nama: memNama, fakta: memFakta, kenangan: memKenangan || '-' })}
            onResult={(t) => setMemHasil(t)}
          />
        </div>
        {memHasil && (
          <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-black/30">
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 dark:text-white/90">{memHasil}</pre>
            <button onClick={() => navigator.clipboard.writeText(memHasil)} className="mt-2 text-xs text-emerald-600 underline">Salin</button>
          </div>
        )}
      </div>

      {/* Riwayat */}
      <div className={card}>
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Riwayat</h2>
        {!wallet || wallet.history.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-white/50">Belum ada transaksi.</p>
        ) : (
          <table className="w-full text-xs">
            <thead><tr className="text-left text-slate-500 dark:text-white/40"><th className="pb-1 pr-3">Jenis</th><th className="pb-1 pr-3">Jumlah</th><th className="pb-1 pr-3">Tugas</th><th className="pb-1">Waktu</th></tr></thead>
            <tbody>
              {wallet.history.map((h) => (
                <tr key={h.id} className="border-t border-slate-100 dark:border-white/5">
                  <td className="py-1.5 pr-3">{KIND_LABEL[h.kind] ?? h.kind}</td>
                  <td className={`py-1.5 pr-3 font-mono font-medium ${h.amount >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>{h.amount >= 0 ? '+' : ''}{h.amount}</td>
                  <td className="py-1.5 pr-3 font-mono text-slate-400">{h.taskKey ?? '—'}</td>
                  <td className="py-1.5 text-slate-500">{new Date(h.createdAt).toLocaleString('id-ID')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
