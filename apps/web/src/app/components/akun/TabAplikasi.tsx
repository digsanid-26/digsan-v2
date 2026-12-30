'use client';

/**
 * AKUN-05 — Tab Aplikasi: aktif/nonaktif aplikasi per pengguna.
 * Data tidak pernah dihapus saat aplikasi dimatikan — hanya disembunyikan
 * dari navigasi. Pohon silsilah tidak bisa dimatikan, termasuk lewat API langsung.
 */

import { useCallback, useEffect, useState } from 'react';
import { authedJson } from '@/lib/session';
import { refreshAppPreferences } from '@/lib/appPreferences';
import { ShieldCheck } from 'lucide-react';

export default function TabAplikasi() {
  const [apps, setApps] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const reload = useCallback(() => {
    authedJson<any[]>('/users/me/app-preferences').then((a) => setApps(Array.isArray(a) ? a : [])).catch((e) => setErr(e.message));
  }, []);
  useEffect(reload, [reload]);

  const toggle = async (key: string, enabled: boolean) => {
    setBusyKey(key);
    setErr(null);
    try {
      const r = await authedJson<any[]>('/users/me/app-preferences', { method: 'PUT', body: JSON.stringify({ appKey: key, enabled }) });
      setApps(Array.isArray(r) ? r : []);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
        Aplikasi yang dimatikan hanya disembunyikan dari navigasi — <b>data Anda tidak pernah dihapus</b>;
        menyalakannya kembali mengembalikan semuanya utuh. Pohon silsilah selalu aktif karena ia
        identitas keluarga Anda, bukan fitur opsional.
      </p>
      {err && <p className="text-sm text-red-400">{err}</p>}
      {!apps ? (
        <p className="text-xs text-[var(--muted-foreground)]">Memuat…</p>
      ) : (
        <div className="space-y-2">
          {apps.map((a) => (
            <div key={a.key} className="flex items-center gap-x-3 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3">
              <div className="flex-1">
                <p className="text-sm font-medium">{a.label}</p>
                {a.locked && <p className="text-[11px] text-[var(--muted-foreground)]">selalu aktif — identitas keluarga</p>}
              </div>
              {a.locked ? (
                <span className="text-xs text-emerald-400 flex items-center gap-x-1"><ShieldCheck size={13} /> terkunci aktif</span>
              ) : (
                <button
                  onClick={() => toggle(a.key, !a.enabled)}
                  disabled={busyKey === a.key}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-40 ${
                    a.enabled ? 'bg-emerald-600/15 text-emerald-300 border border-emerald-500/40' : 'bg-white/5 text-[var(--muted-foreground)] border border-[var(--border)]'
                  }`}
                >
                  {busyKey === a.key ? '…' : a.enabled ? 'aktif' : 'nonaktif'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
