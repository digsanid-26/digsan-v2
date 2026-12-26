'use client';

/**
 * MB-05 — Verifikasi identitas. Janji privasi yang ditampilkan apa adanya:
 * berkas terenkripsi, tidak bisa diakses URL statis, dimusnahkan bila ditolak/
 * kedaluwarsa, hanya admin peninjau yang membuka. KTP adalah data sensitif —
 * minimasi: hanya 4 digit terakhir NIK yang disimpan.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import {
  ShieldCheck, ShieldAlert, Loader2, Upload, CheckCircle2, Clock, BadgeCheck,
} from 'lucide-react';

type Status = {
  verified: boolean;
  verifiedAt: string | null;
  hasPhone: boolean;
  latest: {
    id: string; status: string; submittedAt: string;
    reviewNote: string | null; otpConfirmed: boolean; filesPurged: boolean;
  } | null;
};

const STATUS_LABEL: Record<string, string> = {
  MENUNGGU: 'Sedang ditinjau admin',
  DITERIMA: 'Identitas terverifikasi',
  DITOLAK: 'Perlu diperbaiki — silakan ajukan ulang',
  KEDALUWARSA: 'Kedaluwarsa — silakan ajukan ulang',
};

export default function VerifikasiPage() {
  const { request } = useAuthApi();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [fullName, setFullName] = useState('');
  const [nik, setNik] = useState('');
  const [ktpFile, setKtpFile] = useState<File | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const ktpRef = useRef<HTMLInputElement>(null);
  const selfieRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await request<Status>('/verification/status'));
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

  const submit = () => run(async () => {
    if (!ktpFile || !selfieFile) throw new Error('Dua berkas wajib: foto KTP dan swafoto.');
    const fd = new FormData();
    fd.append('files', ktpFile);
    fd.append('files', selfieFile);
    fd.append('fullName', fullName);
    if (nik) fd.append('nik', nik);
    await request('/verification/submit', { method: 'POST', body: fd } as never);
  }, 'Berkas terkirim terenkripsi. Lanjutkan konfirmasi OTP WhatsApp.');

  const sendOtp = () => run(async () => {
    await request('/verification/otp/request', { method: 'POST', body: '{}' });
    setOtpSent(true);
  }, 'Kode OTP dikirim ke WhatsApp Anda.');

  const confirmOtp = () => run(async () => {
    await request('/verification/otp/confirm', { method: 'POST', body: JSON.stringify({ otp }) });
    setOtp('');
  }, 'Nomor terkonfirmasi — pengajuan Anda masuk antrean peninjauan admin.');

  if (!status) {
    return <div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin text-teal-600" /></div>;
  }

  const canSubmit = !status.verified && (!status.latest || ['DITOLAK', 'KEDALUWARSA'].includes(status.latest.status));
  const waiting = status.latest?.status === 'MENUNGGU';

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2"
          style={{ fontFamily: 'var(--font-space-grotesk, Space Grotesk, sans-serif)' }}>
          <ShieldCheck className="w-6 h-6 text-teal-600" /> Verifikasi Identitas
        </h1>
        <p className="text-slate-500 dark:text-white/50 mt-1 text-sm">
          Satu kali, untuk kepercayaan bersama — membuka lingkaran Market terbuka dan keanggotaan penuh.
        </p>
      </div>

      {status.verified && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-5 flex items-start gap-3">
          <BadgeCheck className="w-8 h-8 text-emerald-600 shrink-0" />
          <div>
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">Identitas Anda terverifikasi</p>
            <p className="text-sm text-emerald-700 dark:text-emerald-400/80 mt-1">
              Sejak {status.verifiedAt ? new Date(status.verifiedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-'}.
              Terima kasih telah membantu menjaga kepercayaan keluarga besar Digsan.
            </p>
          </div>
        </div>
      )}

      {waiting && status.latest && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-5 space-y-3">
          <p className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <Clock className="w-5 h-5" /> Pengajuan sedang diproses
          </p>
          <div className="text-sm text-amber-700 dark:text-amber-400/80 space-y-1.5">
            <p className="flex items-center gap-2">
              {status.latest.otpConfirmed ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <span className="w-4 h-4 rounded-full border-2 border-amber-400 inline-block" />}
              Konfirmasi OTP WhatsApp {status.latest.otpConfirmed ? '— selesai' : '— belum, pengajuan belum masuk antrean admin'}
            </p>
            <p>Status: {STATUS_LABEL[status.latest.status]}</p>
          </div>
          {!status.latest.otpConfirmed && (
            <div className="space-y-2 pt-1">
              {!otpSent ? (
                <button onClick={sendOtp} disabled={busy}
                  className="px-4 py-2 text-sm font-medium rounded-xl bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
                  Kirim kode OTP ke WhatsApp
                </button>
              ) : (
                <div className="flex gap-2">
                  <input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6 digit" inputMode="numeric"
                    className="w-28 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent text-center tracking-widest" />
                  <button onClick={confirmOtp} disabled={busy || otp.length !== 6}
                    className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
                    Konfirmasi
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {status.latest && ['DITOLAK', 'KEDALUWARSA'].includes(status.latest.status) && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
          <p className="font-medium flex items-center gap-1.5"><ShieldAlert className="w-4 h-4" /> {STATUS_LABEL[status.latest.status]}</p>
          {status.latest.reviewNote && <p className="mt-1">Catatan peninjau: {status.latest.reviewNote}</p>}
          <p className="mt-1 text-xs text-rose-500">
            {status.latest.filesPurged
              ? 'Berkas pengajuan sebelumnya telah dimusnahkan sesuai janji privasi — silakan unggah ulang dengan perbaikan.'
              : 'Berkas pengajuan sebelumnya sedang dimusnahkan.'}
          </p>
        </div>
      )}

      {canSubmit && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-5 space-y-4">
          <p className="font-semibold text-slate-800 dark:text-white/85">Ajukan verifikasi</p>

          {!status.hasPhone && (
            <p className="text-sm text-amber-700 bg-amber-50 dark:bg-amber-500/10 rounded-lg px-3 py-2">
              Isi dulu nomor WhatsApp Anda di <a href="/profile" className="underline font-medium">halaman profil</a> — kode OTP dikirim ke sana.
            </p>
          )}

          <div className="space-y-3">
            <input value={fullName} onChange={(e) => setFullName(e.target.value)}
              placeholder="Nama lengkap sesuai KTP *"
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-transparent" />
            <input value={nik} onChange={(e) => setNik(e.target.value.replace(/\D/g, '').slice(0, 16))}
              placeholder="NIK 16 digit (opsional — hanya 4 digit terakhir yang disimpan)"
              inputMode="numeric"
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-transparent" />

            <input ref={ktpRef} type="file" accept="image/*" className="hidden" onChange={(e) => setKtpFile(e.target.files?.[0] ?? null)} />
            <input ref={selfieRef} type="file" accept="image/*" className="hidden" onChange={(e) => setSelfieFile(e.target.files?.[0] ?? null)} />

            <button onClick={() => ktpRef.current?.click()}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-sm rounded-xl border border-dashed border-slate-300 dark:border-white/20 text-slate-600 dark:text-white/60">
              <Upload className="w-4 h-4" /> {ktpFile ? `KTP: ${ktpFile.name}` : 'Unggah foto KTP *'}
            </button>
            <button onClick={() => selfieRef.current?.click()}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-sm rounded-xl border border-dashed border-slate-300 dark:border-white/20 text-slate-600 dark:text-white/60">
              <Upload className="w-4 h-4" /> {selfieFile ? `Swafoto: ${selfieFile.name}` : 'Unggah swafoto memegang KTP *'}
            </button>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-white/[0.04] p-3 text-xs text-slate-500 dark:text-white/45 leading-relaxed space-y-1">
            <p className="font-medium text-slate-600 dark:text-white/60">Janji privasi kami, bukan sekadar tulisan:</p>
            <p>· Berkas disimpan <strong>terenkripsi</strong> di luar jangkauan URL statis — tidak ada tautan yang bisa dibuka siapa pun.</p>
            <p>· Hanya admin peninjau yang dapat membuka berkas Anda, itu pun lewat sistem, bukan berkas unduhan.</p>
            <p>· Bila ditolak atau kedaluwarsa, berkas <strong>dimusnahkan otomatis</strong> — yang tersimpan permanen hanya keputusannya.</p>
            <p>· NIK tidak disimpan utuh — hanya 4 digit terakhir untuk keperluan peninjauan.</p>
          </div>

          <button onClick={submit} disabled={busy || !status.hasPhone || !fullName.trim() || !ktpFile || !selfieFile}
            className="w-full px-4 py-2.5 text-sm font-medium rounded-xl bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40">
            {busy ? 'Mengirim…' : 'Kirim berkas verifikasi'}
          </button>
        </div>
      )}

      {msg && <p className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2">{msg}</p>}
      {error && <p className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{error}</p>}
    </div>
  );
}
