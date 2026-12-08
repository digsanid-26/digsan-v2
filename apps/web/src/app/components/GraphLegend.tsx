'use client';

import { useState } from 'react';

/**
 * F5-15 — legend of the visual line language shared by the public family page
 * and the graph editor. Keep in sync with `NON_BIO_DASH` in
 * `GraphFamilyCanvas.tsx` / `GraphTreeEditor.tsx` (and the mobile port
 * `family_graph_canvas.dart`).
 */
export default function GraphLegend() {
  const [open, setOpen] = useState(false);
  const line = (dash: string | undefined, color = 'rgba(255,255,255,0.75)', width = 2) => (
    <svg width="34" height="8" aria-hidden>
      <line x1="1" y1="4" x2="33" y2="4" stroke={color} strokeWidth={width} strokeDasharray={dash} strokeLinecap="round" />
    </svg>
  );
  const items: [React.ReactNode, string][] = [
    [line(undefined), 'Anak kandung / biologis'],
    [line('6 4'), 'Anak angkat'],
    [line('2 4'), 'Anak tiri / asuh / wali'],
    [line(undefined, 'rgba(147,197,253,0.8)', 3), 'Ikatan pasangan berjalan'],
    [line('6 6', 'rgba(255,255,255,0.3)', 3), 'Ikatan berakhir (cerai/wafat/pisah)'],
    [<span key="d" className="text-white/70 text-xs leading-none px-1">†</span>, 'Almarhum / almarhumah'],
  ];
  return (
    <div className="absolute bottom-3 left-3 z-10 select-none" onClick={(e) => e.stopPropagation()}>
      {open ? (
        <div className="rounded-xl border border-white/10 bg-[#151528]/95 backdrop-blur px-3 py-2 shadow-lg">
          <div className="flex items-center justify-between gap-4 mb-1.5">
            <span className="text-[11px] font-semibold text-white/80">Legenda</span>
            <button type="button" onClick={() => setOpen(false)} className="text-white/50 hover:text-white/90 text-xs leading-none" aria-label="Tutup legenda">✕</button>
          </div>
          <ul className="space-y-1">
            {items.map(([icon, label]) => (
              <li key={label} className="flex items-center gap-2">
                <span className="w-9 flex justify-center">{icon}</span>
                <span className="text-[11px] text-white/70">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-full border border-white/10 bg-[#151528]/90 backdrop-blur px-3 py-1.5 text-[11px] text-white/60 hover:text-white/90 shadow"
        >
          Legenda
        </button>
      )}
    </div>
  );
}
