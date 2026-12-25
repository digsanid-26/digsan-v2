'use client';

/**
 * IB-08/IB-09 — Panel jadwal & pengingat ibadah (web).
 * Pagar ruh yang dijaga:
 * - resolusi waktu salat/hijriah di perangkat; server hanya menyimpan aturan
 * - lokasi dibulatkan server ke ~1 km dan boleh dikosongkan (anchor prayer
 *   menjadi tak tersedia, bukan error)
 * - catatan jujur: notifikasi web hanya selama aplikasi terbuka
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, BellOff, Loader2, Plus, Trash2, MapPin, Moon } from 'lucide-react';
import { useAuthApi } from '@/lib/hooks';
import { computeOccurrences, startWebReminders, ensureNotificationPermission, ScheduleRow } from '@/lib/ibadahReminders';
import { prayerTimes, formatMinutes } from '@/lib/prayerTimes';
import type { ScheduleRule } from '@/lib/ibadahSchedule';

type Item = { id: string; name: string; kind: string; hidden: boolean };
type Settings = {
  religionKey: string | null; timezone: string; lat: number | null; lng: number | null;
  quietStart: string | null; quietEnd: string | null;
};

const KOTA_PRESET = [
  { label: '— pilih kota cepat —', lat: null, lng: null, tz: 'Asia/Jakarta' },
  { label: 'Jakarta (WIB)', lat: -6.21, lng: 106.85, tz: 'Asia/Jakarta' },
  { label: 'Bandung (WIB)', lat: -6.92, lng: 107.61, tz: 'Asia/Jakarta' },
  { label: 'Semarang (WIB)', lat: -6.97, lng: 110.42, tz: 'Asia/Jakarta' },
  { label: 'Surabaya (WIB)', lat: -7.26, lng: 112.75, tz: 'Asia/Jakarta' },
  { label: 'Medan (WIB)', lat: 3.6, lng: 98.67, tz: 'Asia/Jakarta' },
  { label: 'Makassar (WITA)', lat: -5.15, lng: 119.43, tz: 'Asia/Makassar' },
  { label: 'Denpasar (WITA)', lat: -8.65, lng: 115.22, tz: 'Asia/Makassar' },
  { label: 'Balikpapan (WITA)', lat: -1.27, lng: 116.83, tz: 'Asia/Makassar' },
  { label: 'Jayapura (WIT)', lat: -2.59, lng: 140.67, tz: 'Asia/Jayapura' },
  { label: 'Kupang (WITA)', lat: -10.18, lng: 123.58, tz: 'Asia/Makassar' },
];

const WEEKDAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const PRAYERS = ['subuh', 'terbit', 'dzuhur', 'ashar', 'maghrib', 'isya'] as const;
const HIJRI_MONTHS = ['Muharam', 'Safar', 'Rabiulawal', 'Rabiulakhir', 'Jumadilawal', 'Jumadilakhir', 'Rajab', 'Syakban', 'Ramadan', 'Syawal', 'Zulkaidah', 'Zulhijah'];

function describeRule(rule: ScheduleRule): string {
  const time = rule.time.anchor === 'fixed'
    ? `pukul ${formatMinutes(rule.time.minutes)}`
    : `${rule.time.offsetMinutes >= 0 ? '+' : ''}${rule.time.offsetMinutes} mnt dari ${rule.time.prayer}`;
  switch (rule.kind) {
    case 'daily': return `Setiap hari, ${time}`;
    case 'weekly': return `${rule.weekdays.map((w) => WEEKDAYS[w]).join(', ')}, ${time}`;
    case 'lunarMonthly': return `Tgl ${rule.lunarDay} tiap bulan Hijriah, ${time}`;
    case 'lunarYearly': return `${rule.lunarDay} ${HIJRI_MONTHS[rule.lunarMonth - 1]} Hijriah, ${time}`;
    case 'specific': return `${rule.dates.join(', ')}, ${time}`;
  }
}

export default function IbadahSchedulePanel({ items }: { items: Item[] }) {
  const { request } = useAuthApi();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [notifState, setNotifState] = useState<'unknown' | 'granted' | 'denied' | 'off'>('unknown');

  // form state
  const [fItem, setFItem] = useState('');
  const [fKind, setFKind] = useState<'daily' | 'weekly' | 'lunarMonthly' | 'lunarYearly' | 'specific'>('daily');
  const [fWeekdays, setFWeekdays] = useState<number[]>([5]);
  const [fLunarDay, setFLunarDay] = useState(1);
  const [fLunarMonth, setFLunarMonth] = useState(9);
  const [fDates, setFDates] = useState('');
  const [fAnchor, setFAnchor] = useState<'fixed' | 'prayer'>('fixed');
  const [fTime, setFTime] = useState('05:00');
  const [fPrayer, setFPrayer] = useState<(typeof PRAYERS)[number]>('subuh');
  const [fOffset, setFOffset] = useState(0);

  const load = useCallback(async () => {
    try {
      const [s, sc] = await Promise.all([
        request<Settings>('/ibadah/settings'),
        request<ScheduleRow[]>('/ibadah/schedules'),
      ]);
      setSettings(s);
      setSchedules(sc);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  // Pasang pengingat web selama halaman hidup (IB-09).
  useEffect(() => {
    if (!settings || !schedules.length) return;
    return startWebReminders(schedules, settings);
  }, [settings, schedules]);

  useEffect(() => {
    if (typeof Notification === 'undefined') setNotifState('off');
    else setNotifState(Notification.permission as 'granted' | 'denied' | 'unknown');
  }, []);

  const buildRule = (): ScheduleRule => {
    const hm = fTime.split(':').map(Number);
    const time = fAnchor === 'fixed'
      ? { anchor: 'fixed' as const, minutes: hm[0] * 60 + (hm[1] || 0) }
      : { anchor: 'prayer' as const, prayer: fPrayer, offsetMinutes: fOffset };
    switch (fKind) {
      case 'daily': return { kind: 'daily', time };
      case 'weekly': return { kind: 'weekly', weekdays: fWeekdays, time };
      case 'lunarMonthly': return { kind: 'lunarMonthly', lunarDay: fLunarDay, time };
      case 'lunarYearly': return { kind: 'lunarYearly', lunarMonth: fLunarMonth, lunarDay: fLunarDay, time };
      case 'specific': return { kind: 'specific', dates: fDates.split(',').map((d) => d.trim()).filter(Boolean), time };
    }
  };

  const addSchedule = async () => {
    setBusy(true);
    setError('');
    try {
      await request('/ibadah/schedules', {
        method: 'POST',
        body: JSON.stringify({ itemId: fItem, rule: buildRule(), reminder: true }),
      });
      setShowForm(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removeSchedule = async (id: string) => {
    try {
      await request(`/ibadah/schedules/${id}`, { method: 'DELETE' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const saveLocation = async (patch: Partial<Settings>) => {
    setBusy(true);
    try {
      const s = await request<Settings>('/ibadah/settings', { method: 'PUT', body: JSON.stringify(patch) });
      setSettings(s);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const askPermission = async () => {
    const granted = await ensureNotificationPermission();
    setNotifState(granted ? 'granted' : 'denied');
  };

  // waktu salat hari ini untuk ditampilkan sebagai konteks
  const todayPrayer = useMemo(() => {
    if (!settings || settings.lat == null || settings.lng == null) return null;
    const now = new Date();
    const tzH = settings.timezone === 'Asia/Makassar' ? 8 : settings.timezone === 'Asia/Jayapura' ? 9 : 7;
    return prayerTimes({
      year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate(),
      latitude: settings.lat, longitude: settings.lng, timezone: tzH,
    });
  }, [settings]);

  const upcoming = useMemo(() => {
    if (!settings) return [];
    return computeOccurrences(schedules, settings, new Date()).slice(0, 3);
  }, [schedules, settings]);

  if (!settings) return null;
  const activeItems = items.filter((i) => !i.hidden && i.kind !== 'MINUS');

  return (
    <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold flex items-center gap-2"><Bell size={16} /> Jadwal &amp; Pengingat</h2>
        <button
          onClick={() => { setShowForm(!showForm); setFItem(activeItems[0]?.id ?? ''); }}
          className="text-sm flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 hover:bg-slate-50 dark:hover:bg-white/5"
        >
          <Plus size={14} /> Jadwal baru
        </button>
      </div>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {/* Lokasi & jam tenang */}
      <div className="rounded-lg bg-slate-50 dark:bg-white/[0.04] p-3 space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <MapPin size={14} className="shrink-0" />
          <select
            className="rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-2 py-1"
            value=""
            onChange={(e) => {
              const k = KOTA_PRESET[+e.target.value];
              if (k?.lat != null) saveLocation({ lat: k.lat, lng: k.lng, timezone: k.tz } as Partial<Settings>);
            }}
          >
            {KOTA_PRESET.map((k, i) => <option key={k.label} value={i}>{k.label}</option>)}
          </select>
          {settings.lat != null ? (
            <span className="text-slate-500 dark:text-white/40">
              ±{settings.lat}, {settings.lng} ({settings.timezone.replace('Asia/', '')})
              <button className="ml-2 underline" onClick={() => saveLocation({ lat: null, lng: null } as Partial<Settings>)}>hapus</button>
            </span>
          ) : (
            <span className="text-slate-500 dark:text-white/40">lokasi belum diisi — pengingat mengikuti waktu salat belum tersedia</span>
          )}
        </div>
        <p className="text-xs text-slate-500 dark:text-white/40">
          Koordinat dibulatkan server ke presisi ~1 km dan tidak pernah dipakai menghitung di server — seluruh hitungan waktu salat terjadi di perangkat Anda.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Moon size={14} className="shrink-0" />
          <span>Jam tenang:</span>
          <input
            type="time" defaultValue={settings.quietStart ?? '22:00'} className="rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-1.5 py-0.5"
            onBlur={(e) => saveLocation({ quietStart: e.target.value } as Partial<Settings>)}
          />
          <span>—</span>
          <input
            type="time" defaultValue={settings.quietEnd ?? '04:30'} className="rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-1.5 py-0.5"
            onBlur={(e) => saveLocation({ quietEnd: e.target.value } as Partial<Settings>)}
          />
          <span className="text-xs text-slate-500 dark:text-white/40">pengingat di dalam rentang ini berbunyi di akhir rentang</span>
        </div>
      </div>

      {/* Waktu salat hari ini sebagai konteks */}
      {todayPrayer && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500 dark:text-white/40">
          {(['subuh', 'terbit', 'dzuhur', 'ashar', 'maghrib', 'isya'] as const).map((k) => (
            <span key={k}><b className="capitalize text-slate-800 dark:text-white/80">{k}</b> {formatMinutes(todayPrayer[k])}</span>
          ))}
        </div>
      )}

      {/* Notifikasi browser */}
      <div className="flex items-center gap-2 text-sm">
        {notifState === 'granted' ? (
          <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400"><Bell size={14} /> Notifikasi browser aktif</span>
        ) : notifState === 'off' ? (
          <span className="text-slate-500 dark:text-white/40">Browser tidak mendukung notifikasi</span>
        ) : notifState === 'denied' ? (
          <span className="flex items-center gap-1.5 text-amber-600"><BellOff size={14} /> Notifikasi ditolak browser — izinkan lewat pengaturan situs</span>
        ) : (
          <button onClick={askPermission} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 px-3 py-1.5">
            <Bell size={14} /> Izinkan notifikasi
          </button>
        )}
        <span className="text-xs text-slate-500 dark:text-white/40">web: berbunyi selama aplikasi terbuka; pengingat luring penuh tersedia di aplikasi mobile</span>
      </div>

      {/* Daftar jadwal */}
      {schedules.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-white/40">Belum ada jadwal. Buat pengingat pertama Anda — misalnya pengingat menjelang waktu ibadah harian.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {schedules.map((s) => (
            <li key={s.id} className="py-2 flex items-center justify-between gap-2 text-sm">
              <div>
                <b>{s.itemName}</b>
                <span className="ml-2 text-slate-500 dark:text-white/40">{describeRule(s.rule)}</span>
              </div>
              <button onClick={() => removeSchedule(s.id)} className="text-rose-500 hover:text-rose-600 p-1" aria-label="hapus jadwal">
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Kejadian berikutnya */}
      {upcoming.length > 0 && (
        <p className="text-xs text-slate-500 dark:text-white/40">
          Berikutnya: {upcoming.map((o) => `${o.itemName} ${o.at.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`).join(' · ')}
        </p>
      )}

      {/* Form tambah */}
      {showForm && (
        <div className="rounded-lg border border-slate-200 dark:border-white/10 p-3 space-y-3 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-slate-500 dark:text-white/40">Ibadah</span>
              <select value={fItem} onChange={(e) => setFItem(e.target.value)} className="w-full rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-2 py-1.5">
                {activeItems.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 dark:text-white/40">Perulangan</span>
              <select value={fKind} onChange={(e) => setFKind(e.target.value as typeof fKind)} className="w-full rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-2 py-1.5">
                <option value="daily">Setiap hari</option>
                <option value="weekly">Hari tertentu tiap minggu</option>
                <option value="lunarMonthly">Tanggal Hijriah tiap bulan</option>
                <option value="lunarYearly">Tanggal Hijriah tiap tahun</option>
                <option value="specific">Tanggal tertentu</option>
              </select>
            </label>
          </div>

          {fKind === 'weekly' && (
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((w, i) => (
                <label key={w} className={`px-2 py-1 rounded border cursor-pointer ${fWeekdays.includes(i) ? 'bg-emerald-600 text-white hover:bg-emerald-700 border-transparent' : 'border-slate-200 dark:border-white/10'}`}>
                  <input
                    type="checkbox" className="hidden" checked={fWeekdays.includes(i)}
                    onChange={() => setFWeekdays(fWeekdays.includes(i) ? fWeekdays.filter((x) => x !== i) : [...fWeekdays, i])}
                  />
                  {w}
                </label>
              ))}
            </div>
          )}
          {(fKind === 'lunarMonthly' || fKind === 'lunarYearly') && (
            <div className="flex flex-wrap items-center gap-2">
              {fKind === 'lunarYearly' && (
                <select value={fLunarMonth} onChange={(e) => setFLunarMonth(+e.target.value)} className="rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-2 py-1.5">
                  {HIJRI_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
              )}
              <span>tanggal</span>
              <input type="number" min={1} max={30} value={fLunarDay} onChange={(e) => setFLunarDay(+e.target.value)} className="w-16 rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-2 py-1.5" />
              <span className="text-xs text-slate-500 dark:text-white/40">Hijriah (±1-2 hari dari keputusan resmi pemerintah)</span>
            </div>
          )}
          {fKind === 'specific' && (
            <input
              value={fDates} onChange={(e) => setFDates(e.target.value)} placeholder="2026-03-20, 2026-03-27"
              className="w-full rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-2 py-1.5"
            />
          )}

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5">
              <input type="radio" checked={fAnchor === 'fixed'} onChange={() => setFAnchor('fixed')} />
              <input type="time" value={fTime} onChange={(e) => setFTime(e.target.value)} className="rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-1.5 py-0.5" />
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" checked={fAnchor === 'prayer'} onChange={() => setFAnchor('prayer')} />
              <input
                type="number" value={fOffset} onChange={(e) => setFOffset(+e.target.value)} className="w-16 rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-1.5 py-0.5"
                disabled={fAnchor !== 'prayer'}
              />
              <span>mnt dari</span>
              <select value={fPrayer} onChange={(e) => setFPrayer(e.target.value as typeof fPrayer)} disabled={fAnchor !== 'prayer'} className="rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.05] px-2 py-1 capitalize">
                {PRAYERS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={addSchedule} disabled={busy || !fItem}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 px-3 py-1.5 disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Simpan jadwal
            </button>
            <button onClick={() => setShowForm(false)} className="text-slate-500 dark:text-white/40">Batal</button>
          </div>
        </div>
      )}
    </section>
  );
}
