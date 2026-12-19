'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { AlertTriangle, Ban, ChevronDown, ChevronUp, Lightbulb, Loader2, Type } from 'lucide-react';

/**
 * AI-27 / AI-29 / AI-31 — Prompt Builder: form brief berpanduan untuk gambar
 * iklan. Prompt disusun SERVER (ai-prompt-builder.util) agar yang dipratinjau
 * di sini sama persis dengan yang dikirim saat generate.
 */
export type TextSpace = 'left' | 'right' | 'top' | 'bottom' | 'center' | 'none';
export type TextMode = 'overlay' | 'ai' | 'none';
export interface AdOverlayText { headline?: string; subline?: string; cta?: string; disclaimer?: string }
export interface AdBrief {
  purpose?: string;
  subject: string;
  action?: string;
  setting?: string;
  mood?: string;
  style?: string;
  lighting?: string;
  textSpace?: TextSpace;
  palette?: string[];
  aspectRatio?: string;
  textMode?: TextMode;
  aiText?: string;
  overlay?: AdOverlayText;
  extra?: string;
}
export interface LintIssue { level: 'block' | 'warn' | 'tip'; field: string; message: string }
export interface Compiled { prompt: string; issues: LintIssue[]; palette: string[] }

interface Options {
  purposes: { value: string; label: string; hint: string }[];
  textSpaces: { value: TextSpace; label: string }[];
  styles: string[];
  moods: string[];
  lightings: string[];
  occasions?: { key: string; label: string; patch: Partial<AdBrief> }[];
  aspectRatios: string[];
  spots: { id: string; label: string; aspectRatio: string; page: string }[];
  brand: { palette: string[]; font: string | null };
  tips: Record<string, { tip: string; bad?: string; good?: string }>;
}

export const EMPTY_BRIEF: AdBrief = { subject: '', textSpace: 'right', textMode: 'overlay', aspectRatio: '1:1', overlay: {} };

const inputCls = 'w-full px-3 py-2 rounded-lg text-sm border bg-white border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/10 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500/40';
const labelCls = 'block text-xs font-medium text-slate-600 dark:text-white/60 mb-1';

