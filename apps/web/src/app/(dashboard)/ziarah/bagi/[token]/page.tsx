'use client';

/**
 * PS-18k — tampilan baca-saja rute ziarah yang dibagikan kerabat.
 * Penerima dapat menyalin rute menjadi miliknya (perhentian di luar
 * lingkup kekerabatannya gugur dengan jujur).
 */

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useApi } from '@/lib/hooks';
import { authedJson } from '@/lib/session';
import { Flower2, Copy, MapPin } from 'lucide-react';

export default function SharedZiarahPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { data, error } = useApi<any>(`/genealogy/pilgrimage-plans/shared/${token}`);
  const [busy, setBusy] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const copy = async () => {
    setBusy(true);
    setCopyError(null);
    try {
      await authedJson(`/genealogy/pilgrimage-plans/shared/${token}/copy`, { method: 'POST' });
      router.push('/ziarah');
    } catch (e: any) {
      setCopyError(e.message || 'Tidak dapat menyalin rute');
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-3">
        <Flower2 size={32} className="mx-auto text-[var(--muted-foreground)]" />
        <p className="text-sm text-[var(--muted-foreground)]">Tautan rute ini tidak berlaku atau sudah dicabut pemiliknya.</p>
      </div>
    );
  }
  if (!data) return <p className="text-center text-sm text-[var(--muted-foreground)] py-16">Memuat rute…</p>;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-bold flex items-center gap-x-2"><Flower2 size={20} className="text-emerald-400" /> {data.name}</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-1">
          Rute ziarah dibagikan oleh <b>{data.ownerName}</b> — {data.stops.length} perhentian berurutan.
        </p>
      </div>

      <ol className="space-y-2">
        {data.stops.map((s: any) => (
          <li key={s.order} className="flex items-start gap-x-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-5 py-4">
            <span className="flex-shrink-0 w-7 h-7 rounded-full bg-emerald-600 text-white text-sm font-bold flex items-center justify-center">{s.order}</span>
            <div className="flex-1">
              <p className="text-sm font-medium">{s.grave.displayName}</p>
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5 flex items-center gap-x-1">
                <MapPin size={11} />
                {s.grave.areaName ? `${s.grave.areaName} · ` : ''}
                {s.grave.plot?.label ? `${s.grave.plot.label} · ` : ''}
                {s.grave.locationHidden ? 'lokasi dijaga keluarga' : s.grave.cemeteryName ?? ''}
              </p>
              {s.note && <p className="text-xs text-[var(--foreground)]/80 mt-1 italic">«{s.note}»</p>}
            </div>
          </li>
        ))}
      </ol>

      {copyError && <p className="text-sm text-red-400">{copyError}</p>}

      <button
        onClick={copy}
        disabled={busy}
        className="w-full flex items-center justify-center gap-x-2 px-4 py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold rounded-2xl"
      >
        <Copy size={16} /> {busy ? 'Menyalin…' : 'Salin rute ini ke akun saya'}
      </button>
      <p className="text-[11px] text-center text-[var(--muted-foreground)] leading-relaxed">
        Perhentian yang berada di luar lingkup keluarga Anda tidak akan ikut tersalin —
        privasi setiap keluarga tetap terjaga.
      </p>
    </div>
  );
}
