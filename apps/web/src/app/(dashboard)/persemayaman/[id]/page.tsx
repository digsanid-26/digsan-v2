'use client';

/**
 * PS-18a/b/c/d/e — detail area persemayaman: alur kurasi, galeri dokumentasi,
 * penetapan blueprint, dan editor titik kontrol geo-referensi.
 */

import { useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useApi } from '@/lib/hooks';
import { authedJson } from '@/lib/session';
import { useAuth } from '@/components/providers/auth-provider';
import { getTokens } from '@/lib/auth';
import { CheckCircle2, XCircle, Send, Camera, ImageIcon, Crosshair, Grid3x3 } from 'lucide-react';

const ControlPointEditor = dynamic(() => import('@/app/components/cemetery/ControlPointEditor'), { ssr: false });
const PlotEditor = dynamic(() => import('@/app/components/cemetery/PlotEditor'), { ssr: false });

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

const STATUS_LABEL: Record<string, string> = {
  PROPOSED: 'Diusulkan — menunggu peninjauan',
  IN_REVIEW: 'Sedang ditinjau',
  VERIFIED: 'Terverifikasi',
  REJECTED: 'Ditolak',
};

export default function AreaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: area, refetch } = useApi<any>(`/genealogy/cemetery-areas/${id}`);
  const { data: plots, refetch: refetchPlots } = useApi<any[]>(`/genealogy/cemetery-areas/${id}/plots`);
  const { user: me } = useAuth();
  const [clarText, setClarText] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!area) return <p className="text-center text-sm text-[var(--muted-foreground)] py-16">Memuat…</p>;

  const isReviewer = me?.roles?.some((r: string) => ['admin', 'super_admin'].includes(r));
  const isProposer = area.proposedBy?.id === me?.id;
  const involved = isReviewer || isProposer;
  const decided = area.status === 'VERIFIED' || area.status === 'REJECTED';

  const act = async (key: string, fn: () => Promise<any>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await refetch();
    } catch (e: any) {
      setError(e.message || 'Terjadi kesalahan');
    } finally {
      setBusy(null);
    }
  };

  const uploadPhoto = async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    const tokens = getTokens();
    const res = await fetch(`${API_URL}/genealogy/cemetery-areas/${id}/photos`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokens?.accessToken}` },
      body: form,
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error((j as any).message || `HTTP ${res.status}`);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* kepala */}
      <div>
        <h1 className="text-xl font-bold">{area.name}</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-1">
          {[area.village, area.district].filter(Boolean).join(', ')} · {STATUS_LABEL[area.status]}
          {area.latitude ? ` · pin ${Number(area.latitude).toFixed(5)}, ${Number(area.longitude).toFixed(5)}` : ''}
        </p>
        {area.reviewNote && (
          <p className="mt-2 text-sm text-red-300/90 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2.5">
            Catatan peninjau: {area.reviewNote}
          </p>
        )}
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {/* keputusan peninjau */}
      {isReviewer && !decided && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
          <p className="text-sm font-medium">Keputusan peninjauan</p>
          <input
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            placeholder="Catatan — wajib bila menolak"
            className="w-full px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
          />
          <div className="flex gap-x-2">
            <button
              onClick={() => act('approve', () => authedJson(`/genealogy/cemetery-areas/${id}/review`, { method: 'PATCH', body: JSON.stringify({ approve: true, note: reviewNote || undefined }) }))}
              disabled={busy !== null}
              className="flex items-center gap-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl"
            >
              <CheckCircle2 size={15} /> Setujui
            </button>
            <button
              onClick={() => act('reject', () => authedJson(`/genealogy/cemetery-areas/${id}/review`, { method: 'PATCH', body: JSON.stringify({ approve: false, note: reviewNote }) }))}
              disabled={busy !== null || !reviewNote.trim()}
              className="flex items-center gap-x-1.5 px-4 py-2 bg-red-600/80 hover:bg-red-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl"
            >
              <XCircle size={15} /> Tolak
            </button>
          </div>
        </div>
      )}

      {/* klarifikasi */}
      {involved && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
          <p className="text-sm font-medium">Klarifikasi peninjauan</p>
          {(area.clarifications ?? []).length === 0 && (
            <p className="text-xs text-[var(--muted-foreground)]">Belum ada percakapan.</p>
          )}
          <div className="space-y-2">
            {(area.clarifications ?? []).map((c: any) => (
              <div key={c.id} className="text-sm">
                <span className="font-medium text-emerald-300">{c.author?.name ?? '—'}</span>
                <span className="text-xs text-[var(--muted-foreground)]"> · {new Date(c.createdAt).toLocaleDateString('id-ID')}</span>
                <p className="text-[var(--foreground)]/90 mt-0.5">{c.body}</p>
              </div>
            ))}
          </div>
          {!decided && (
            <div className="flex gap-x-2">
              <input
                value={clarText}
                onChange={(e) => setClarText(e.target.value)}
                placeholder={isReviewer ? 'Tanya pengusul…' : 'Jawab peninjau…'}
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
              />
              <button
                onClick={() => act('clarify', async () => {
                  await authedJson(`/genealogy/cemetery-areas/${id}/clarifications`, { method: 'POST', body: JSON.stringify({ body: clarText }) });
                  setClarText('');
                })}
                disabled={busy !== null || !clarText.trim()}
                className="flex items-center gap-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl"
              >
                <Send size={14} /> Kirim
              </button>
            </div>
          )}
        </div>
      )}

      {/* galeri dokumentasi */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium flex items-center gap-x-2"><Camera size={15} /> Dokumentasi lapangan</p>
          {involved && (
            <>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) act('upload', () => uploadPhoto(f));
                e.target.value = '';
              }} />
              <button
                onClick={() => fileRef.current?.click()}
                disabled={busy !== null}
                className="px-3 py-1.5 bg-[var(--background)] border border-[var(--border)] hover:border-emerald-500/40 text-xs font-medium rounded-xl disabled:opacity-40"
              >
                {busy === 'upload' ? 'Mengunggah…' : 'Unggah foto'}
              </button>
            </>
          )}
        </div>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
          Foto tanah dan foto drone dari atas. EXIF/GPS dibuang server saat mengunggah. Foto aerial yang
          memperlihatkan tata letak kijing dengan jelas dapat ditetapkan sebagai blueprint.
        </p>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {(area.photos ?? []).map((p: any) => (
            <div key={p.id} className="relative group rounded-xl overflow-hidden border border-white/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${API_URL.replace(/\/api$/, '')}${p.filePath}`} alt={p.caption ?? 'dokumentasi'} className="w-full aspect-[4/3] object-cover" />
              {area.blueprintPhotoId === p.id && (
                <span className="absolute top-1.5 left-1.5 px-2 py-0.5 bg-emerald-600 text-white text-[10px] font-bold rounded-full">BLUEPRINT</span>
              )}
              {involved && area.blueprintPhotoId !== p.id && (
                <button
                  onClick={() => act('bp', () => authedJson(`/genealogy/cemetery-areas/${id}/blueprint`, { method: 'PATCH', body: JSON.stringify({ photoId: p.id }) }))}
                  className="absolute bottom-1.5 right-1.5 px-2 py-1 bg-black/70 hover:bg-emerald-600 text-white text-[10px] font-medium rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  Jadikan blueprint
                </button>
              )}
            </div>
          ))}
          {(area.photos ?? []).length === 0 && (
            <p className="col-span-full text-xs text-[var(--muted-foreground)] py-4 text-center flex items-center justify-center gap-x-2">
              <ImageIcon size={14} /> Belum ada dokumentasi.
            </p>
          )}
        </div>
      </div>

      {/* blueprint + geo-referensi */}
      {area.blueprintPhotoId && involved && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
          <p className="text-sm font-medium flex items-center gap-x-2"><Crosshair size={15} /> Geo-referensi blueprint</p>
          <ControlPointEditor
            areaId={id}
            blueprint={area.blueprint ?? { width: area.blueprintWidth, height: area.blueprintHeight, photoUrl: area.photos?.find((p: any) => p.id === area.blueprintPhotoId)?.filePath, corners: null }}
            georef={area.georef ?? null}
            apiBase={API_URL}
            onSave={async (points) => {
              const r = await authedJson<any>(`/genealogy/cemetery-areas/${id}/control-points`, { method: 'PUT', body: JSON.stringify({ points }) });
              await refetch();
              const fresh = await authedJson<any>(`/genealogy/cemetery-areas/${id}`);
              return { georef: r, blueprint: fresh.blueprint };
            }}
          />
        </div>
      )}

      {/* PS-18f/g/h — pemetaan kijing di atas blueprint */}
      {area.blueprintPhotoId && area.blueprintWidth && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
          <p className="text-sm font-medium flex items-center gap-x-2"><Grid3x3 size={15} /> Pemetaan kijing</p>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
            {involved
              ? 'Gambar poligon mengikuti bentuk kijing yang terlihat di foto. Identitas kijing yang belum dikenal dapat diusulkan siapa pun, tetapi hanya berlaku setelah dikonfirmasi pihak kedua yang independen.'
              : 'Kijing yang sudah dipetakan kurator. Tahu siapa yang dimakamkan di kijing bertanda oranye? Anda dapat mengusulkan identitasnya — berlaku setelah konfirmasi pihak kedua.'}
          </p>
          <PlotEditor
            areaId={id}
            blueprint={{
              width: area.blueprintWidth,
              height: area.blueprintHeight,
              photoUrl: area.photos?.find((p: any) => p.id === area.blueprintPhotoId)?.filePath,
            }}
            plots={plots ?? []}
            canCurate={involved}
            meId={me?.id}
            isReviewer={!!isReviewer}
            apiBase={API_URL}
            onChanged={() => refetchPlots()}
          />
        </div>
      )}
    </div>
  );
}
