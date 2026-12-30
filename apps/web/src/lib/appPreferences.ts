'use client';

/**
 * AKUN-05 — preferensi aktif/nonaktif aplikasi untuk navigasi.
 *
 * Prinsip yang dijaga (cermin aturan server `app-preference.util.ts`):
 * - Tree tidak pernah disaring keluar — ia identitas keluarga.
 * - Tidak ada data preferensi (belum login / server lambat) = semua tampil.
 *   Menyembunyikan aplikasi karena cache basi lebih buruk daripada
 *   menampilkannya sebentar; preferensi ditulis ulang tiap kali dimuat.
 * - Yang dimatikan hanya tampilan navigasi — data tidak pernah dihapus.
 */

import { useEffect, useState } from 'react';
import { authedJson } from './session';
import { getTokens } from './auth';

export interface AppPreference {
  key: string;
  label: string;
  locked: boolean;
  enabled: boolean;
}

let cache: AppPreference[] | null = null;
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;

function notify() {
  listeners.forEach((fn) => fn());
}

async function fetchPrefs(): Promise<void> {
  try {
    const r = await authedJson<AppPreference[]>('/users/me/app-preferences');
    if (Array.isArray(r)) cache = r;
  } catch {
    // Gagal memuat = jangan sembunyikan apa pun (cache lama tetap dipakai).
  }
}

function ensureLoaded() {
  if (!getTokens()) return;
  if (!inflight) {
    inflight = fetchPrefs().finally(() => {
      inflight = null;
      notify();
    });
  }
}

/** Preferensi aplikasi untuk navigasi — null berarti semua tampil (belum termuat). */
export function useAppPreferences(): AppPreference[] | null {
  const [, force] = useState(0);
  useEffect(() => {
    const rerender = () => force((n) => n + 1);
    listeners.add(rerender);
    ensureLoaded();
    return () => { listeners.delete(rerender); };
  }, []);
  return cache;
}

/** Dipanggil setelah user mengubah preferensi di /akun supaya navigasi ikut segar. */
export function refreshAppPreferences(): void {
  cache = null;
  inflight = null;
  ensureLoaded();
}

/** true bila aplikasi dengan key tsb aktif — tree selalu aktif, belum termuat dianggap aktif. */
export function appEnabled(prefs: AppPreference[] | null, key: string): boolean {
  if (!prefs) return true;
  if (key === 'tree') return true;
  return prefs.find((p) => p.key === key)?.enabled ?? true;
}
