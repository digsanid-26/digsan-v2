'use client';

/**
 * Indikator sesi di samping label Beta (permintaan admin):
 * - hijau berdenyut halus = sesi aktif (request terakhir berhasil / token valid)
 * - abu-abu = belum diketahui (belum ada request)
 * - merah = sesi berakhir — klik untuk masuk kembali, kembali ke halaman ini
 *
 * Dengan pembaruan token otomatis (lib/session.ts) merah seharusnya jarang
 * terlihat — hanya bila refresh token (30 hari) ikut kedaluwarsa/ditolak.
 */
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getTokens } from '@/lib/auth';
import { getSessionStatus, onSessionStatus, jwtExpiry, type SessionStatus } from '@/lib/session';

export default function SessionDot() {
  const [status, setStatus] = useState<SessionStatus>('unknown');
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    setStatus(getSessionStatus());
    return onSessionStatus(setStatus);
  }, []);

  // Cek lokal tiap 30 dtk: tanpa token sama sekali = merah walau belum ada request.
  useEffect(() => {
    const check = () => {
      const tokens = getTokens();
      if (!tokens?.accessToken) {
        setStatus((prev) => (prev === 'valid' ? prev : 'expired'));
        return;
      }
      // Refresh token habis total (lewat tanggal exp-nya) → sesi pasti tamat.
      const refreshExp = tokens.refreshToken ? jwtExpiry(tokens.refreshToken) : null;
      if (refreshExp !== null && refreshExp < Date.now()) {
        setStatus('expired');
      }
    };
    check();
    const t = setInterval(check, 30_000);
    return () => clearInterval(t);
  }, []);

  if (status === 'expired') {
    return (
      <button
        onClick={() => router.push(`/login?redirect=${encodeURIComponent(pathname)}`)}
        className="relative flex items-center justify-center w-4 h-4 group"
        title="Sesi berakhir — klik untuk masuk kembali (pekerjaan di halaman ini tidak hilang sampai Anda pergi)"
        aria-label="Sesi berakhir, masuk kembali"
      >
        <span className="absolute inline-flex h-3.5 w-3.5 rounded-full bg-red-500 opacity-60 animate-ping" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white dark:ring-transparent" />
      </button>
    );
  }

  if (status === 'valid') {
    return (
      <span
        className="relative flex items-center justify-center w-4 h-4"
        title="Sesi aktif"
        aria-label="Sesi aktif"
      >
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
      </span>
    );
  }

  return (
    <span
      className="relative flex items-center justify-center w-4 h-4"
      title="Status sesi belum diketahui"
      aria-label="Status sesi belum diketahui"
    >
      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-slate-400" />
    </span>
  );
}
