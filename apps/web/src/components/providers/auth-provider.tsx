'use client';

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { auth, getTokens, saveTokens, saveUser, getUser, clearAuth } from '@/lib/auth';

import { refreshAccessToken } from '@/lib/session';

/**
 * Segarkan token memakai util bersama (single-flight). Kunci perbaikan:
 * gangguan jaringan TIDAK lagi mengeluarkan pengguna — hanya penolakan
 * tegas dari server yang menganggap sesi tamat.
 */
async function tryRefreshToken(): Promise<'ok' | 'rejected' | 'error'> {
  const result = await refreshAccessToken();
  if (result.token) return 'ok';
  return result.rejected ? 'rejected' : 'error';
}

interface User {
  id: string;
  email: string;
  name: string;
  avatar: string | null;
  roles?: string[];
  status?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
  refreshUser: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const tokens = getTokens();
    if (!tokens) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const profile = await auth.getProfile(tokens.accessToken);
      setUser(profile);
      saveUser(profile);
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403) {
        // Try refreshing the token before kicking the user out
        const refreshed = await tryRefreshToken();
        if (refreshed === 'ok') {
          try {
            const newTokens = getTokens();
            const profile = await auth.getProfile(newTokens!.accessToken);
            setUser(profile);
            saveUser(profile);
            return;
          } catch {
            // fall through
          }
        }
        if (refreshed !== 'error') {
          // Hanya penolakan tegas yang mengeluarkan pengguna; gangguan
          // jaringan mempertahankan user tercache (perilaku blok catch di bawah).
          clearAuth();
          setUser(null);
        }
      }
      // Network/server errors: keep cached user, don't kick out
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = getUser();
    if (cached) setUser(cached);
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const res = await auth.login({ email, password });
    saveTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    saveUser(res.user);
    setUser(res.user);
  };

  const logout = async () => {
    const tokens = getTokens();
    if (tokens) {
      try {
        await auth.logout(tokens.accessToken, tokens.refreshToken);
      } catch {}
    }
    clearAuth();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
