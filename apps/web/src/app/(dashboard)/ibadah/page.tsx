'use client';

/**
 * IB-05 — Halaman Ibadah (Muhasabah Pribadi). Pagar ruh yang dijaga di UI:
 * - penegasan "angka hanyalah alat bantu" tampil di SETIAP layar (pagar 3)
 * - tidak ada leaderboard/perbandingan/berbagi — halaman ini zona bebas iklan
 * - pengurang (MINUS) hanya tampil bila diaktifkan sendiri (default mati)
 * - lencana konsistensi tampil privat, tanpa angka ibadah
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import IbadahSchedulePanel from '@/components/ibadah-schedule-panel';
import IbadahWidget from '@/components/ibadah-widget';
import {
  Loader2, Plus, X, Settings, Trash2, Download, EyeOff, Minus as MinusIcon,
  Flame, Award, ChevronDown, ChevronUp, Check,
} from 'lucide-react';

// ─── Tipe ───

type Template = { id: string; key: string; name: string; kind: 'PLUS' | 'MINUS' | 'REPENT'; defaultWeight: number; unit: string | null; draft: boolean };
type Religion = { key: string; name: string; templates: Template[] };
type Item = { id: string; templateId: string | null; name: string; kind: 'PLUS' | 'MINUS' | 'REPENT'; weight: number; hidden: boolean; target: number | null; unit: string | null; custom: boolean };
type Totals = { plus: number; minus: number; total: number; count: number };
type Summary = {
  configured: boolean; religionKey: string | null; minusEnabled: boolean;
  periods: { day: Totals; week: Totals; month: Totals; year: Totals };
  streak: number; badges: Array<{ key: string; label: string; days: number }>;
};
type LogRow = { id: string; itemId: string; itemName: string; kind: string; at: string; quantity: number; weight: number; value: number; note: string | null; verifiedBy: string | null };

const PENEGASAN = 'Nilai di sini adalah penanda pribadi untuk membantu Anda istiqamah, bukan ukuran pahala yang sesungguhnya. Hanya Tuhan yang Maha Mengetahui.';

const KIND_STYLE: Record<string, { label: string; cls: string }> = {
  PLUS: { label: 'Penambah', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20' },
  REPENT: { label: 'Jalan kembali', cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/20' },
  MINUS: { label: 'Pengurang', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/20' },
};

export default function IbadahPage() {
  const { request } = useAuthApi();
  const tzOffset = -new Date().getTimezoneOffset(); // menit dari UTC

  const [summary, setSummary] = useState<Summary | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [religions, setReligions] = useState<Religion[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'year'>('day');
  const [showSettings, setShowSettings] = useState(false);
  const [showManage, setShowManage] = useState(false);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, it] = await Promise.all([
        request<Summary>(`/ibadah/summary?tzOffset=${tzOffset}`),
        request<Item[]>('/ibadah/items'),
      ]);
      setSummary(s);
      setItems(it);
      if (s.configured) {
        const since = new Date();
        since.setDate(since.getDate() - 70); // 10 minggu untuk kalender streak
        setLogs(await request<LogRow[]>(`/ibadah/logs?from=${since.toISOString()}`));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [request, tzOffset]);

  useEffect(() => {
    request<Religion[]>('/ibadah/religions').then(setReligions).catch(() => {});
    load();
  }, [request, load]);

  // ─── Aksi ───

  const chooseReligion = async (key: string) => {
    setBusy(true);
    try {
      await request('/ibadah/settings', { method: 'PUT', body: JSON.stringify({ religionKey: key }) });
      setMsg('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const quickLog = async (item: Item, note?: string) => {
    setBusy(true);
    setMsg('');
    try {
      await request('/ibadah/logs', {
        method: 'POST',
        body: JSON.stringify({ itemId: item.id, ...(note ? { note } : {}) }),
      });
      setNoteFor(null);
      setNoteText('');
      setMsg(`Tercatat: ${item.name}`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const deleteLog = async (id: string) => {
    try {
      await request(`/ibadah/logs/${id}`, { method: 'DELETE' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const addCustom = async (name: string, kind: 'PLUS' | 'REPENT') => {
    setBusy(true);
    try {
      await request('/ibadah/items', { method: 'POST', body: JSON.stringify({ customName: name, kind }) });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleHidden = async (item: Item) => {
    await request(`/ibadah/items/${item.id}`, { method: 'PUT', body: JSON.stringify({ hidden: !item.hidden }) });
    await load();
  };

  const setWeight = async (item: Item, weight: number) => {
    await request(`/ibadah/items/${item.id}`, { method: 'PUT', body: JSON.stringify({ weight }) });
    await load();
  };

  const toggleMinus = async () => {
    if (!summary) return;
    await request('/ibadah/settings', { method: 'PUT', body: JSON.stringify({ minusEnabled: !summary.minusEnabled }) });
    await load();
  };

  const exportData = async () => {
    const data = await request<Record<string, unknown>>('/ibadah/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ibadah-saya-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const eraseAll = async () => {
    const confirm1 = window.confirm('Hapus TOTAL seluruh data ibadah Anda? Ini benar-benar menghapus baris dari basis data dan tidak bisa dikembalikan.');
    if (!confirm1) return;
    const confirm2 = window.confirm('Yakin? Catatan, riwayat, dan pengaturan ibadah akan hilang permanen.');
    if (!confirm2) return;
    await request('/ibadah/data', { method: 'DELETE' });
    setMsg('Seluruh data ibadah Anda telah dihapus permanen.');
    await load();
  };

  // ─── Kalender streak (10 minggu) ───

  const calendar = useMemo(() => {
    const days = new Set<string>();
    for (const l of logs) {
      if (l.kind !== 'MINUS') days.add(l.at.slice(0, 10));
    }
    const weeks: Array<Array<{ key: string; filled: boolean; future: boolean }>> = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // Mundur ke Senin 9 minggu lalu
    const start = new Date(today);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 9 * 7);
    for (let w = 0; w < 10; w++) {
      const week: Array<{ key: string; filled: boolean; future: boolean }> = [];
      for (let d = 0; d < 7; d++) {
        const cur = new Date(start);
        cur.setDate(start.getDate() + w * 7 + d);
        const key = cur.toISOString().slice(0, 10);
        week.push({ key, filled: days.has(key), future: cur > today });
      }
      weeks.push(week);
    }
    return weeks;
  }, [logs]);

  // ─── Render ───

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
      </div>
    );
  }

  // Layar penegasan selalu ada — komponen kecil di bawah.
  const PenegasanBar = (
    <p className="text-xs text-center text-slate-500 dark:text-white/40 italic px-4 py-2 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/[0.05]">
      {PENEGASAN}
    </p>
  );

  // ── Layar pemilihan agama (belum dikonfigurasi) ──
  if (!summary?.configured || !summary.religionKey) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10 space-y-6">
        <div className="text-center space-y-3">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Ibadah — catatan pribadi Anda</h1>
          <p className="text-sm text-slate-600 dark:text-white/60 leading-relaxed">
            Alat kejujuran pada diri sendiri. Catatan Anda <strong>privat mutlak</strong>: terenkripsi,
            tidak ada papan peringkat, tidak dibagikan, tidak dipakai iklan, dan tidak dapat ditukar hadiah.
          </p>
          {PenegasanBar}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-700 dark:text-white/80">Pilih agama Anda untuk butir ibadah bawaan (bisa disesuaikan nanti):</p>
          <p className="text-xs text-slate-500 dark:text-white/40">Pilihan ini terpisah dari data agama di profil Anda dan tidak saling membaca.</p>
          <div className="grid gap-2 pt-2">
            {religions.map((r) => (
              <button
                key={r.key}
                disabled={busy}
                onClick={() => chooseReligion(r.key)}
                className="flex items-center justify-between px-4 py-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] hover:border-emerald-400 dark:hover:border-emerald-500/40 transition-colors text-left disabled:opacity-50"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{r.name}</p>
                  <p className="text-xs text-slate-500 dark:text-white/40">
                    {r.templates.length > 0 ? `${r.templates.filter((t) => t.kind === 'PLUS').length} butir bawaan (draf, menunggu peninjau)` : 'Mulai dengan butir kustom Anda sendiri'}
                  </p>
                </div>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 text-emerald-500 opacity-0 group-hover:opacity-100" />}
              </button>
            ))}
          </div>
        </div>
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
    );
  }

  // ── Layar utama ──
  const totals = summary.periods[period];
  const visibleItems = items.filter((i) => !i.hidden && (i.kind !== 'MINUS' || summary.minusEnabled));
  const religion = religions.find((r) => r.key === summary.religionKey);

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Ibadah</h1>
          <p className="text-xs text-slate-500 dark:text-white/40">{religion?.name ?? summary.religionKey} · privat mutlak · terenkripsi · zona bebas iklan</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowManage(!showManage)} className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-white/60 hover:bg-slate-50 dark:hover:bg-white/5">
            Atur butir
          </button>
          <a href="/ibadah/peninjau" className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-500 dark:text-white/50 hover:bg-slate-50 dark:hover:bg-white/5" title="Meja peninjau (dewan template)">
            <Award className="w-4 h-4" />
          </a>
          <button onClick={() => setShowSettings(!showSettings)} className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-500 dark:text-white/50 hover:bg-slate-50 dark:hover:bg-white/5" title="Pengaturan">
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      <IbadahWidget />

      {PenegasanBar}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {msg && <p className="text-sm text-emerald-600 dark:text-emerald-400">{msg}</p>}

      {/* Tiga angka */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex gap-1 text-xs">
            {([['day', 'Hari ini'], ['week', 'Minggu'], ['month', 'Bulan'], ['year', 'Tahun']] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setPeriod(k)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${period === k ? 'bg-emerald-600 text-white' : 'text-slate-500 dark:text-white/50 hover:bg-slate-100 dark:hover:bg-white/5'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-sm font-semibold text-orange-600 dark:text-orange-400" title={`${summary.streak} hari berurutan`}>
            <Flame className="w-4 h-4" />
            {summary.streak} hari
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{totals.plus % 1 === 0 ? totals.plus : totals.plus.toFixed(1)}</p>
            <p className="text-xs text-slate-500 dark:text-white/40">Penambah</p>
          </div>
          <div>
            <p className={`text-2xl font-bold ${summary.minusEnabled ? 'text-rose-500 dark:text-rose-400' : 'text-slate-300 dark:text-white/20'}`}>
              {summary.minusEnabled ? (totals.minus % 1 === 0 ? totals.minus : totals.minus.toFixed(1)) : '—'}
            </p>
            <p className="text-xs text-slate-500 dark:text-white/40">Pengurang{!summary.minusEnabled && ' (nonaktif)'}</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">{totals.total % 1 === 0 ? totals.total : totals.total.toFixed(1)}</p>
            <p className="text-xs text-slate-500 dark:text-white/40">Angka ibadah</p>
          </div>
        </div>

        {/* Kalender streak */}
        <div>
          <p className="text-xs text-slate-500 dark:text-white/40 mb-2">10 minggu terakhir</p>
          <div className="flex gap-1">
            {calendar.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-1 flex-1">
                {week.map((d) => (
                  <div
                    key={d.key}
                    title={d.key}
                    className={`aspect-square rounded-[4px] ${
                      d.future ? 'bg-transparent' : d.filled ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-slate-100 dark:bg-white/[0.06]'
                    }`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* Lencana konsistensi privat — tanpa angka ibadah */}
        {summary.badges.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {summary.badges.map((b) => (
              <span key={b.key} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20">
                <Award className="w-3.5 h-3.5" /> {b.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Catat cepat */}
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-white/80">Catat</h2>
        <div className="grid gap-2">
          {visibleItems.map((item) => (
            <div key={item.id} className="flex items-center gap-2">
              <button
                disabled={busy}
                onClick={() => quickLog(item)}
                className={`flex-1 flex items-center justify-between px-4 py-3 rounded-xl border text-left transition-colors disabled:opacity-50 hover:brightness-[0.98] dark:hover:brightness-110 ${KIND_STYLE[item.kind].cls}`}
              >
                <div>
                  <p className="font-medium">{item.name}</p>
                  <p className="text-xs opacity-70">
                    {KIND_STYLE[item.kind].label} · bobot {item.weight}{item.unit ? ` · per ${item.unit}` : ''}{item.target ? ` · target ${item.target}` : ''}
                  </p>
                </div>
                <Plus className="w-5 h-5 shrink-0" />
              </button>
              <button
                onClick={() => { setNoteFor(noteFor === item.id ? null : item.id); setNoteText(''); }}
                className="p-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5"
                title="Catat dengan catatan muhasabah (terenkripsi)"
              >
                {noteFor === item.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {noteFor === item.id && null}
            </div>
          ))}
        </div>
        {noteFor && (
          <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-2 bg-white dark:bg-white/[0.03]">
            <p className="text-xs text-slate-500 dark:text-white/40">Catatan untuk <strong>{items.find((i) => i.id === noteFor)?.name}</strong> — terenkripsi, hanya Anda yang bisa membacanya.</p>
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={2}
              placeholder="Muhasabah singkat (opsional)…"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <button
              disabled={busy}
              onClick={() => { const it = items.find((i) => i.id === noteFor); if (it) quickLog(it, noteText.trim() || undefined); }}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Simpan catatan
            </button>
          </div>
        )}
      </div>

      {/* Jadwal & pengingat (IB-08/09) — hanya setelah agama dipilih */}
      {summary.configured && <IbadahSchedulePanel items={items} />}

      {/* Atur butir */}
      {showManage && (
        <ManagePanel
          items={items}
          minusEnabled={summary.minusEnabled}
          onAddCustom={addCustom}
          onToggleHidden={toggleHidden}
          onSetWeight={setWeight}
          busy={busy}
        />
      )}

      {/* Pengaturan */}
      {showSettings && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-white/80">Pengaturan</h2>
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={summary.minusEnabled} onChange={toggleMinus} className="mt-1" />
            <span>
              <span className="text-sm font-medium text-slate-700 dark:text-white/80 block">Catat pengurang (muhasabah kekurangan)</span>
              <span className="text-xs text-slate-500 dark:text-white/40">Mati secara default. Sebagian orang hanya ingin mencatat yang positif — keduanya baik. Tidak ada notifikasi tentang pengurang, dan selalu ada jalan kembali lewat catatan taubat.</span>
            </span>
          </label>

          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-3">
            <button onClick={exportData} className="flex items-center gap-2 text-sm text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white">
              <Download className="w-4 h-4" /> Ekspor seluruh data saya (JSON)
            </button>
            <button onClick={eraseAll} className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 hover:underline">
              <Trash2 className="w-4 h-4" /> Hapus total seluruh data ibadah
            </button>
            <p className="text-xs text-slate-400 dark:text-white/30">Hapus total benar-benar menghapus baris dari basis data — bukan sekadar menyembunyikan.</p>
          </div>
        </div>
      )}

      {/* Riwayat */}
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-white/80">Riwayat terbaru</h2>
        {logs.length === 0 && <p className="text-sm text-slate-400 dark:text-white/30">Belum ada catatan — mulai dari tombol di atas.</p>}
        <div className="space-y-1.5">
          {logs.slice(0, 15).map((l) => (
            <div key={l.id} className="flex items-center gap-3 px-3 py-2 rounded-lg bg-white dark:bg-white/[0.03] border border-slate-100 dark:border-white/[0.05]">
              <span className={`w-2 h-2 rounded-full shrink-0 ${l.kind === 'MINUS' ? 'bg-rose-400' : l.kind === 'REPENT' ? 'bg-sky-400' : 'bg-emerald-500'}`} />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-slate-800 dark:text-white/80 truncate">
                  {l.itemName}
                  {l.quantity > 1 && <span className="text-xs text-slate-400"> ×{l.quantity}</span>}
                </p>
                {l.note && <p className="text-xs text-slate-500 dark:text-white/40 truncate italic">{l.note}</p>}
                {l.verifiedBy && <p className="text-xs text-sky-600 dark:text-sky-400">Terverifikasi</p>}
              </div>
              <span className="text-xs text-slate-400 dark:text-white/30 shrink-0">
                {new Date(l.at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
              </span>
              <button onClick={() => deleteLog(l.id)} className="p-1 text-slate-300 hover:text-red-500 dark:text-white/20 dark:hover:text-red-400" title="Hapus catatan ini">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Panel atur butir ───

function ManagePanel({ items, minusEnabled, onAddCustom, onToggleHidden, onSetWeight, busy }: {
  items: Item[];
  minusEnabled: boolean;
  onAddCustom: (name: string, kind: 'PLUS' | 'REPENT') => void;
  onToggleHidden: (item: Item) => void;
  onSetWeight: (item: Item, weight: number) => void;
  busy: boolean;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'PLUS' | 'REPENT'>('PLUS');

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-5 space-y-4">
      <h2 className="text-sm font-semibold text-slate-700 dark:text-white/80">Atur butir ibadah</h2>

      <div className="space-y-2">
        {items.filter((i) => i.kind !== 'MINUS' || minusEnabled).map((item) => (
          <div key={item.id} className={`flex items-center gap-2 ${item.hidden ? 'opacity-40' : ''}`}>
            <span className="flex-1 text-sm text-slate-700 dark:text-white/70 truncate">
              {item.name}
              {item.custom && <span className="text-xs text-slate-400"> (kustom)</span>}
            </span>
            <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-white/40">
              bobot
              <input
                type="number"
                min={0}
                step={0.5}
                defaultValue={item.weight}
                onBlur={(e) => {
                  const w = parseFloat(e.target.value);
                  if (!isNaN(w) && w !== item.weight && w >= 0) onSetWeight(item, w);
                }}
                className="w-14 px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-white/10 bg-transparent"
              />
            </label>
            <button onClick={() => onToggleHidden(item)} className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white/70" title={item.hidden ? 'Tampilkan lagi' : 'Sembunyikan'}>
              <EyeOff className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ibadah kustom baru…"
          className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent"
        />
        <select value={kind} onChange={(e) => setKind(e.target.value as 'PLUS' | 'REPENT')} className="px-2 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900">
          <option value="PLUS">Penambah</option>
          <option value="REPENT">Jalan kembali</option>
        </select>
        <button
          disabled={busy || !name.trim()}
          onClick={() => { onAddCustom(name.trim(), kind); setName(''); }}
          className="px-3 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
      <p className="text-xs text-slate-400 dark:text-white/30">Bobot pribadi Anda bebas diatur — angka hanyalah alat bantu disiplin, bukan ukuran pahala.</p>
    </div>
  );
}
