'use client';

/**
 * PS-18f/g/h — editor pemetaan kijing di atas blueprint persemayaman.
 *
 * Menggambar poligon dalam ruang piksel blueprint (bukan di peta) — jauh lebih
 * presisi karena yang dipetakan adalah apa yang terlihat di foto drone.
 * Server yang mengubahnya ke koordinat bumi dengan georef terkini.
 */

import { useRef, useState } from 'react';
import { authedJson } from '@/lib/session';
import { Pencil, Trash2, Undo2, Check, X } from 'lucide-react';

type Pixel = [number, number];

interface Plot {
  id: string;
  polygon: Pixel[];
  label: string | null;
  status: 'UNIDENTIFIED' | 'IDENTIFIED';
  burials: { id: string; personId: string }[];
  identifications: { id: string; burialId: string; proposedById: string; note: string | null }[];
}

export default function PlotEditor({
  areaId,
  blueprint,
  plots,
  canCurate,
  meId,
  isReviewer,
  apiBase,
  onChanged,
}: {
  areaId: string;
  blueprint: { width: number; height: number; photoUrl: string };
  plots: Plot[];
  canCurate: boolean;
  meId: string | undefined;
  isReviewer: boolean;
  apiBase: string;
  onChanged: () => Promise<void> | void;
}) {
  const [draft, setDraft] = useState<Pixel[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [label, setLabel] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [burialInput, setBurialInput] = useState('');
  const imgRef = useRef<HTMLImageElement>(null);

  const plot = plots.find((p) => p.id === selected) ?? null;

  const toPixel = (e: React.MouseEvent): Pixel | null => {
    const img = imgRef.current;
    if (!img) return null;
    const r = img.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * blueprint.width;
    const y = ((e.clientY - r.top) / r.height) * blueprint.height;
    return [Math.round(x), Math.round(y)];
  };

  const onClickImage = (e: React.MouseEvent) => {
    if (!drawing) return;
    const pt = toPixel(e);
    if (pt) setDraft((d) => [...d, pt]);
  };

  const act = async (fn: () => Promise<any>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (err: any) {
      setError(err.message || 'Terjadi kesalahan');
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = () =>
    act(async () => {
      await authedJson(`/genealogy/cemetery-areas/${areaId}/plots`, {
        method: 'POST',
        body: JSON.stringify({ polygon: draft, label: label.trim() || undefined }),
      });
      setDraft([]);
      setDrawing(false);
      setLabel('');
    });

  const pts = (poly: Pixel[]) => poly.map(([x, y]) => `${x},${y}`).join(' ');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        {canCurate && !drawing && (
          <button
            onClick={() => { setDrawing(true); setSelected(null); }}
            className="flex items-center gap-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl"
          >
            <Pencil size={13} /> Gambar kijing
          </button>
        )}
        {drawing && (
          <>
            <span className="text-xs text-[var(--muted-foreground)]">Klik sudut-sudut kijing pada foto ({draft.length} titik)</span>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Label opsional (mis. Blok A-12)"
              className="px-2 py-1 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs w-44"
            />
            <button onClick={() => setDraft((d) => d.slice(0, -1))} disabled={!draft.length} className="p-1.5 rounded-lg border border-[var(--border)] disabled:opacity-40" title="Urungkan titik">
              <Undo2 size={13} />
            </button>
            <button
              onClick={saveDraft}
              disabled={draft.length < 3 || busy}
              className="flex items-center gap-x-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold rounded-xl"
            >
              <Check size={13} /> Simpan
            </button>
            <button onClick={() => { setDrawing(false); setDraft([]); }} className="p-1.5 rounded-lg border border-[var(--border)]" title="Batal">
              <X size={13} />
            </button>
          </>
        )}
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {/* kanvas blueprint */}
      <div className="relative rounded-xl overflow-hidden border border-white/10 select-none" style={{ cursor: drawing ? 'crosshair' : 'default' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src={`${apiBase.replace(/\/api$/, '')}${blueprint.photoUrl}`}
          alt="blueprint"
          className="w-full block"
          draggable={false}
          onClick={onClickImage}
        />
        <svg
          viewBox={`0 0 ${blueprint.width} ${blueprint.height}`}
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="none"
        >
          {plots.map((p) => {
            const isSel = p.id === selected;
            const color = p.status === 'IDENTIFIED' ? '#10b981' : '#f59e0b';
            return (
              <polygon
                key={p.id}
                points={pts(p.polygon)}
                fill={color}
                fillOpacity={isSel ? 0.45 : 0.25}
                stroke={color}
                strokeWidth={isSel ? 6 : 3}
                style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                onClick={(e) => { e.stopPropagation(); if (!drawing) setSelected(isSel ? null : p.id); }}
              />
            );
          })}
          {draft.length > 0 && (
            <>
              <polyline points={pts(draft)} fill="none" stroke="#38bdf8" strokeWidth={4} strokeDasharray="12 8" />
              {draft.map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r={10} fill="#38bdf8" />
              ))}
            </>
          )}
        </svg>
      </div>
      <p className="text-[11px] text-[var(--muted-foreground)]">
        <span className="inline-block w-2.5 h-2.5 rounded-sm bg-amber-500/60 align-middle mr-1" /> belum teridentifikasi
        <span className="inline-block w-2.5 h-2.5 rounded-sm bg-emerald-500/60 align-middle mx-1 ml-3" /> teridentifikasi
        {' '}· klik poligon untuk detail
      </p>

      {/* panel plot terpilih */}
      {plot && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <p className="font-medium">
              {plot.label || 'Kijing tanpa label'}{' '}
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${plot.status === 'IDENTIFIED' ? 'bg-emerald-600/20 text-emerald-300' : 'bg-amber-600/20 text-amber-300'}`}>
                {plot.status === 'IDENTIFIED' ? 'TERIDENTIFIKASI' : 'BELUM DIKENAL'}
              </span>
            </p>
            {canCurate && (
              <button
                onClick={() => act(async () => {
                  await authedJson(`/genealogy/cemetery-plots/${plot.id}`, { method: 'DELETE' });
                  setSelected(null);
                })}
                disabled={busy}
                className="flex items-center gap-x-1 px-2.5 py-1 text-[11px] text-red-300 border border-red-500/30 hover:bg-red-500/10 rounded-lg disabled:opacity-40"
              >
                <Trash2 size={12} /> Hapus plot
              </button>
            )}
          </div>

          <p className="text-xs text-[var(--muted-foreground)]">
            {plot.burials.length} makam tertaut{plot.burials.length > 1 ? ' (kijing susun/keluarga)' : ''}.
          </p>

          {canCurate && plot.burials.length > 0 && (
            <div className="space-y-1">
              {plot.burials.map((b) => (
                <div key={b.id} className="flex items-center justify-between text-xs bg-[var(--card)] rounded-lg px-3 py-1.5">
                  <span className="font-mono text-[11px]">makam …{b.id.slice(-6)}</span>
                  <button
                    onClick={() => act(() => authedJson(`/genealogy/cemetery-plots/${plot.id}/burials/${b.id}`, { method: 'DELETE' }))}
                    disabled={busy}
                    className="text-red-300 hover:text-red-200 disabled:opacity-40"
                  >
                    lepas
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* usulan identitas menunggu konfirmasi */}
          {plot.identifications.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-amber-300">Usulan identitas menunggu konfirmasi pihak kedua:</p>
              {plot.identifications.map((u) => (
                <div key={u.id} className="text-xs bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2 space-y-1.5">
                  <p>makam …{u.burialId.slice(-6)}{u.note ? ` — «${u.note}»` : ''}</p>
                  <div className="flex gap-x-2">
                    {u.proposedById !== meId && (
                      <button
                        onClick={() => act(() => authedJson(`/genealogy/plot-identifications/${u.id}`, { method: 'PATCH', body: JSON.stringify({ confirm: true }) }))}
                        disabled={busy}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-semibold rounded-lg"
                      >
                        Konfirmasi (saya pihak kedua)
                      </button>
                    )}
                    {isReviewer && (
                      <button
                        onClick={() => act(() => authedJson(`/genealogy/plot-identifications/${u.id}`, { method: 'PATCH', body: JSON.stringify({ confirm: false }) }))}
                        disabled={busy}
                        className="px-2.5 py-1 border border-red-500/30 text-red-300 hover:bg-red-500/10 text-[11px] rounded-lg disabled:opacity-40"
                      >
                        Tolak
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* usulkan identitas */}
          <div className="space-y-1.5">
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
              Tahu siapa yang dimakamkan di sini? Usulkan identitasnya — akan berlaku setelah
              dikonfirmasi pihak kedua yang independen. Masukkan ID makam (dari halaman makam kerabat).
            </p>
            <div className="flex gap-x-2">
              <input
                value={burialInput}
                onChange={(e) => setBurialInput(e.target.value)}
                placeholder="ID makam"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs font-mono"
              />
              <button
                onClick={() => act(async () => {
                  await authedJson(`/genealogy/cemetery-plots/${plot.id}/identifications`, { method: 'POST', body: JSON.stringify({ burialId: burialInput.trim() }) });
                  setBurialInput('');
                })}
                disabled={busy || !burialInput.trim()}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg"
              >
                Usulkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
