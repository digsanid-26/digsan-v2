'use client';

/**
 * NAV-01..03 — bilah navigasi bawah tetap untuk layar sempit (ponsel & tablet
 * sampai <1024px). Desktop tidak memuatnya sama sekali.
 *
 * Isi kiri→kanan: hamburger (menu lengkap), ikon tree (silsilah), ikon chat,
 * dan ikon aplikasi (launcher grid semua aplikasi). Bilah sadar safe-area,
 * tidak ikut tercetak, dan konten halaman diberi ruang oleh padding di layout.
 */

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAppPreferences, appEnabled } from '@/lib/appPreferences';
import {
  Activity, Bell, Briefcase, Flame, HeartHandshake, Home, Info, LayoutGrid,
  Menu, MessageCircle, Store, TreePine, User, X, BadgeCheck, MapPin, Flower2 } from 'lucide-react';

interface AppItem {
  href: string;
  label: string;
  description: string;
  icon: typeof TreePine;
  active: boolean;
}

/** Urutan mengikuti kolom status dasbor — aplikasi aktif dulu, yang belum aktif abu-abu "segera". */
const APPS: AppItem[] = [
  { href: '/tree', label: 'Tree', description: 'Silsilah keluarga', icon: TreePine, active: true },
  { href: '/chat', label: 'Chat', description: 'Pesan keluarga', icon: MessageCircle, active: true },
  { href: '/kerja', label: 'Kerja', description: 'Jasa & pekerja', icon: Briefcase, active: true },
  { href: '/market', label: 'Market', description: 'Pasar kekeluargaan', icon: Store, active: true },
  { href: '/activity', label: 'Aktivitas', description: 'Kegiatan keluarga', icon: Activity, active: true },
  { href: '/ibadah', label: 'Ibadah', description: 'Muhasabah pribadi', icon: Flame, active: true },
  { href: '/koperasi', label: 'Koperasi', description: 'KSU Digsan', icon: HeartHandshake, active: true },
  { href: '/keanggotaan', label: 'Keanggotaan', description: 'Tier & referal', icon: BadgeCheck, active: true },
  { href: '/persemayaman', label: 'Persemayaman', description: 'Pemetaan area makam', icon: MapPin, active: true },
  { href: '/ziarah', label: 'Ziarah', description: 'Peta makam keluarga & rute', icon: Flower2, active: true },
];

const MENU_LINKS = [
  { href: '/dashboard', label: 'Home', icon: Home },
  { href: '/about', label: 'About', icon: Info },
  { href: '/notifications', label: 'Notifikasi', icon: Bell },
  { href: '/akun', label: 'Atur Akun', icon: User },
];

type Sheet = 'menu' | 'apps' | null;

