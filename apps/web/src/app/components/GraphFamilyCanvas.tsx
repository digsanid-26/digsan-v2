'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { UnitView, UnitViewPerson } from '@/lib/tree';
import { layoutGraph } from '@/lib/graphLayout';
import { BRANCH_LABEL, branchKey, closeBranch, disclose, openBranch, relativesOf, type Branch, type BranchKind } from '@/lib/graphExpand';

/**
 * F3-03 — a family page drawn from the canonical graph, explored branch by
 * branch like the legacy page: a compact core (couple, children, both sets of
 * parents) and bubbles on every person that open their parents, siblings,
 * children or other partners. Open branches stack; the latest is highlighted
 * and earlier ones are dimmed.
 */
interface Props {
  view: UnitView;
  onPersonClick?: (person: UnitViewPerson) => void;
  className?: string;
  /** Sembunyikan kontrol zum & legenda — untuk pratinjau kecil (dasbor). */
  hideChrome?: boolean;
}

const R = 34;
const PAD = 120;
const MIN_SCALE = 0.3;
const MAX_SCALE = 4;

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
const NON_BIO_DASH: Record<string, string> = { ADOPTIVE: '6 4', STEP: '2 4', FOSTER: '2 4', GUARDIAN: '2 4' };
/** Where each kind of bubble sits around a person, and its symbol. */
const BUBBLE: Record<BranchKind, { dx: number; dy: number; sym: string }> = {
  parents: { dx: 0, dy: -R - 15, sym: '↑' },
  siblings: { dx: -R - 18, dy: -6, sym: '↔' },
  children: { dx: 0, dy: R + 50, sym: '↓' },
  partners: { dx: R + 18, dy: -6, sym: '+' },
};

