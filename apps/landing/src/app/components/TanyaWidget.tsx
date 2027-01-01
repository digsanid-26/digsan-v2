'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { MessageCircleQuestion, X } from 'lucide-react';
import TanyaChat from './TanyaChat';

/**
 * Tombol Tanya Digsan mengambang (TJ-08). Dibungkus `<aside>` agar tidak ikut
 * terindeks ke korpus, dan tidak tampil di halaman memorial `/m/*` (suasana
 * khidmat) maupun `/tanya` yang sudah punya percakapan layar penuh.
 */
export default function TanyaWidget() {
  const pathname = usePathname() ?? '';
  const [open, setOpen] = useState(false);
  if (pathname.startsWith('/m/') || pathname.startsWith('/tanya')) return null;

  return (
    <aside data-qa-ignore className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-3">
      {open && (
        <div className="w-[min(92vw,380px)] h-[min(75vh,560px)] rounded-2xl border border-white/10 bg-[#0b0b1a]/95 backdrop-blur shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <div>
              <p className="text-sm font-semibold text-white">Tanya Digsan</p>
              <p className="text-[11px] text-white/45">Dijawab AI dari halaman resmi · <a href="/tanya" className="underline hover:text-white/70">cara kerjanya</a></p>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Tutup" className="text-white/50 hover:text-white"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex-1 min-h-0"><TanyaChat compact /></div>
        </div>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Tutup Tanya Digsan' : 'Buka Tanya Digsan'}
        className="flex items-center gap-2 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-lg px-4 py-3 text-sm font-medium"
      >
        {open ? <X className="w-5 h-5" /> : <MessageCircleQuestion className="w-5 h-5" />}
        {!open && <span className="hidden sm:inline">Tanya Digsan</span>}
      </button>
    </aside>
  );
}
