'use client';

import { authedFetch } from './session';

/** Upload an image into the shared media library — every picker and admin
    upload flow goes here so files are always registered, never orphans.
    authedFetch: token kedaluwarsa diperbarui otomatis — unggahan tidak lagi
    gagal karena sesi habis di tengah pekerjaan. */
export async function uploadMediaImage(file: File): Promise<string> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await authedFetch('/admin/media/uploads', {
    method: 'POST',
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(((json as { data?: { message?: string } }).data ?? json as { message?: string }).message ?? 'Gagal mengunggah gambar');
  return ((json as { data?: { url: string } }).data ?? json).url as string;
}
