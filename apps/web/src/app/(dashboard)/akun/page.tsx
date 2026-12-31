'use client';

/**
 * AKUN-02/03/06 — Pusat Akun: satu pintu untuk mengatur akun.
 * Tab: Umum (status & level, kelengkapan), Profil (form lengkap), Poin &
 * Pencapaian, Rekening & QRIS (Tahap 2), Aplikasi (Tahap 2).
 * Skor kelengkapan dihitung SERVER (users/me.completeness) — satu aturan
 * untuk semua permukaan, jujur menyebutkan apa yang kurang.
 */

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { authedJson } from '@/lib/session';
import TabRekening from '@/app/components/akun/TabRekening';
import TabAplikasi from '@/app/components/akun/TabAplikasi';
import { getTokens } from '@/lib/auth';
import {
  User, Mail, Camera, Check, ShieldCheck, Crown, Link2, Trophy, Medal,
  CreditCard, LayoutGrid, Lock, Eye, EyeOff, BadgeCheck, AlertCircle,
} from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

const JOBS = [
  'Wiraswasta', 'PNS', 'Karyawan Swasta', 'Guru/Dosen', 'Dokter/Bidan/Perawat',
  'Pensiunan', 'Pelajar/Mahasiswa', 'Ibu Rumah Tangga', 'Lainnya',
];

const TABS = [
  { key: 'umum', label: 'Umum', icon: User },
  { key: 'profil', label: 'Profil', icon: BadgeCheck },
  { key: 'poin', label: 'Poin & Pencapaian', icon: Trophy },
  { key: 'rekening', label: 'Rekening & QRIS', icon: CreditCard },
  { key: 'aplikasi', label: 'Aplikasi', icon: LayoutGrid },
] as const;

const TIER_LABEL: Record<string, string> = {
  GENERAL: 'Umum', AGEN: 'Agen', SUPERAGEN: 'Super Agen',
};

