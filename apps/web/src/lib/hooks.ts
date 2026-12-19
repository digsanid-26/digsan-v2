'use client';

import { useState, useEffect, useCallback } from 'react';
import { authedJson } from './session';

interface UseApiOptions {
  immediate?: boolean;
}

export function useApi<T = any>(endpoint: string, options?: UseApiOptions) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await authedJson<T>(endpoint));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    if (options?.immediate !== false) {
      fetchData();
    }
  }, [fetchData, options?.immediate]);

  return { data, loading, error, refetch: fetchData };
}

export function useAuthApi() {
  // Tokens are read inside the callback (not captured as a dependency):
  // getTokens() returns a fresh object on every render, which would otherwise
  // recreate `request` every render and re-fire any effect depending on it —
  // an infinite fetch loop that hits the API rate limit (429).
  const request = useCallback(
    async <T = any>(endpoint: string, options: RequestInit = {}): Promise<T> => {
      return authedJson<T>(endpoint, options);
    },
    [],
  );

  return { request };
}
