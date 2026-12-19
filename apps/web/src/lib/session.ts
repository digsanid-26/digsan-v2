/**
 * Manajemen sesi terpusat (perbaikan keluhan admin: sesi habis di tengah
 * pekerjaan dan simpan gagal). Sebelumnya access token (default 7 hari)
 * kedaluwarsa dan TIDAK ADA kode web yang memakai refresh token — semua
 * request mulai 401 padahal pengguna tampak masih masuk.
 *
 * Di sini:
 * - refreshAccessToken(): single-flight — berapa pun request yang 401
 *   bersamaan, hanya satu panggilan refresh yang keluar.
 * - authedFetch(): fetch yang (1) memperbarui token proaktif bila hampir
 *   kedaluwarsa, (2) mencoba ulang SEKALI setelah refresh bila dapat 401.
 * - Status sesi (valid/expired/unknown) dipublikasikan ke indikator header.
 */
import { getTokens, saveTokens, clearAuth } from './auth';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

// ─── Decode JWT (tanpa verifikasi — hanya untuk membaca exp) ───

export function jwtExpiry(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** true bila token akan kedaluwarsa dalam `withinMs` (atau tak terbaca). */
export function tokenExpiringSoon(token: string, withinMs = 90_000): boolean {
  const exp = jwtExpiry(token);
  if (exp === null) return false; // tak terbaca → biarkan server yang menilai
  return exp - Date.now() < withinMs;
}

// ─── Refresh single-flight ───

export interface RefreshResult {
  /** token baru bila berhasil */
  token: string | null;
  /** true = server MENOLAK refresh token (sesi tamat); false = gagal jaringan/dsb. */
  rejected: boolean;
}

let refreshInFlight: Promise<RefreshResult> | null = null;

export function refreshAccessToken(): Promise<RefreshResult> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async (): Promise<RefreshResult> => {
    const tokens = getTokens();
    if (!tokens?.refreshToken) return { token: null, rejected: true };
    try {
      const res = await fetch(`${API_URL}/auth/refresh-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });
      if (!res.ok) return { token: null, rejected: true };
      const body = await res.json().catch(() => ({}));
      const data = (body as { data?: { accessToken?: string; refreshToken?: string } }).data ?? body;
      if (!data.accessToken) return { token: null, rejected: true };
      saveTokens({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken ?? tokens.refreshToken,
      });
      return { token: data.accessToken as string, rejected: false };
    } catch {
      // Gangguan jaringan/server — BUKAN sesi tamat; jangan logoutkan pengguna.
      return { token: null, rejected: false };
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

// ─── Status sesi untuk indikator ───

export type SessionStatus = 'unknown' | 'valid' | 'expired';

type Listener = (status: SessionStatus) => void;
const listeners = new Set<Listener>();
let currentStatus: SessionStatus = 'unknown';

export function getSessionStatus(): SessionStatus {
  return currentStatus;
}

export function setSessionStatus(status: SessionStatus) {
  if (status === currentStatus) return;
  currentStatus = status;
  listeners.forEach((l) => l(status));
}

export function onSessionStatus(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ─── authedFetch: inti perbaikan ───

export class SessionExpiredError extends Error {
  constructor() {
    super('Sesi berakhir. Silakan masuk kembali.');
    this.name = 'SessionExpiredError';
  }
}

async function rawFetch(endpoint: string, accessToken: string, options: RequestInit): Promise<Response> {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  return fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      // FormData menentukan boundary-nya sendiri — jangan paksa JSON.
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      Authorization: `Bearer ${accessToken}`,
      ...options.headers,
    },
  });
}

/**
 * Fetch ber-autentikasi dengan pembaruan token otomatis.
 * Melempar SessionExpiredError bila refresh token pun ditolak —
 * pemanggil bisa membedakannya dari error biasa.
 */
export async function authedFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  let tokens = getTokens();
  if (!tokens?.accessToken) {
    setSessionStatus('expired');
    throw new SessionExpiredError();
  }

  // Proaktif: perbarui bila hampir kedaluwarsa supaya request pertama tidak 401.
  if (tokenExpiringSoon(tokens.accessToken)) {
    await refreshAccessToken();
    tokens = getTokens() ?? tokens;
  }

  let res = await rawFetch(endpoint, tokens.accessToken, options);

  if (res.status === 401) {
    const fresh = await refreshAccessToken();
    if (!fresh.token) {
      if (fresh.rejected) {
        setSessionStatus('expired');
        clearAuth();
        throw new SessionExpiredError();
      }
      // Gagal jaringan saat refresh — kembalikan respons 401 apa adanya
      // supaya pemanggil menanganinya sebagai error biasa, bukan logout.
      return res;
    }
    res = await rawFetch(endpoint, fresh.token, options);
  }

  if (res.ok) setSessionStatus('valid');
  else if (res.status === 401) {
    // Token baru pun ditolak (akun dinonaktifkan/dihapus) — sesi tamat.
    setSessionStatus('expired');
    clearAuth();
    throw new SessionExpiredError();
  }
  return res;
}

/** authedFetch + parsing JSON amplop `{data}` standar API. */
export async function authedJson<T = unknown>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const res = await authedFetch(endpoint, options);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((json as { message?: string }).message || `HTTP ${res.status}`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return ((json as { data?: unknown }).data ?? json) as T;
}
