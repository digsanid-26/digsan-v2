'use client';

import { getTokens } from '@/lib/auth';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

/** Upload an image into the shared media library — every picker and admin
    upload flow goes here so files are always registered, never orphans. */
export async function uploadMediaImage(file: File): Promise<string> {
  const tokens = getTokens();
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch(`${API_URL}/admin/media/uploads`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokens?.accessToken ?? ''}` },
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(((json as { data?: { message?: string } }).data ?? json as { message?: string }).message ?? 'Gagal mengunggah gambar');
  return ((json as { data?: { url: string } }).data ?? json).url as string;
}
