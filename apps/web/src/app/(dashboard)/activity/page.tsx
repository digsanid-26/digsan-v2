'use client';

/**
 * /activity — lini masa aktivitas NYATA milik pengguna sendiri.
 * Menggantikan versi dummy: seluruh butir berasal dari GET /activity
 * (ibadah pribadi, gamifikasi, market, kerja — 30 hari terakhir).
 */
import { useEffect, useMemo, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import {
  Moon, Zap, Trophy, Handshake, Briefcase, Loader2, CalendarClock,
} from 'lucide-react';

type Item = {
  kind: 'ibadah' | 'poin' | 'badge' | 'market' | 'kerja';
  title: string;
  meta: string;
  detail?: string;
  at: string;
};

const ICONS: Record<Item['kind'], { icon: any; color: string }> = {
  ibadah: { icon: Moon, color: 'text-violet-500' },
  poin: { icon: Zap, color: 'text-amber-500' },
  badge: { icon: Trophy, color: 'text-amber-600' },
  market: { icon: Handshake, color: 'text-emerald-600' },
  kerja: { icon: Briefcase, color: 'text-blue-600' },
};

function timeLabel(iso: string): string {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'baru saja';
  if (mins < 60) return `${mins} menit lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) +
    ', ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export default function ActivityPage() {
  const { request } = useAuthApi();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    request<Item[]>('/activity')
      .then((data) => setItems(Array.isArray(data) ? data : []))
      .catch((e) => setError((e as Error).message));
  }, [request]);

  const groups = useMemo(() => {
    if (!items) return [];
    const now = new Date();
    const today = dayKey(now.toISOString());
    const kemarin = new Date(now); kemarin.setDate(kemarin.getDate() - 1);
    const yesterday = dayKey(kemarin.toISOString());
    const weekAgo = now.getTime() - 7 * 24 * 3600 * 1000;

    const buckets: Record<string, { label: string; items: Item[] }> = {};
    const order: string[] = [];
    const push = (label: string, it: Item) => {
      if (!buckets[label]) { buckets[label] = { label, items: [] }; order.push(label); }
      buckets[label].items.push(it);
    };
    for (const it of items) {
      const key = dayKey(it.at);
      if (key === today) push('Hari Ini', it);
      else if (key === yesterday) push('Kemarin', it);
      else if (new Date(it.at).getTime() >= weekAgo) push('Minggu Ini', it);
      else push('Lebih Lama', it);
    }
    return order.map((k) => buckets[k]);
  }, [items]);

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white"
          style={{ fontFamily: 'var(--font-space-grotesk, Space Grotesk, sans-serif)' }}>
          Aktivitas
        </h1>
        <p className="text-slate-500 dark:text-white/50 mt-1 text-sm">
          Lini masa aktivitas Anda sendiri — ibadah, poin, market, dan kerja — 30 hari terakhir.
        </p>
      </div>

      {!items && !error && (
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat aktivitas…
        </div>
      )}
      {error && <p className="text-sm text-rose-500">{error}</p>}

      {items && items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/10 p-8 text-center">
          <CalendarClock className="w-8 h-8 mx-auto text-slate-300 dark:text-white/20 mb-3" />
          <p className="text-sm text-slate-500 dark:text-white/50">
            Belum ada aktivitas dalam 30 hari terakhir. Catatan ibadah, kesepakatan market,
            dan pesanan kerja Anda akan tampil di sini.
          </p>
        </div>
      )}

      {groups.map((g) => (
        <section key={g.label}>
          <h2 className="text-xs uppercase tracking-wider text-slate-400 dark:text-white/40 mb-3">{g.label}</h2>
          <div className="rounded-2xl border overflow-hidden
            bg-white border-slate-200 shadow-sm
            dark:bg-white/[0.03] dark:border-white/10 dark:shadow-none">
            {g.items.map((a, i) => {
              const ic = ICONS[a.kind] ?? ICONS.poin;
              const Icon = ic.icon;
              return (
                <div key={`${a.at}-${i}`} className={`flex items-start gap-3 p-4 ${i > 0 ? 'border-t border-slate-100 dark:border-white/[0.06]' : ''}`}>
                  <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-slate-100 dark:bg-white/5">
                    <Icon size={16} className={ic.color} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-800 dark:text-white/85 leading-snug">{a.title}</p>
                    {a.detail && (
                      <p className="text-xs text-slate-500 dark:text-white/45 mt-1 italic leading-relaxed">“{a.detail}”</p>
                    )}
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-blue-500 dark:text-blue-400">{a.meta}</span>
                      <span className="text-slate-300 dark:text-white/20">•</span>
                      <span className="text-xs text-slate-400 dark:text-white/40">{timeLabel(a.at)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