function AkunPageInner() {
  const params = useSearchParams();
  const [tab, setTab] = useState<string>(params.get('tab') ?? 'umum');
  const [me, setMe] = useState<any>(null);
  const [membership, setMembership] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(() => {
    authedJson<any>('/users/me').then(setMe).catch((e) => setLoadError(e.message));
    authedJson<any>('/membership/me').then(setMembership).catch(() => {});
  }, []);
  useEffect(reload, [reload]);

  if (loadError) return <p className="text-center text-sm text-red-400 py-16">{loadError}</p>;
  if (!me) return <p className="text-center text-sm text-[var(--muted-foreground)] py-16">Memuat akun…</p>;

  const comp = me.completeness;
  const pct = comp?.score ?? 0;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-bold">Atur Akun</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-1">Satu pintu untuk seluruh pengaturan akun Anda.</p>
      </div>

      {/* kelengkapan — selalu terlihat di semua tab */}
      {comp && (
        <div className={`rounded-2xl border p-5 ${pct < 100 ? 'border-blue-500/30 bg-blue-500/5' : 'border-emerald-500/30 bg-emerald-500/5'}`}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium">Kelengkapan akun</p>
            <span className={`text-sm font-bold ${pct < 100 ? 'text-blue-400' : 'text-emerald-400'}`}>{pct}%</span>
          </div>
          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
            <div className={`h-full rounded-full transition-all ${pct < 100 ? 'bg-blue-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
          </div>
          {comp.missing?.length > 0 && (
            <p className="text-xs text-[var(--muted-foreground)] mt-2 leading-relaxed">
              Belum lengkap: <span className="text-[var(--foreground)]/80">{comp.missing.join(' · ')}</span>
            </p>
          )}
          {pct === 100 && <p className="text-xs text-emerald-300 mt-2">Akun Anda lengkap — ini memenuhi syarat badge kelengkapan dan memperlancar verifikasi.</p>}
        </div>
      )}

      {/* tab */}
      <div className="flex gap-x-1 overflow-x-auto border-b border-[var(--border)] pb-px">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center gap-x-1.5 px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              tab === t.key ? 'border-emerald-500 text-emerald-400' : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'umum' && <TabUmum me={me} membership={membership} />}
      {tab === 'profil' && <TabProfil me={me} onSaved={reload} />}
      {tab === 'poin' && <TabPoin />}
      {tab === 'rekening' && <TabRekening />}
      {tab === 'aplikasi' && <TabAplikasi />}
    </div>
  );
}

export default function AkunPage() {
  return (
    <Suspense fallback={<p className="text-center text-sm text-[var(--muted-foreground)] py-16">Memuat…</p>}>
      <AkunPageInner />
    </Suspense>
  );
}

/* ─── Tab Umum ─── */
function TabUmum({ me, membership }: { me: any; membership: any }) {
  const [copied, setCopied] = useState(false);
  const profileUrl = me.username ? `/id/${me.username}` : null;
  return (
    <div className="space-y-4">
      {/* status & level */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
        <h2 className="text-sm font-semibold">Status & level akun</h2>
        <div className="grid sm:grid-cols-2 gap-3 text-sm">
          <InfoRow label="Email" value={me.email} suffix={me.emailVerified ? <span className="text-emerald-400 text-xs">terverifikasi</span> : <span className="text-amber-400 text-xs">belum terverifikasi</span>} />
          <InfoRow label="Telepon" value={me.phone || '—'} suffix={me.phoneVerified ? <span className="text-emerald-400 text-xs">terverifikasi</span> : undefined} />
          <InfoRow label="Status akun" value={me.status} />
          <InfoRow
            label="Level keanggotaan"
            value={membership ? (TIER_LABEL[membership.tierKey] ?? membership.tierKey) : '…'}
            suffix={membership?.status !== 'ACTIVE' && membership ? <span className="text-amber-400 text-xs">{membership.status}</span> : undefined}
          />
          <InfoRow label="Peran" value={(me.roles ?? []).length ? me.roles.join(', ') : 'pengguna'} />
          <InfoRow label="Anggota sejak" value={me.createdAt ? new Date(me.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'} />
        </div>
        <a href="/keanggotaan" className="inline-flex items-center gap-x-1.5 text-xs text-emerald-400 underline underline-offset-2">
          <Crown size={12} /> Lihat detail keanggotaan
        </a>
      </section>

      {/* profil publik — AKUN-06 */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
        <h2 className="text-sm font-semibold">Profil publik Anda</h2>
        {profileUrl ? (
          <>
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
              Halaman publik menampilkan nama, foto, bio, dan pohon keluarga yang Anda bagikan —
              <b> tidak</b> menampilkan email, telepon, tanggal lahir lengkap, maupun data privat lainnya.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <a href={profileUrl} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg">
                Buka profil publik
              </a>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(`${window.location.origin}${profileUrl}`);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="flex items-center gap-x-1 px-3 py-1.5 text-xs border border-[var(--border)] hover:border-emerald-500/40 rounded-lg"
              >
                {copied ? <Check size={12} className="text-emerald-400" /> : <Link2 size={12} />} {copied ? 'tersalin' : 'salin tautan'}
              </button>
            </div>
          </>
        ) : (
          <p className="text-xs text-[var(--muted-foreground)]">Anda belum memiliki username — profil publik belum aktif.</p>
        )}
      </section>
    </div>
  );
}

function InfoRow({ label, value, suffix }: { label: string; value: string; suffix?: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] text-[var(--muted-foreground)]">{label}</p>
      <p className="font-medium flex items-center gap-x-2 flex-wrap">{value} {suffix}</p>
    </div>
  );
}

/* Verifikasi telepon lewat OTP WhatsApp — memakai endpoint yang sudah ada
   (resend-whatsapp-otp + verify-whatsapp). Membaca state tersimpan, jadi
   pengguna tidak bisa "memverifikasi" nomor draf yang belum disimpan. */
function PhoneVerifier({ me, onDone }: { me: any; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [otp, setOtp] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!me.phone) return null;
  if (me.phoneVerified) {
    return <p className="mt-1.5 text-[11px] text-emerald-400">Nomor tersimpan terverifikasi WhatsApp.</p>;
  }

  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      await authedJson('/auth/resend-whatsapp-otp', { method: 'POST', body: JSON.stringify({ userId: me.id }) });
      setSent(true);
      setMsg({ ok: true, text: 'Kode dikirim ke WhatsApp nomor tersimpan. Bila tidak sampai, periksa kembali nomor Anda.' });
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || 'Gagal mengirim kode' });
    } finally { setBusy(false); }
  };

  const verify = async () => {
    setBusy(true); setMsg(null);
    try {
      await authedJson('/auth/verify-whatsapp', { method: 'POST', body: JSON.stringify({ userId: me.id, otp: otp.trim() }) });
      setMsg({ ok: true, text: 'Nomor terverifikasi.' });
      setOpen(false); setSent(false); setOtp('');
      onDone();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || 'Kode salah atau kedaluwarsa' });
    } finally { setBusy(false); }
  };

  return (
    <div className="mt-1.5">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="text-[11px] font-medium text-amber-400 hover:text-amber-300">
          Nomor tersimpan belum terverifikasi — verifikasi sekarang
        </button>
      ) : (
        <div className="mt-2 rounded-xl border border-[var(--border)] p-3 space-y-2">
          {msg && <p className={`text-[11px] ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={send} disabled={busy}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40">
              {sent ? 'Kirim ulang kode' : 'Kirim kode ke WhatsApp'}
            </button>
            {sent && (
              <>
                <input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="6 digit"
                  className="w-24 px-2 py-1.5 rounded-lg text-xs text-center tracking-widest border bg-[var(--background)] border-[var(--border)] text-[var(--foreground)]" />
                <button type="button" onClick={verify} disabled={busy || otp.trim().length !== 6}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40">
                  Verifikasi
                </button>
              </>
            )}
          </div>
          <p className="text-[10px] text-[var(--muted-foreground)]">Kode dikirim ke nomor yang tersimpan di server, bukan draf yang belum disimpan.</p>
        </div>
      )}
    </div>
  );
}

