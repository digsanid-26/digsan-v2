'use client';

/** Shared bits for the CMS admin pages: upload + small form primitives. */
import { getTokens } from '@/lib/auth';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export async function uploadCmsImage(file: File): Promise<string> {
  const tokens = getTokens();
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch(`${API_URL}/admin/cms/uploads`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokens?.accessToken ?? ''}` },
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { message?: string }).message ?? 'Gagal mengunggah gambar');
  return ((json as { data?: { url: string } }).data ?? json).url as string;
}

export const inputCls = 'w-full rounded-lg bg-white dark:bg-white/5 border border-slate-300 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-white/30 focus:outline-none focus:border-blue-400';
export const labelCls = 'block text-xs font-medium text-slate-500 dark:text-white/50 mb-1';
export const btnPrimary = 'rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 transition-colors';
export const btnGhost = 'rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-white transition-colors';
export const btnDanger = 'rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 transition-colors';
export const cardCls = 'rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 p-4';

export function unwrap<T>(json: unknown): T {
  return ((json as { data?: T }).data ?? json) as T;
}
