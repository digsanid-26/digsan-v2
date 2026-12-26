'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface HeroSlide {
  id: string; imageUrl: string; title: string | null; subtitle: string | null;
  ctaLabel: string | null; ctaUrl: string | null;
  focusX?: number | null; focusY?: number | null;
}

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL || 'https://app.digsan.id';

/** CMS-12 — banner carousel. Only mounted when the API returned ≥1 slide. */
export default function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [idx, setIdx] = useState(0);
  const n = slides.length;

  useEffect(() => {
    if (n < 2) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % n), 6000);
    return () => clearInterval(t);
  }, [n]);

  const slide = slides[idx];
  const ctaHref = slide.ctaUrl?.startsWith('http') ? slide.ctaUrl : `${WEB_URL}${slide.ctaUrl || '/register'}`;

  return (
    <div className="relative rounded-3xl overflow-hidden border border-white/10">
      <div className="relative aspect-[4/5] min-h-[420px] sm:aspect-[16/10] sm:min-h-[380px] md:aspect-[21/9] md:min-h-[320px]">
        {slides.map((s, i) => (
          <div key={s.id} className={`absolute inset-0 transition-opacity duration-700 ${i === idx ? 'opacity-100' : 'opacity-0'}`}>
            <img
              src={s.imageUrl}
              alt={s.title ?? ''}
              className="w-full h-full object-cover"
              style={{ objectPosition: `${s.focusX ?? 50}% ${s.focusY ?? 50}%` }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#05050f]/90 via-[#05050f]/30 to-transparent" />
            {(s.title || s.subtitle || s.ctaLabel) && (
              <div className="absolute bottom-0 left-0 right-0 p-4 pb-10 sm:p-8 md:p-12">
                {s.title && <h2 className="font-display text-xl sm:text-2xl md:text-4xl font-semibold tracking-tight max-w-2xl">{s.title}</h2>}
                {s.subtitle && <p className="mt-2 text-white/70 max-w-xl text-sm md:text-base">{s.subtitle}</p>}
                {s.ctaLabel && (
                  <a href={i === idx ? ctaHref : '#'} className="inline-flex items-center gap-2 mt-4 px-6 py-3 bg-white text-[#05050f] font-semibold rounded-2xl hover:bg-white/90 transition-all text-sm">
                    {s.ctaLabel}
                  </a>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      {n > 1 && (
        <>
          <button aria-label="Sebelumnya" onClick={() => setIdx((idx - 1 + n) % n)}
            className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button aria-label="Berikutnya" onClick={() => setIdx((idx + 1) % n)}
            className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center transition-colors">
            <ChevronRight className="w-5 h-5" />
          </button>
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
            {slides.map((s, i) => (
              <button key={s.id} aria-label={`Slide ${i + 1}`} onClick={() => setIdx(i)}
                className={`h-1.5 rounded-full transition-all ${i === idx ? 'w-6 bg-white' : 'w-1.5 bg-white/40'}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