// Kunci agama canonical — sama dengan modul ibadah, tetapi sengaja berdiri
// sendiri: data profil tidak membaca pengaturan ibadah, begitu pula sebaliknya.
const RELIGIONS = [
  { key: 'ISLAM', name: 'Islam' },
  { key: 'PROTESTAN', name: 'Kristen Protestan' },
  { key: 'KATOLIK', name: 'Katolik' },
  { key: 'HINDU', name: 'Hindu' },
  { key: 'BUDDHA', name: 'Buddha' },
  { key: 'KHONGHUCU', name: 'Khonghucu' },
  { key: 'PENGHAYAT', name: 'Penghayat Kepercayaan' },
];

/* ─── Tab Profil — form lengkap, memindahkan /profile lama ─── */
function TabProfil({ me, onSaved }: { me: any; onSaved: () => void }) {
  const [form, setForm] = useState({
    name: me.name ?? '', bio: me.bio ?? '', occupation: me.occupation ?? '',
    hobbies: me.hobbies ?? '', birthDate: me.birthDate ? new Date(me.birthDate).toISOString().split('T')[0] : '',
    birthPlace: me.birthPlace ?? '', education: me.education ?? '',
    religion: me.religion ?? '', religionVisibility: me.religionVisibility ?? 'PRIVATE',
    phone: me.phone ?? '',
  });
  const [photo, setPhoto] = useState<string | null>(me.avatar ?? null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pw, setPw] = useState({ current: '', next: '', show: false, msg: null as null | string, busy: false });
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const inputCls = 'w-full px-4 py-2.5 rounded-xl text-sm outline-none border bg-[var(--background)] border-[var(--border)] text-[var(--foreground)] focus:border-emerald-500/50';

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await authedJson('/users/me', {
        method: 'PUT',
        body: JSON.stringify({
          name: form.name, bio: form.bio, occupation: form.occupation, hobbies: form.hobbies,
          birthDate: form.birthDate || undefined, birthPlace: form.birthPlace, education: form.education,
          religion: form.religion, religionVisibility: form.religionVisibility,
          phone: form.phone || undefined,
        }),
      });
      setMsg({ ok: true, text: 'Profil tersimpan' });
      onSaved();
    } catch (err: any) {
      setMsg({ ok: false, text: err.message || 'Gagal menyimpan' });
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (f: File) => {
    setUploading(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', f);
      const tokens = getTokens();
      const res = await fetch(`${API_URL}/users/me/avatar`, {
        method: 'POST',
        headers: { authorization: `Bearer ${tokens?.accessToken}` },
        body: fd,
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((j as any).message || `HTTP ${res.status}`);
      const url = (j as any).data?.avatar ?? (j as any).avatar;
      if (url) setPhoto(`${API_URL.replace(/\/api$/, '')}${url}`);
      setMsg({ ok: true, text: 'Foto profil diperbarui' });
      onSaved();
    } catch (err: any) {
      setMsg({ ok: false, text: err.message || 'Gagal mengunggah foto' });
    } finally {
      setUploading(false);
    }
  };

  const changePw = async () => {
    setPw((p) => ({ ...p, busy: true, msg: null }));
    try {
      await authedJson('/users/me/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: pw.current, newPassword: pw.next }),
      });
      setPw({ current: '', next: '', show: false, msg: 'Password berhasil diubah', busy: false });
    } catch (err: any) {
      setPw((p) => ({ ...p, busy: false, msg: err.message || 'Gagal mengubah password' }));
    }
  };

  return (
    <form onSubmit={save} className="space-y-5">
      {/* foto — kini benar-benar berfungsi */}
      <div className="flex items-center gap-5">
        <div className="w-20 h-20 rounded-full overflow-hidden flex items-center justify-center bg-white/5 border-2 border-[var(--border)] shrink-0">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="foto profil" className="w-full h-full object-cover" />
          ) : (
            <User size={34} className="text-[var(--muted-foreground)]" />
          )}
        </div>
        <div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) uploadPhoto(f);
            e.target.value = '';
          }} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-[var(--border)] hover:border-emerald-500/40 disabled:opacity-40">
            <Camera size={15} /> {uploading ? 'Mengunggah…' : 'Ganti foto'}
          </button>
          <p className="text-[11px] text-[var(--muted-foreground)] mt-1.5">JPG/PNG maks 5MB — metadata lokasi kamera dibuang server.</p>
        </div>
      </div>

      {msg && (
        <p className={`text-sm flex items-center gap-x-2 ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>
          {msg.ok ? <Check size={15} /> : <AlertCircle size={15} />} {msg.text}
        </p>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
        <h2 className="text-sm font-semibold">Informasi dasar</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Nama lengkap</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} required />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Pekerjaan</label>
            <select value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} className={inputCls}>
              <option value="">— pilih —</option>
              {JOBS.map((j) => <option key={j} value={j}>{j}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Tanggal lahir</label>
            <input type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Tempat lahir</label>
            <input value={form.birthPlace} onChange={(e) => setForm({ ...form, birthPlace: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Pendidikan</label>
            <input value={form.education} onChange={(e) => setForm({ ...form, education: e.target.value })} className={inputCls} placeholder="mis. S1 Teknik Informatika" />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Hobi</label>
            <input value={form.hobbies} onChange={(e) => setForm({ ...form, hobbies: e.target.value })} className={inputCls} placeholder="pisahkan dengan koma" />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Agama</label>
            <select value={form.religion} onChange={(e) => setForm({ ...form, religion: e.target.value })} className={inputCls}>
              <option value="">— tidak diisi —</option>
              {RELIGIONS.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Nomor telepon / WhatsApp</label>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} placeholder="mis. 0812…" />
            <p className="mt-1.5 text-[11px] text-[var(--muted-foreground)]">Mengganti nomor menghapus status verifikasinya — nomor baru harus diverifikasi ulang.</p>
            <PhoneVerifier me={me} onDone={onSaved} />
          </div>
          {form.religion && (
            <div>
              <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Siapa yang boleh melihat agama Anda</label>
              <select value={form.religionVisibility} onChange={(e) => setForm({ ...form, religionVisibility: e.target.value })} className={inputCls}>
                <option value="PRIVATE">Hanya saya — tidak tampil di mana pun</option>
                <option value="FAMILY">Keluarga — anggota keluarga yang masuk</option>
                <option value="PUBLIC">Publik — semua pengunjung profil</option>
              </select>
              <p className="mt-1.5 text-[11px] text-[var(--muted-foreground)]">Agama adalah data pribadi spesifik. Bawaannya hanya Anda yang tahu — menaikkannya adalah pilihan Anda, dan bisa diturunkan lagi kapan pun.</p>
            </div>
          )}
        </div>
        <div>
          <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Bio singkat</label>
          <textarea value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} rows={3} className={inputCls} placeholder="Ceritakan sedikit tentang Anda — tampil di profil publik" />
        </div>
        <button type="submit" disabled={saving}
          className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl">
          {saving ? 'Menyimpan…' : 'Simpan profil'}
        </button>
      </section>

      {/* ganti password — kini benar-benar terhubung endpointnya */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
        <h2 className="text-sm font-semibold flex items-center gap-x-2"><Lock size={14} /> Keamanan</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Password saat ini</label>
            <input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} className={inputCls} autoComplete="current-password" />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted-foreground)] mb-1.5">Password baru</label>
            <div className="relative">
              <input type={pw.show ? 'text' : 'password'} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className={`${inputCls} pr-10`} autoComplete="new-password" />
              <button type="button" onClick={() => setPw({ ...pw, show: !pw.show })} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]">
                {pw.show ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>
        </div>
        {pw.msg && <p className={`text-xs ${pw.msg.includes('berhasil') ? 'text-emerald-400' : 'text-red-400'}`}>{pw.msg}</p>}
        <button type="button" onClick={changePw} disabled={pw.busy || !pw.current || pw.next.length < 6}
          className="px-4 py-2 border border-[var(--border)] hover:border-emerald-500/40 disabled:opacity-40 text-sm font-medium rounded-xl">
          {pw.busy ? 'Memproses…' : 'Ubah password'}
        </button>
      </section>
    </form>
  );
}

/* ─── Tab Poin ─── */
function TabPoin() {
  const [balance, setBalance] = useState<any>(null);
  const [badges, setBadges] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    authedJson<any>('/gamification/points/balance').then(setBalance).catch((e) => setErr(e.message));
    authedJson<any>('/gamification/badges/me').then((b) => setBadges(Array.isArray(b) ? b : b?.badges ?? [])).catch(() => {});
  }, []);

  if (err) return <p className="text-sm text-red-400">{err}</p>;
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="text-sm font-semibold flex items-center gap-x-2"><Trophy size={14} className="text-amber-400" /> Saldo poin</h2>
        {!balance ? (
          <p className="text-xs text-[var(--muted-foreground)] mt-2">Memuat…</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3">
            {Object.entries(balance).filter(([, v]) => typeof v === 'number').map(([k, v]) => (
              <div key={k} className="bg-[var(--background)] rounded-xl px-4 py-3">
                <p className="text-[11px] text-[var(--muted-foreground)] capitalize">{k.replace(/_/g, ' ')}</p>
                <p className="text-lg font-bold text-amber-300">{String(v)}</p>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="text-sm font-semibold flex items-center gap-x-2"><Medal size={14} className="text-emerald-400" /> Badge</h2>
        {badges.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)] mt-2">Belum ada badge — lengkapi akun dan berkontribusi untuk meraihnya.</p>
        ) : (
          <div className="flex flex-wrap gap-2 mt-3">
            {badges.map((b: any, i: number) => (
              <span key={b.id ?? i} className="px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium rounded-full">
                {b.name ?? b.key ?? b}
              </span>
            ))}
          </div>
        )}
      </section>
      <a href="/gamification" className="inline-flex items-center gap-x-1.5 text-xs text-emerald-400 underline underline-offset-2">
        Lihat riwayat & papan peringkat lengkap
      </a>
    </div>
  );
}
