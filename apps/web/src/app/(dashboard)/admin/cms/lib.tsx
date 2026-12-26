'use client';

/** Shared bits for the CMS admin pages: upload + small form primitives. */
/** @deprecated use uploadMediaImage from '@/lib/media-upload' — uploads now go
    into the shared media library so files are registered. Kept as a wrapper. */
export async function uploadCmsImage(file: File): Promise<string> {
  const { uploadMediaImage } = await import('@/lib/media-upload');
  return uploadMediaImage(file);
}

export const inputCls = 'w-full rounded-lg bg-white dark:bg-white/5 border border-slate-300 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-white/30 focus:outline-none focus:border-blue-400';
export const labelCls = 'block text-xs font-medium text-slate-500 dark:text-white/50 mb-1';
export const btnPrimary = 'rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 transition-colors';
export const btnGhost = 'rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-white transition-colors';
export const btnDanger = 'rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 transition-colors';
export const cardCls = 'rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 p-4';
/** UI-01 — modal wajib solid: elemen di belakangnya tidak boleh menembus sama sekali. */
export const modalCls = 'rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 p-4 shadow-2xl';

export function unwrap<T>(json: unknown): T {
  return ((json as { data?: T }).data ?? json) as T;
}
