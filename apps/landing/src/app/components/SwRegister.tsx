'use client';

/**
 * PS-20 — mendaftarkan service worker mode offline halaman persemayaman.
 * Diam total: tidak ada UI, tidak ada prompt. Cakupan cache hanya halaman
 * yang benar-benar pernah dibuka — lihat komentar di public/sw.js.
 */

import { useEffect } from 'react';

export default function SwRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') return; // dev tidak di-cache — perubahan kode harus langsung terlihat
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);
  return null;
}
