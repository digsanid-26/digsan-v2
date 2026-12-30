'use client';

/**
 * SES-02/03 — deteksi login di landing + handoff cerdas ke app.digsan.id.
 *
 * Perilaku:
 * - SSR/mula-mula persis tautan «Masuk» statis (tidak ada flash/mismatch).
 * - Setelah mount: bila cookie hint ada DAN terverifikasi server, tautan
 *   berubah menjadi «Buka Aplikasi» dan banner handoff muncul.
 * - Auto-redirect berhitung mundur 5 detik HANYA bila pengguna belum pernah
 *   memilih «Tetap di situs» (diingat di localStorage) DAN belum pernah
 *   dihandoff di sesi tab ini (sessionStorage) — inilah pagar anti-loop:
 *   pengguna yang menekan X di custom tab lalu kembali ke landing tidak
 *   dilempar lagi secara otomatis, cukup ditawari.
 * - Hint basi (cookie ada tapi sesi app sudah logout) hanya menghasilkan
 *   tawaran — pengguna sampai di halaman login app, bukan jalan buntu.
 */
import { useEffect, useState } from 'react';

// Nama cookie saja — modul sessionHintShared memakai crypto Node sehingga
// tidak boleh diimpor ke bundel klien.
const HINT_COOKIE = 'digsan_session_hint';

const STAY_KEY = 'digsan_stay_on_landing';
const HANDOFF_KEY = 'digsan_handoff_done';

function hasHintCookie(): boolean {
  return typeof document !== 'undefined' && document.cookie.includes(`${HINT_COOKIE}=`);
}

export default function SessionAuth({ webUrl, className }: { webUrl: string; className: string }) {
  const [loggedIn, setLoggedIn] = useState(false);
  const [banner, setBanner] = useState<'hidden' | 'offer' | 'countdown'>('hidden');
  const [countdown, setCountdown] = useState(5);

  useEffect(() => {
    if (!hasHintCookie()) return;
    let cancelled = false;
    fetch('/api/session-hint/verify')
      .then((r) => r.json())
      .then((j) => {
        if (cancelled || !j?.valid) return;
        setLoggedIn(true);
        const stay = localStorage.getItem(STAY_KEY) === '1';
        const done = sessionStorage.getItem(HANDOFF_KEY) === '1';
        if (!stay && !done) setBanner('countdown');
        else setBanner('offer');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (banner !== 'countdown') return;
    if (countdown <= 0) {
      sessionStorage.setItem(HANDOFF_KEY, '1');
      window.location.href = webUrl;
      return;
    }
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [banner, countdown, webUrl]);

  const stayHere = () => {
    localStorage.setItem(STAY_KEY, '1');
    setBanner('hidden');
  };

  return (
    <>
      <a href={loggedIn ? webUrl : `${webUrl}/login`} className={className}>
        {loggedIn ? 'Buka Aplikasi' : 'Masuk'}
      </a>

      {banner !== 'hidden' && (
        <div className="fixed bottom-4 inset-x-4 z-50 md:left-auto md:right-6 md:inset-x-auto md:w-96">
          <div className="rounded-2xl border border-white/15 bg-[#0d0d1f]/95 backdrop-blur px-5 py-4 shadow-2xl">
            <p className="text-sm text-white/85 leading-snug">
              Anda sudah masuk.
              {banner === 'countdown' ? (
                <> Membuka aplikasi dalam <span className="font-semibold text-emerald-400">{countdown}</span> detik…</>
              ) : (
                <> Mau langsung melanjutkan?</>
              )}
            </p>
            <div className="mt-3 flex items-center gap-x-2">
              <a
                href={webUrl}
                onClick={() => sessionStorage.setItem(HANDOFF_KEY, '1')}
                className="px-4 py-1.5 bg-white text-[#05050f] text-sm font-semibold rounded-xl hover:bg-white/90 transition-colors"
              >
                Buka Aplikasi
              </a>
              <button
                onClick={stayHere}
                className="px-4 py-1.5 text-sm text-white/60 hover:text-white hover:bg-white/5 rounded-xl transition-colors"
              >
                Tetap di situs
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