function Chips({ items, value, onPick }: { items: string[]; value?: string; onPick: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5 mt-1.5">
      {items.map((it) => (
        <button
          key={it}
          type="button"
          onClick={() => onPick(value === it ? '' : it)}
          className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${value === it
            ? 'bg-purple-600 border-purple-600 text-white'
            : 'border-slate-200 text-slate-600 hover:border-purple-400 dark:border-white/15 dark:text-white/60'}`}
        >
          {it}
        </button>
      ))}
    </div>
  );
}

export default function AdPromptBuilder({
  value, onChange, spotId, onSpotChange, onCompiled,
}: {
  value: AdBrief;
  onChange: (b: AdBrief) => void;
  spotId: string;
  onSpotChange: (id: string) => void;
  onCompiled?: (c: Compiled | null) => void;
}) {
  const { request } = useAuthApi();
  const [opts, setOpts] = useState<Options | null>(null);
  const [focus, setFocus] = useState('general');
  const [compiled, setCompiled] = useState<Compiled | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const onCompiledRef = useRef(onCompiled);
  onCompiledRef.current = onCompiled;

  useEffect(() => {
    request<Options>('/admin/ads/ai-builder/options').then(setOpts).catch(() => setOpts(null));
  }, [request]);

  // Pratinjau prompt + pemeriksa, debounce agar tidak membanjiri API.
  const key = JSON.stringify([value, spotId]);
  useEffect(() => {
    if (!value.subject.trim()) { setCompiled(null); onCompiledRef.current?.(null); return; }
    setCompiling(true);
    const t = setTimeout(() => {
      request<Compiled>('/admin/ads/ai-builder/compile', { method: 'POST', body: JSON.stringify({ brief: value, spotId: spotId || undefined }) })
        .then((c) => { setCompiled(c); onCompiledRef.current?.(c); })
        .catch(() => { setCompiled(null); onCompiledRef.current?.(null); })
        .finally(() => setCompiling(false));
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, request]);

  const set = (patch: Partial<AdBrief>) => onChange({ ...value, ...patch });
  const setOverlay = (patch: Partial<AdOverlayText>) => onChange({ ...value, overlay: { ...(value.overlay ?? {}), ...patch } });
  const issuesFor = (field: string) => (compiled?.issues ?? []).filter((i) => i.field === field || i.field.startsWith(`${field}.`));
  const fieldIssues = (field: string) => issuesFor(field).filter((i) => i.level !== 'tip').map((i, n) => (
    <p key={n} className={`mt-1 text-[11px] flex gap-1 ${i.level === 'block' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`}>
      {i.level === 'block' ? <Ban size={12} className="mt-0.5 shrink-0" /> : <AlertTriangle size={12} className="mt-0.5 shrink-0" />}{i.message}
    </p>
  ));
  const tip = opts?.tips[focus] ?? opts?.tips.general;
  const mode = value.textMode ?? 'overlay';

  const spot = opts?.spots.find((s) => s.id === spotId);

  return (
    <div className="space-y-4">
      {/* Panel tips kontekstual (AI-29) */}
      {tip && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-500/20 dark:bg-amber-500/5 p-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex gap-2">
            <Lightbulb size={14} className="mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p>{tip.tip}</p>
              {tip.bad && <p><span className="font-semibold">Kurang baik:</span> <span className="line-through opacity-70">{tip.bad}</span></p>}
              {tip.good && <p><span className="font-semibold">Lebih baik:</span> {tip.good}</p>}
            </div>
          </div>
        </div>
      )}

      {/* AI-28: templat kesempatan — satu klik mengisi beberapa kolom */}
      {(opts?.occasions ?? []).length > 0 && (
        <div>
          <label className={labelCls}>Templat kesempatan — isi cepat</label>
          <div className="flex flex-wrap gap-1.5">
            {(opts?.occasions ?? []).map((o) => (
              <button
                key={o.key}
                type="button"
                onClick={() => {
                  const patch = { ...(o.patch ?? {}) } as Partial<AdBrief>;
                  onChange({
                    ...value,
                    ...patch,
                    overlay: { ...(value.overlay ?? {}), ...(patch.overlay ?? {}) },
                    subject: patch.subject ?? value.subject,
                  });
                  setFocus('general');
                }}
                className="px-2.5 py-1 rounded-full text-[11px] border border-purple-300 text-purple-700 hover:bg-purple-50 dark:border-purple-500/30 dark:text-purple-300 dark:hover:bg-purple-500/10"
              >
                {o.label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-[10px] text-slate-400 dark:text-white/40">Memilih templat mengisi kolom di bawah — tetap bisa disunting sebelum generate.</p>
        </div>
      )}

      <div>
        <label className={labelCls}>1. Tujuan iklan</label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5" onFocus={() => setFocus('purpose')}>
          {(opts?.purposes ?? []).map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => { set({ purpose: value.purpose === p.value ? undefined : p.value }); setFocus('purpose'); }}
              className={`text-left px-2.5 py-2 rounded-lg border text-xs ${value.purpose === p.value
                ? 'border-purple-500 bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300'
                : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-white/70 hover:border-purple-300'}`}
            >
              <span className="font-medium block">{p.label}</span>
              <span className="text-[10px] opacity-70">{p.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>2. Penempatan (spot iklan)</label>
          <select
            value={spotId}
            onChange={(e) => {
              const s = opts?.spots.find((x) => x.id === e.target.value);
              onSpotChange(e.target.value);
              if (s) set({ aspectRatio: s.aspectRatio });
            }}
            className={inputCls}
          >
            <option value="">— Bebas (pilih rasio) —</option>
            {(opts?.spots ?? []).map((s) => <option key={s.id} value={s.id}>{s.label} · {s.aspectRatio}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls}>Rasio</label>
          <select value={value.aspectRatio ?? '1:1'} onChange={(e) => set({ aspectRatio: e.target.value })} className={inputCls} disabled={!!spot}>
            {(opts?.aspectRatios ?? ['1:1']).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          {fieldIssues('aspectRatio')}
        </div>
      </div>

      <div>
        <label className={labelCls}>3. Subjek — apa/siapa yang TERLIHAT *</label>
        <textarea
          value={value.subject}
          onFocus={() => setFocus('subject')}
          onChange={(e) => set({ subject: e.target.value })}
          rows={2}
          placeholder="mis. tiga generasi keluarga berbatik — kakek, orang tua, dua anak — tertawa bersama"
          className={inputCls}
        />
        {fieldIssues('subject')}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>Aksi</label>
          <input value={value.action ?? ''} onFocus={() => setFocus('action')} onChange={(e) => set({ action: e.target.value })} placeholder="mis. melihat album foto lama" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Latar / tempat</label>
          <input value={value.setting ?? ''} onFocus={() => setFocus('setting')} onChange={(e) => set({ setting: e.target.value })} placeholder="mis. teras rumah joglo saat sore" className={inputCls} />
        </div>
      </div>

      <div>
        <label className={labelCls}>4. Gaya visual</label>
        <input value={value.style ?? ''} onFocus={() => setFocus('style')} onChange={(e) => set({ style: e.target.value })} placeholder="pilih atau ketik sendiri" className={inputCls} />
        <Chips items={opts?.styles ?? []} value={value.style} onPick={(v) => { set({ style: v }); setFocus('style'); }} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>Pencahayaan</label>
          <input value={value.lighting ?? ''} onFocus={() => setFocus('lighting')} onChange={(e) => set({ lighting: e.target.value })} className={inputCls} />
          <Chips items={opts?.lightings ?? []} value={value.lighting} onPick={(v) => { set({ lighting: v }); setFocus('lighting'); }} />
        </div>
        <div>
          <label className={labelCls}>Suasana</label>
          <input value={value.mood ?? ''} onFocus={() => setFocus('mood')} onChange={(e) => set({ mood: e.target.value })} className={inputCls} />
          <Chips items={opts?.moods ?? []} value={value.mood} onPick={(v) => { set({ mood: v }); setFocus('mood'); }} />
        </div>
      </div>

      <div>
        <label className={labelCls}>5. Komposisi — ruang kosong untuk teks</label>
        <div className="flex flex-wrap gap-1.5">
          {(opts?.textSpaces ?? []).map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => { set({ textSpace: t.value }); setFocus('textSpace'); }}
              className={`px-2.5 py-1 rounded-lg border text-xs ${value.textSpace === t.value
                ? 'border-purple-500 bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300'
                : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-white/60'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {fieldIssues('textSpace')}
      </div>

      <div>
        <label className={labelCls}>6. Palet warna (HEX)</label>
        <input
          value={(value.palette ?? []).join(', ')}
          onFocus={() => setFocus('palette')}
          onChange={(e) => set({ palette: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })}
          placeholder={opts?.brand.palette.length ? `kosong = palet merek ${opts.brand.palette.join(', ')}` : '#1E3A5F, #D4A943'}
          className={inputCls}
        />
        <div className="flex gap-1 mt-1.5">
          {(compiled?.palette ?? opts?.brand.palette ?? []).map((c) => (
            <span key={c} title={c} className="w-5 h-5 rounded border border-slate-200 dark:border-white/10" style={{ background: c }} />
          ))}
        </div>
        {fieldIssues('palette')}
      </div>

      {/* Teks (AI-31): default ditempel terpisah */}
      <div className="rounded-lg border border-slate-200 dark:border-white/10 p-3 space-y-3">
        <div className="flex items-center gap-2">
          <Type size={14} className="text-purple-500" />
          <span className="text-xs font-semibold text-slate-700 dark:text-white/80">7. Teks pada gambar</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([['overlay', 'Ditempel terpisah (disarankan)'], ['ai', 'Digambar AI'], ['none', 'Tanpa teks']] as [TextMode, string][]).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => { set({ textMode: m }); setFocus(m === 'overlay' ? 'overlay' : 'textMode'); }}
              className={`px-2.5 py-1 rounded-lg border text-xs ${mode === m
                ? 'border-purple-500 bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300'
                : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-white/60'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === 'overlay' && (
          <div className="grid grid-cols-2 gap-2" onFocus={() => setFocus('overlay')}>
            <input value={value.overlay?.headline ?? ''} onChange={(e) => setOverlay({ headline: e.target.value })} placeholder="Judul — mis. Reuni Keluarga Besar 2027" className={`${inputCls} col-span-2`} />
            <input value={value.overlay?.subline ?? ''} onChange={(e) => setOverlay({ subline: e.target.value })} placeholder="Subjudul — mis. Sabtu, 12 Juni · Yogyakarta" className={inputCls} />
            <input value={value.overlay?.cta ?? ''} onChange={(e) => setOverlay({ cta: e.target.value })} placeholder="Tombol — mis. Daftar Sekarang" className={inputCls} />
            <input value={value.overlay?.disclaimer ?? ''} onChange={(e) => setOverlay({ disclaimer: e.target.value })} placeholder="Disclaimer (ditempel persis, opsional)" className={`${inputCls} col-span-2`} />
            <p className="col-span-2 text-[10px] text-slate-400 dark:text-white/40">
              Teks ditempel server dengan font &amp; warna merek{opts?.brand.font ? ` (${opts.brand.font})` : ''} — ejaan dijamin sesuai ketikan. Label &quot;Dibuat dengan AI&quot; ditambahkan otomatis.
            </p>
            <div className="col-span-2">{fieldIssues('overlay')}</div>
          </div>
        )}
        {mode === 'ai' && (
          <div onFocus={() => setFocus('textMode')}>
            <input value={value.aiText ?? ''} onChange={(e) => set({ aiText: e.target.value })} placeholder="Maks 6 kata — mis. Selamat Idulfitri" className={inputCls} />
            {fieldIssues('aiText')}
          </div>
        )}
      </div>

      <div>
        <label className={labelCls}>Detail tambahan (opsional)</label>
        <input value={value.extra ?? ''} onFocus={() => setFocus('extra')} onChange={(e) => set({ extra: e.target.value })} placeholder="mis. ketupat dan lampu hias di meja" className={inputCls} />
        {fieldIssues('extra')}
      </div>

      {/* Prompt final transparan (AI-27) */}
      <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
        <button type="button" onClick={() => setShowPrompt(!showPrompt)} className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-600 dark:text-white/60">
          <span className="flex items-center gap-1.5">
            Prompt yang akan dikirim {compiling && <Loader2 size={12} className="animate-spin" />}
            {compiled && compiled.issues.filter((i) => i.level === 'tip').length > 0 && (
              <span className="px-1.5 rounded bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">{compiled.issues.filter((i) => i.level === 'tip').length} saran</span>
            )}
          </span>
          {showPrompt ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        {showPrompt && (
          <div className="px-3 pb-3 space-y-2">
            <p className="text-[11px] text-slate-500 dark:text-white/50 whitespace-pre-wrap font-mono">{compiled?.prompt ?? 'Isi subjek untuk melihat prompt.'}</p>
            {(compiled?.issues ?? []).filter((i) => i.level === 'tip').map((i, n) => (
              <p key={n} className="text-[11px] text-slate-500 dark:text-white/50 flex gap-1"><Lightbulb size={12} className="mt-0.5 shrink-0 text-amber-500" />{i.message}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
