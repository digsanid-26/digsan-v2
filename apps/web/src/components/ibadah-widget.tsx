'use client';

/**
 * Widget ringkas ibadah — skor hari ini + perbandingan (kemarin / pekan lalu /
 * bulan lalu) dan jadwal mendatang (kajian, dsb.). Dipasang di /ibadah (bawah
 * judul) dan beranda dashboard.
 * Pagar ruh: angka hanyalah alat bantu — tidak ada nada menghakimi; penurunan
 * disampaikan netral. Resolusi jadwal di perangkat (IB-09).
 */
import { useEffect, useMemo, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { computeOccurrences, ScheduleRow, ReminderSettings } from '@/lib/ibadahReminders';
import { Moon, TrendingUp, TrendingDown, Minus as MinusIcon, CalendarClock, ChevronRight } from 'lucide-react';
import Link from 'next/link';

type Totals = { plus: number; minus: number; total: number; count: number };
type Summary = {
  configured: boolean;
  religionKey: string | null;
  minusEnabled: boolean;
  periods: { day: Totals };
  perbandingan?: { kemarin: Totals; mingguLalu: Totals; bulanLalu: Totals };
};

function fmt(n: number): string {
  return n % 1 === 0 ? String(n) : n.toFixed(1);
}

function CompareRow({ label, then, now }: { label: string; then: number; now: number }) {
  const diff = now - then;
  const Icon = diff > 0 ? TrendingUp : diff < 0 ? TrendingDown : MinusIcon;
  const tone = diff > 0
    ? 'text-emerald-600 dark:text-emerald-400'
    : diff < 0
      ? 'text-slate-500 dark:text-white/50'
      : 'text-slate-400 dark:text-white/35';
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-slate-500 dark:text-white/45">{label}</span>
      <span className={`flex items-center gap-1 font-medium ${tone}`}>
        <Icon className="w-3.5 h-3.5" />
        {diff === 0 ? 'sama' : `${diff > 0 ? '+' : ''}${fmt(diff)}`}
        <span className="text-slate-400 dark:text-white/30 font-normal">({fmt(then)})</span>
      </span>
    </div>
  );
}

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function occasionLabel(at: Date, now: Date): string {
  const isToday = at.toDateString() === now.toDateString();
  const besok = new Date(now); besok.setDate(besok.getDate() + 1);
  const isTomorrow = at.toDateString() === besok.toDateString();
  const hm = at.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  if (isToday) return `hari ini, ${hm}`;
  if (isTomorrow) return `besok, ${hm}`;
  return `${HARI[at.getDay()]}, ${at.getDate()}/${at.getMonth() + 1} · ${hm}`;
}

export default function IbadahWidget() {
  const { request } = useAuthApi();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const tzOffset = -new Date().getTimezoneOffset();
    Promise.all([
      request<Summary>(`/ibadah/summary?tzOffset=${tzOffset}`),
      request<ScheduleRow[]>('/ibadah/schedules').catch(() => []),
      request<ReminderSettings>('/ibadah/settings').catch(() => null),
    ]).then(([s, sc, st]) => {
      setSummary(s);
      setSchedules(Array.isArray(sc) ? sc : []);
      setSettings(st);
      setReady(true);
    }).catch(() => setReady(true));
  }, [request]);

  const upcoming = useMemo(() => {
    if (!schedules.length) return [];
    const now = new Date();
    return computeOccurrences(schedules, settings ?? {}, now, 7)
      .filter((o) => o.at.getTime() > now.getTime())
      .sort((a, b) => a.at.getTime() - b.at.getTime())
      .slice(0, 4);
  }, [schedules, settings]);

  // belum siap / belum dikonfigurasi → widget tidak tampil sama sekali
  if (!ready || !summary?.configured) return null;

  const now = summary.periods.day.total;
  const pb = summary.perbandingan;

  return (
    <div className="rounded-2xl border border-violet-200/70 dark:border-violet-500/20 bg-gradient-to-br from-violet-50/80 to-white dark:from-violet-500/[0.07] dark:to-white/[0.02] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-violet-600/90 flex items-center justify-center">
            <Moon className="w-4 h-4 text-white" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-white/85">Ibadah hari ini</p>
            <p className="text-[11px] text-slate-400 dark:text-white/35">pribadi · hanya Anda yang melihat</p>
          </div>
        </div>
        <Link href="/ibadah" className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline flex items-center gap-0.5">
          Buka <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="flex items-end gap-5 flex-wrap">
        <div>
          <p className="text-3xl font-bold text-violet-700 dark:text-violet-300 leading-none">{fmt(now)}</p>
          <p className="text-[11px] text-slate-400 dark:text-white/35 mt-1">poin hari ini</p>
        </div>
        {pb && (
          <div className="flex-1 min-w-[180px] max-w-[260px] space-y-1.5">
            <CompareRow label="dibanding kemarin" then={pb.kemarin.total} now={now} />
            <CompareRow label="hari ini pekan lalu" then={pb.mingguLalu.total} now={now} />
            <CompareRow label="hari ini bulan lalu" then={pb.bulanLalu.total} now={now} />
          </div>
        )}
      </div>

      {upcoming.length > 0 && (
        <div className="mt-4 pt-3 border-t border-violet-100 dark:border-white/[0.06]">
          <p className="text-[11px] uppercase tracking-wider text-slate-400 dark:text-white/35 mb-2 flex items-center gap-1">
            <CalendarClock className="w-3.5 h-3.5" /> Jadwal mendatang
          </p>
          <ul className="space-y-1.5">
            {upcoming.map((o, i) => {
              const nowD = new Date();
              return (
                <li key={`${o.scheduleId}-${i}`} className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-white/75 font-medium truncate">{o.itemName}</span>
                  <span className="text-slate-400 dark:text-white/40 shrink-0 ml-3">{occasionLabel(o.at, nowD)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <p className="text-[10px] text-slate-400 dark:text-white/25 italic mt-3">
        Angka hanyalah alat bantu kejujuran pada diri sendiri — bukan timbangan di sisi-Nya.
      </p>
    </div>
  );
}
