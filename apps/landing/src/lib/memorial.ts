/**
 * PS-09 — akses server-side ke endpoint persemayaman publik.
 * GET publik tidak menulis apa pun; lokasi KELUARGA/PRIVAT sudah disaring server
 * (latitude/longitude/directions selalu null untuk visibilitas non-PUBLIK).
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://api.digsan.id/api';

export interface MemorialPhoto { url: string; kind: string; caption: string | null; isPrimary: boolean }

export interface MemorialActive {
  status: 'active';
  allowIndexing: boolean;
  person: {
    displayName: string;
    photo: string | null;
    birthDate: string | null;
    birthDatePrecision: string;
    deathDate: string | null;
    deathDatePrecision: string;
  };
  nasab: string | null;
  burial: {
    placeKind: string;
    cemeteryName: string | null;
    region: string | null;
    block: string | null;
    plotRow: string | null;
    plotNumber: string | null;
    burialDate: string | null;
    burialDatePrecision: string;
    showHijri: boolean;
    epitaph: string | null;
    prayerPreset: string | null;
    directions: string | null;
    latitude: number | null;
    longitude: number | null;
    locationHidden: boolean;
  };
  photos: MemorialPhoto[];
  familySlug: string | null;
}

export type Memorial =
  | MemorialActive
  | { status: 'retired' }
  | { status: 'missing' };

export async function getMemorial(code: string): Promise<Memorial> {
  try {
    const res = await fetch(`${API_URL}/public/burial/${encodeURIComponent(code)}`, { next: { revalidate: 60 } });
    if (!res.ok) return { status: 'missing' };
    const j = await res.json();
    return (j?.data ?? j) as Memorial;
  } catch {
    return { status: 'missing' };
  }
}

/** PS-19 — pesan buku kenangan yang SUDAH disetujui keluarga (server tidak pernah mengirim yang lain). */
export async function getMemorialMessages(code: string): Promise<{ id: string; authorName: string | null; body: string; createdAt: string }[]> {
  try {
    const res = await fetch(`${API_URL}/public/burial/${encodeURIComponent(code)}/messages`, { next: { revalidate: 60 } });
    if (!res.ok) return [];
    const j = await res.json();
    return (j?.data ?? j ?? []) as { id: string; authorName: string | null; body: string; createdAt: string }[];
  } catch {
    return [];
  }
}

export const memorialFileUrl = (url: string | null | undefined) => {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${API_URL.replace(/\/api$/, '')}${url}`;
};

/** "1950 – 2024" atau tanggal lengkap bila presisi EXACT. */
export function fmtYears(p: MemorialActive['person']): string {
  const year = (iso: string | null) => (iso ? new Date(iso).getFullYear() : null);
  const b = year(p.birthDate);
  const d = year(p.deathDate);
  return `${b ?? '????'} – ${d ?? '????'}`;
}

export function fmtDateId(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
}
