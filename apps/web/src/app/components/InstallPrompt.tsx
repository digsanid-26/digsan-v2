'use client';

/**
 * SES-04 — prompt «Tambahkan ke layar utama» di momen yang tepat.
 *
 * Momen yang dipilih: setelah pengguna MASUK dan berada di dashboard —
 * bukan di halaman login (belum ada nilai yang terbukti) dan tidak pernah
 * lebih dari sekali per perangkat kecuali versi prompt berubah.
 *
 * Perilaku per browser (terdokumentasi di docs/panduan-instal-pwa.md):
 * - Chrome/Edge Android: beforeinstallprompt → tombol memicu dialog native.
 * - Safari iOS: tidak ada event — tampilkan petunjuk manual (Share →
 *   «Add to Home Screen») karena memang tidak ada cara lain.
 * - Sudah terpasang (standalone/display-mode) → tidak pernah tampil.
 */
import { useEffect, useState } from 'react';
import { X, Share, PlusSquare } from 'lucide-react';

const DISMISS_KEY = 'digsan_install_prompt_dismissed_v1';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export default function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [iosGuide, setIosGuide] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    if (localStorage.getItem(DISMISS_KEY) === '1') return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);

    // iOS: tidak ada beforeinstallprompt — tawarkan panduan manual sekali.
    if (isIos() && !isStandalone()) {
      const t = setTimeout(() => setVisible(true), 4000);
      return () => {
        clearTimeout(t);
        window.removeEventListener('beforeinstallprompt', onPrompt);
      };
    }
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1');
    setVisible(false);
  };

  const install = async () => {
    if (deferred) {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === 'accepted') setVisible(false);
      setDeferred(null);
    } else if (isIos()) {
      setIosGuide(true);
    }
  };

  if (!visible) return null;

  return (
    <div className="fixed bottom-20 md:bottom-6 inset-x-4 md:inset-x-auto md:right-6 md:w-96 z-40">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] px-5 py-4 shadow-2xl">
        <div className="flex items-start justify-between gap-x-3">
          <p className="text-sm font-medium text-[var(--foreground)]">
            Pasang Digsan di layar utama
          </p>
          <button onClick={dismiss} aria-label="Tutup" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] -mt-0.5">
            <X size={16} />
          </button>
        </div>
        <p className="mt-1 text-xs text-[var(--muted-foreground)] leading-relaxed">
          Terbuka fullscreen seperti aplikasi — tanpa bilah peramban yang membingungkan.
        </p>
        {iosGuide ? (
          <ol className="mt-3 text-xs text-[var(--foreground)] space-y-1.5 list-none">
            <li className="flex items-center gap-x-2">
              <span className="inline-flex items-center gap-x-1"><Share size={13} /> 1.</span>
              Ketuk tombol <b>Bagikan</b> di Safari
            </li>
            <li className="flex items-center gap-x-2">
              <span className="inline-flex items-center gap-x-1"><PlusSquare size={13} /> 2.</span>
              Pilih <b>«Tambah ke Layar Utama»</b>
            </li>
          </ol>
        ) : (
          <button
            onClick={install}
            className="mt-3 w-full px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-xl transition-colors"
          >
            {isIos() ? 'Bagaimana caranya?' : 'Pasang sekarang'}
          </button>
        )}
      </div>
    </div>
  );
}