export default function GraphFamilyCanvas({ view, onPersonClick, className, hideChrome = false }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const movedRef = useRef(false);
  const [scale, setScale] = useState(1);
  const [center, setCenter] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [open, setOpen] = useState<Branch[]>([]);
  const [focusOn, setFocusOn] = useState<string | null>(null);

  const people = useMemo(() => new Map(view.persons.map((p) => [p.id, p])), [view.persons]);
  const members = useMemo(() => new Set(view.unit.members), [view.unit.members]);
  const rel = useMemo(() => relativesOf(view.parentages, view.unions), [view.parentages, view.unions]);

  // A new page starts from its compact core.
  useEffect(() => { setOpen([]); }, [view]);

  const shown = useMemo(() => disclose(view.unit.members, rel, open), [view.unit.members, rel, open]);
  // Branches anchored on someone who is no longer visible were closed with their parent branch.
  useEffect(() => {
    if (shown.branches.length !== open.length) setOpen(shown.branches);
  }, [shown.branches, open.length]);

  const layout = useMemo(() => {
    const vis = shown.visible;
    return layoutGraph(
      view.persons.filter((p) => vis.has(p.id)),
      view.parentages.filter((p) => vis.has(p.parentId) && vis.has(p.childId)),
      view.unions.filter((u) => vis.has(u.aId) && (!u.bId || vis.has(u.bId))),
      view.unit.members,
    );
  }, [view, shown.visible]);
  const pos = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);

  const latest = shown.branches.length - 1;
  const latestFrom = latest >= 0 ? shown.branches[latest].personId : null;
  // Latest branch fully lit; the core slightly and older branches strongly dimmed.
  const opacityOf = (id: string) => {
    if (latest < 0 || id === latestFrom) return 1;
    const by = shown.revealedBy.get(id) ?? -1;
    if (by === latest) return 1;
    return by === -1 ? 0.7 : 0.35;
  };

  const box = useMemo(() => {
    const { minX, maxX, minY, maxY } = layout.bounds;
    const x0 = minX - R - PAD, x1 = maxX + R + PAD, y0 = minY - R - PAD, y1 = maxY + R + 60 + PAD;
    return { w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }, [layout]);

  const home = useMemo(() => {
    const own = layout.nodes.filter((n) => members.has(n.id));
    if (!own.length) return { x: box.cx, y: box.cy };
    return { x: own.reduce((a, n) => a + n.x, 0) / own.length, y: own[0].y };
  }, [layout, members, box]);

  // Start centred on the couple; after opening a branch, follow the person it was opened from.
  const homeKey = view.unit.slug;
  useEffect(() => { setCenter(null); setScale(1); }, [homeKey]);
  useEffect(() => {
    if (!focusOn) return;
    const n = pos.get(focusOn);
    if (n) setCenter({ x: n.x, y: n.y });
    setFocusOn(null);
  }, [focusOn, pos]);

  const cx = center?.x ?? home.x;
  const cy = center?.y ?? home.y;
  const baseW = Math.min(Math.max(box.w, 700), 1000);
  const viewW = baseW / scale;
  const viewH = (baseW * 0.62) / scale;
  const viewBox = `${cx - viewW / 2} ${cy - viewH / 2} ${viewW} ${viewH}`;
  const clampScale = (v: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, v));

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setScale((s) => clampScale(s * (e.deltaY > 0 ? 0.9 : 1.1)));
  };
  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, cx, cy };
    movedRef.current = false;
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current || !containerRef.current) return;
    const pxPerUnit = containerRef.current.getBoundingClientRect().width / viewW;
    if (Math.abs(e.clientX - dragRef.current.x) > 3 || Math.abs(e.clientY - dragRef.current.y) > 3) movedRef.current = true;
    setCenter({ x: dragRef.current.cx - (e.clientX - dragRef.current.x) / pxPerUnit, y: dragRef.current.cy - (e.clientY - dragRef.current.y) / pxPerUnit });
  };
  const endDrag = () => { dragRef.current = null; setDragging(false); };

  const expand = (b: Branch) => {
    if (movedRef.current) return;
    setOpen((o) => openBranch(o, b));
    setFocusOn(b.personId);
  };
  const nameOf = (id: string) => people.get(id)?.displayName ?? '?';
  const move = (x: number, y: number) => ({ transform: `translate(${x}px, ${y}px)`, transition: 'transform 300ms ease, opacity 300ms ease' });

  return (
    <div className={className} style={{ position: 'relative', overflow: 'hidden' }}>
      <div
        ref={containerRef}
        className="absolute inset-0"
        style={{ touchAction: 'none', cursor: dragging ? 'grabbing' : 'grab' }}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
      >
        <svg viewBox={viewBox} className="w-full h-full" style={{ display: 'block' }}>
          {/* Parent → child lines (elbow from the couple midpoint) */}
          {layout.children.map((c) => {
            const midY = c.fromY + (c.toY - c.fromY) / 2;
            return (
              <path
                key={`c-${c.childId}-${c.fromX}`}
                d={`M ${c.fromX} ${c.fromY} V ${midY} H ${c.toX} V ${c.toY - R}`}
                fill="none"
                stroke="rgba(255,255,255,0.25)"
                strokeWidth={2}
                strokeDasharray={NON_BIO_DASH[c.kind]}
                opacity={opacityOf(c.childId)}
                style={{ transition: 'opacity 300ms ease' }}
              />
            );
          })}
          {/* Partners */}
          {layout.couples.map((c) => (
            <g key={`u-${c.a}-${c.b}`}>
              <line
                x1={c.x1 + R} y1={c.y} x2={c.x2 - R} y2={c.y}
                stroke={c.ended ? 'rgba(255,255,255,0.25)' : 'rgba(147,197,253,0.6)'}
                strokeWidth={3}
                strokeDasharray={c.ended ? '6 6' : undefined}
                strokeLinecap="round"
                opacity={Math.min(opacityOf(c.a), opacityOf(c.b))}
              />
              {c.ended && (
                <text
                  x={(c.x1 + R + c.x2 - R) / 2} y={c.y + 4}
                  textAnchor="middle" fontSize={13} fill="rgba(255,255,255,0.45)"
                  opacity={Math.min(opacityOf(c.a), opacityOf(c.b))}
                >{'//'}</text>
              )}
            </g>
          ))}
          {/* People */}
          {layout.nodes.map((n) => {
            const p = people.get(n.id);
            if (!p) return null;
            const own = members.has(p.id);
            const opens = !!onPersonClick && (!!p.unitSlug || !!p.username);
            const hovered = hoveredId === p.id;
            const deceased = p.vitalStatus === 'DECEASED';
            const label = p.relation?.label;
            return (
              <g
                key={p.id}
                style={{ ...move(n.x, n.y), opacity: opacityOf(p.id) }}
                onMouseEnter={() => setHoveredId(p.id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                <g style={{ cursor: opens ? 'pointer' : 'default' }} onClick={() => { if (!movedRef.current) onPersonClick?.(p); }}>
                  <title>{[p.displayName, label, p.unitSlug && !own ? 'Klik untuk membuka halaman keluarganya' : null].filter(Boolean).join(' · ')}</title>
                  {own && <circle r={R + 6} fill="none" stroke="rgba(59,130,246,0.35)" strokeWidth={3} />}
                  {p.unitSlug && !own && <circle r={R + 5} fill="none" stroke="rgba(52,211,153,0.55)" strokeWidth={1.5} strokeDasharray="4 4" />}
                  {hovered && opens && <circle r={R + 4} fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth={2} />}
                  <circle r={R} fill={own ? '#1e293b' : '#151528'} stroke={p.sex === 'FEMALE' ? 'rgba(244,114,182,0.5)' : p.sex === 'MALE' ? 'rgba(96,165,250,0.5)' : 'rgba(255,255,255,0.15)'} strokeWidth={2} opacity={p.isPlaceholder ? 0.6 : 1} />
                  {p.photo ? (
                    <>
                      <clipPath id={`gp-${p.id}`}><circle r={R - 3} /></clipPath>
                      <image href={p.photo} x={-R} y={-R} width={R * 2} height={R * 2} clipPath={`url(#gp-${p.id})`} preserveAspectRatio="xMidYMid slice" style={deceased ? { filter: 'grayscale(1)' } : undefined} />
                    </>
                  ) : (
                    <text textAnchor="middle" dominantBaseline="central" fill="rgba(255,255,255,0.6)" fontSize={15} fontWeight={600}>{initials(p.displayName)}</text>
                  )}
                  <text y={R + 18} textAnchor="middle" fill="rgba(255,255,255,0.88)" fontSize={12} fontWeight={600}>
                    {p.displayName.length > 20 ? `${p.displayName.slice(0, 19)}…` : p.displayName}{deceased ? ' ❀' : ''}
                  </text>
                  {deceased && p.hasBurial && (
                    <text x={R - 2} y={-R + 12} textAnchor="middle" fontSize={12}>
                      <title>Memiliki data makam — buka profilnya untuk ziarah digital</title>🪦
                    </text>
                  )}
                  {label && <text y={R + 33} textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize={10.5}>{label}</text>}
                </g>
                {/* Bubbles: hidden relatives of this person, one click opens the branch */}
                {shown.bubbles.filter((b) => b.personId === p.id).map((b) => {
                  const at = BUBBLE[b.kind];
                  const text = `${at.sym}${b.count}`;
                  const w = 12 + text.length * 7;
                  return (
                    <g
                      key={b.kind}
                      transform={`translate(${at.dx}, ${at.dy})`}
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => { e.stopPropagation(); expand({ personId: p.id, kind: b.kind }); }}
                    >
                      <title>{`Tampilkan ${BRANCH_LABEL[b.kind].toLowerCase()} ${p.displayName} (${b.count})`}</title>
                      <rect x={-w / 2} y={-10} width={w} height={20} rx={10} fill="rgba(59,130,246,0.85)" stroke="rgba(255,255,255,0.35)" strokeWidth={1} />
                      <text textAnchor="middle" dominantBaseline="central" fill="white" fontSize={11} fontWeight={700}>{text}</text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Open branches: click to bring to the front, × to close */}
      {shown.branches.length > 0 && (
        <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center gap-1.5 pointer-events-none">
          {shown.branches.map((b, i) => (
            <span
              key={branchKey(b)}
              className={`pointer-events-auto inline-flex items-center gap-1 rounded-full border pl-3 pr-1 py-1 text-xs backdrop-blur-sm ${i === latest ? 'bg-blue-500/30 border-blue-400/50 text-white' : 'bg-white/10 border-white/15 text-white/60'}`}
            >
              <button type="button" onClick={() => { setOpen((o) => openBranch(o, b)); setFocusOn(b.personId); }}>
                {BRANCH_LABEL[b.kind]} {nameOf(b.personId)}
              </button>
              <button type="button" aria-label="Tutup cabang" className="rounded-full p-0.5 hover:bg-white/20" onClick={() => setOpen((o) => closeBranch(o, b))}>
                <X size={12} />
              </button>
            </span>
          ))}
          <button type="button" className="pointer-events-auto rounded-full px-3 py-1 text-xs text-white/50 hover:text-white hover:bg-white/10" onClick={() => { setOpen([]); setCenter(null); }}>
            Tutup semua
          </button>
        </div>
      )}

      {!hideChrome && (
      <div className="absolute bottom-3 right-3 flex flex-col gap-1.5">
        <button type="button" onClick={() => setScale((s) => clampScale(s * 1.3))} aria-label="Perbesar" className="w-9 h-9 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10 backdrop-blur-sm transition-colors">
          <ZoomIn size={16} />
        </button>
        <button type="button" onClick={() => setScale((s) => clampScale(s / 1.3))} aria-label="Perkecil" className="w-9 h-9 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10 backdrop-blur-sm transition-colors">
          <ZoomOut size={16} />
        </button>
        <button type="button" onClick={() => { setCenter(null); setScale(1); }} aria-label="Kembali ke tengah" className="w-9 h-9 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10 backdrop-blur-sm transition-colors">
          <Maximize2 size={16} />
        </button>
      </div>
      )}
      {!hideChrome && (
      <div className="absolute bottom-3 left-3 flex flex-wrap gap-3 px-3 py-1.5 rounded-lg text-[11px] text-white/60 bg-black/30 border border-white/10 backdrop-blur-sm pointer-events-none">
        <span>↑ orang tua</span><span>↔ saudara</span><span>↓ anak</span><span>+ pasangan lain</span><span>- - angkat</span><span>❀ wafat</span>
      </div>
      )}
    </div>
  );
}
