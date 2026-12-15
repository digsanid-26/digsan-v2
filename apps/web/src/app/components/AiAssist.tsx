'use client';

import { useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { mediaUrl } from '@/lib/media';
import { Sparkles, Loader2, X } from 'lucide-react';

/**
 * Reusable "Bantu dengan AI" row (AI-09/10/11). Each action describes a task
 * run; results always land in a preview first and only enter the document
 * when the admin presses "Pakai" — AI output is always a draft (rancangan §4).
 */
export interface AiAction {
  label: string;
  taskKey: string;
  /** Build the prompt variables at click time (fresh form state). */
  vars: () => Record<string, unknown>;
  instruction?: string;
  /** image actions apply the media url; text actions apply the text. */
  kind: 'text' | 'image';
  apply: (value: string) => void;
}

export default function AiAssist({ actions, className = '' }: { actions: AiAction[]; className?: string }) {
  const { request } = useAuthApi();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ action: AiAction; value: string } | null>(null);

  const run = async (action: AiAction) => {
    setBusy(action.label);
    setError('');
    setPreview(null);
    try {
      const r = await request('/admin/ai/run', {
        method: 'POST',
        body: JSON.stringify({ taskKey: action.taskKey, vars: action.vars(), instruction: action.instruction }),
      });
      const value = r.kind === 'text' ? r.text : r.url;
      if (!value) throw new Error('Keluaran kosong');
      setPreview({ action, value });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI gagal — coba lagi');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Sparkles size={13} className="text-violet-500" />
        <span className="text-[11px] font-medium text-slate-400 mr-1">Bantu dengan AI:</span>
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            onClick={() => run(a)}
            disabled={!!busy}
            className="px-2 py-1 rounded-md text-[11px] font-medium bg-violet-50 dark:bg-violet-500/10 text-violet-600 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-500/20 disabled:opacity-50 flex items-center gap-1"
          >
            {busy === a.label ? <Loader2 size={11} className="animate-spin" /> : null}
            {a.label}
          </button>
        ))}
      </div>
      {error && <p className="text-xs text-rose-500 mt-1">{error}</p>}
      {preview && (
        <div className="mt-2 rounded-lg border border-violet-200 dark:border-violet-500/30 bg-violet-50/50 dark:bg-violet-500/5 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-violet-600 dark:text-violet-300">Draf AI — periksa sebelum dipakai</p>
            <button type="button" onClick={() => setPreview(null)}><X size={13} className="text-slate-400" /></button>
          </div>
          {preview.action.kind === 'image' ? (
            <img src={mediaUrl(preview.value)} alt="Draf AI" className="w-full max-h-48 object-contain rounded-md bg-white" />
          ) : (
            <pre className="text-xs whitespace-pre-wrap max-h-56 overflow-auto font-sans">{preview.value}</pre>
          )}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setPreview(null)} className="px-2.5 py-1 rounded-md text-[11px] text-slate-500 hover:text-slate-700 dark:hover:text-white/70">Buang</button>
            <button
              type="button"
              onClick={() => { preview.action.apply(preview.value); setPreview(null); }}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-violet-600 text-white hover:bg-violet-500"
            >
              Pakai
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
