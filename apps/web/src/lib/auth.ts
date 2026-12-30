const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar: string | null;
  roles?: string[];
  status?: string;
}

interface LoginResponse extends AuthTokens {
  user: AuthUser;
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${endpoint}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((body as { message?: string }).message || `HTTP ${res.status}`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  // ResponseInterceptor wraps responses as { statusCode, data, timestamp }.
  return ((body as { data?: unknown }).data ?? body) as T;
}

export const auth = {
  register: (data: { email: string; name: string; password: string; phone?: string; isWhatsapp?: boolean; ref?: string }) =>
    request<{ message: string; user: AuthUser }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  login: (data: { email: string; password: string }) =>
    request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  sendWhatsappOtp: (phone: string) =>
    request<{ message: string }>('/auth/whatsapp/send-otp', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),

  verifyWhatsappLogin: (phone: string, otp: string) =>
    request<LoginResponse>('/auth/whatsapp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, otp }),
    }),

  verifyEmail: (token: string) =>
    request<{ message: string }>(`/auth/verify-email?token=${token}`),

  resendVerification: (email: string) =>
    request<{ message: string }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  forgotPassword: (email: string) =>
    request<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (token: string, password: string) =>
    request<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),

  refreshToken: (refreshToken: string) =>
    request<AuthTokens>('/auth/refresh-token', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }),

  logout: (accessToken: string, refreshToken: string) =>
    request<{ message: string }>('/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ refreshToken }),
    }),

  getProfile: (accessToken: string) =>
    request<AuthUser & { roles: string[] }>('/users/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),

  /**
   * super_user signs in as an EARLY_ACCESS member of a family they manage,
   * so they can complete that person's general profile on their behalf.
   */
  loginAsEarlyAccess: (accessToken: string, nodeId: string, slug?: string) =>
    request<LoginResponse & { nodeId: string; familySlug: string | null }>('/auth/early-access/login-as', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ nodeId, slug }),
    }),

  /** Graph-native variant (F3-08): sign in as the EARLY_ACCESS account of a graph person. */
  loginAsEarlyAccessPerson: (accessToken: string, personId: string) =>
    request<LoginResponse & { personId: string }>('/auth/early-access/login-as-person', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ personId }),
    }),
};

// ─── Token Storage ───────────────────────────────────────────

const TOKEN_KEY = 'digsan_tokens';
const USER_KEY = 'digsan_user';

/**
 * SES-01 — sinkronkan cookie penanda sesi lintas subdomain.
 * Fire-and-forget: kegagalan jaringan tidak pernah mengganggu login/logout.
 * Cookie bukan kredensial (hanya timestamp bertanda tangan HMAC) sehingga
 * tidak ada risiko bila panggilan ini gagal — hint hanya tidak terpasang.
 */
function syncSessionHint(action: 'set' | 'clear') {
  if (typeof window === 'undefined') return;
  try {
    fetch('/api/session-hint', { method: action === 'set' ? 'POST' : 'DELETE' }).catch(() => {});
  } catch {
    /* abaikan — hint bersifat petunjuk, bukan kredensial */
  }
}

export function saveTokens(tokens: AuthTokens) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
  syncSessionHint('set');
}

export function getTokens(): AuthTokens | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(TOKEN_KEY);
  return raw ? JSON.parse(raw) : null;
}

export function saveUser(user: AuthUser) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function getUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

export function clearAuth() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  syncSessionHint('clear');
}