export default function BottomNav() {
  const pathname = usePathname();
  const prefs = useAppPreferences();
  const [sheet, setSheet] = useState<Sheet>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const close = () => setSheet(null);

  // Tutup saat berpindah halaman, dengan Escape, atau ketuk di luar lembar.
  useEffect(() => { close(); }, [pathname]);
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const onDown = (e: MouseEvent) => {
      if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    // Fokus masuk ke lembar supaya dapat dioperasikan keyboard.
    sheetRef.current?.querySelector<HTMLElement>('a, button')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [sheet]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  // AKUN-05 — aplikasi yang dimatikan pengguna disembunyikan dari navigasi;
  // data tidak pernah dihapus. Key diturunkan dari segmen pertama href.
  const visibleApps = APPS.filter((a) => appEnabled(prefs, a.href.slice(1).split('/')[0]));

  const barBtn = 'flex flex-col items-center justify-center gap-0.5 min-w-[56px] min-h-[48px] rounded-lg px-2 py-1 transition-colors';
  const idle = 'text-slate-500 hover:text-slate-800 dark:text-white/50 dark:hover:text-white';
  const on = 'text-blue-600 dark:text-blue-400';

  return (
    <>
      {/* ─── lembar menu lengkap / launcher aplikasi ─── */}
      {sheet && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={sheet === 'menu' ? 'Menu lengkap' : 'Peluncur aplikasi'}>
          <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={close} />
          <div
            ref={sheetRef}
            className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t shadow-2xl transition-colors
              bg-white border-slate-200
              dark:bg-slate-900 dark:border-white/10"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 4.5rem)' }}
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-white/40">
                {sheet === 'menu' ? 'Menu' : 'Aplikasi'}
              </p>
              <button type="button" onClick={close} aria-label="Tutup" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:text-white/50 dark:hover:bg-white/10">
                <X size={18} />
              </button>
            </div>

            {sheet === 'menu' ? (
              <nav className="px-2 pb-2">
                <ul className="divide-y divide-slate-100 dark:divide-white/5">
                  {MENU_LINKS.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className="flex items-center gap-3 px-3 py-3 text-sm text-slate-700 dark:text-white/80 hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg min-h-[44px]">
                        <l.icon size={17} className="text-slate-400 dark:text-white/40" />
                        {l.label}
                      </Link>
                    </li>
                  ))}
                  {visibleApps.map((a) => (
                    <li key={a.href}>
                      <Link href={a.href} className="flex items-center gap-3 px-3 py-3 text-sm text-slate-700 dark:text-white/80 hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg min-h-[44px]">
                        <a.icon size={17} className="text-slate-400 dark:text-white/40" />
                        {a.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : (
              <div className="grid grid-cols-4 gap-1 px-3 pb-3">
                {visibleApps.map((a) => {
                  const activeNow = isActive(a.href);
                  return (
                    <Link
                      key={a.href}
                      href={a.href}
                      aria-current={activeNow ? 'page' : undefined}
                      className={`flex flex-col items-center gap-1.5 rounded-xl px-1 py-3 min-h-[44px] transition-colors ${
                        activeNow
                          ? 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300'
                          : 'text-slate-600 hover:bg-slate-50 dark:text-white/60 dark:hover:bg-white/5'
                      }`}
                    >
                      <a.icon size={22} />
                      <span className="text-[11px] font-medium">{a.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── bilah bawah tetap ─── */}
      <nav
        aria-label="Navigasi bawah"
        className="fixed bottom-0 inset-x-0 z-40 lg:hidden print:hidden border-t transition-colors
          bg-white/95 backdrop-blur border-slate-200
          dark:bg-slate-950/95 dark:border-white/10"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto flex max-w-md items-stretch justify-around px-2">
          <button type="button" aria-label="Buka menu lengkap" onClick={() => setSheet(sheet === 'menu' ? null : 'menu')} className={`${barBtn} ${sheet === 'menu' ? on : idle}`}>
            <Menu size={22} />
            <span className="text-[10px] font-medium">Menu</span>
          </button>
          <Link href="/tree" aria-label="Buka aplikasi silsilah keluarga" aria-current={isActive('/tree') ? 'page' : undefined} className={`${barBtn} ${isActive('/tree') ? on : idle}`}>
            <TreePine size={22} />
            <span className="text-[10px] font-medium">Tree</span>
          </Link>
          {appEnabled(prefs, 'chat') && (
          <Link href="/chat" aria-label="Buka aplikasi chat" aria-current={isActive('/chat') ? 'page' : undefined} className={`${barBtn} ${isActive('/chat') ? on : idle}`}>
            <MessageCircle size={22} />
            <span className="text-[10px] font-medium">Chat</span>
          </Link>
          )}
          <button type="button" aria-label="Buka peluncur aplikasi" onClick={() => setSheet(sheet === 'apps' ? null : 'apps')} className={`${barBtn} ${sheet === 'apps' ? on : idle}`}>
            <LayoutGrid size={22} />
            <span className="text-[10px] font-medium">Aplikasi</span>
          </button>
        </div>
      </nav>
    </>
  );
}
