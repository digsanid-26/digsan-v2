'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import type { UnitView, UnitViewPerson } from '@/lib/tree';
import { layoutGraph } from '@/lib/graphLayout';

/**
 * F3-03 — a family page drawn from the canonical graph: one circle per
 * Person, generations from the parent/child relations, partners side by
 * side, labels from the kinship calculator.
 */
interface Props {
  view: UnitView;
  onPersonClick?: (person: UnitViewPerson) => void;
  className?: string;
}

const R = 34;
const PAD = 120;
const MIN_SCALE = 0.3;
const MAX_SCALE = 4;

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
const NON_BIO_DASH: Record<string, string> = { ADOPTIVE: '6 4', STEP: '2 4', FOSTER: '2 4', GUARDIAN: '2 4' };

export default function GraphFamilyCanvas({ view, onPersonClick, className }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const movedRef = useRef(false);
  const [scale, setScale] = useState(1);
  const [center, setCenter] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const layout = useMemo(
    () => layoutGraph(view.persons, view.parentages, view.unions, view.unit.members),
    [view],
  );
  const people = useMemo(() => new Map(view.persons.map((p) => [p.id, p])), [view.persons]);
  const members = useMemo(() => new Set(view.unit.members), [view.unit.members]);

  const box = useMemo(() => {
    const { minX, maxX, minY, maxY } = layout.bounds;
    const x0 = minX - R - PAD, x1 = maxX + R + PAD, y0 = minY - R - PAD, y1 = maxY + R + 60 + PAD;
    return { minX: x0, minY: y0, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }, [layout]);

  const home = useMemo(() => {
    const own = layout.nodes.filter((n) => members.has(n.id));
    if (!own.length) return { x: box.cx, y: box.cy };
    return { x: own.reduce((a, n) => a + n.x, 0) / own.length, y: own[0].y };
  }, [layout, members, box]);

  useEffect(() => {
    setCenter(home);
    setScale(1);
  }, [home]);

  const cx = center?.x ?? box.cx;
  const cy = center?.y ?? box.cy;
  // Show about 5 cards across at scale 1 regardless of how wide the family is.
  const baseW = Math.min(box.w, 900);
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

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: 'relative', overflow: 'hidden', touchAction: 'none', cursor: dragging ? 'grabbing' : 'grab' }}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerLeave={endDrag}
    >
      <svg viewBox={viewBox} className="w-full h-full" style={{ display: 'block' }}>
        {/* Parent → child lines (elbow from the couple midpoint) */}
        {layout.children.map((c, i) => {
          const midY = c.fromY + (c.toY - c.fromY) / 2;
          return (
            <path
              key={`c-${i}`}
              d={`M ${c.fromX} ${c.fromY} V ${midY} H ${c.toX} V ${c.toY - R}`}
              fill="none"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={2}
              strokeDasharray={NON_BIO_DASH[c.kind]}
            />
          );
        })}
        {/* Partners */}
        {layout.couples.map((c, i) => (
          <line
            key={`u-${i}`}
            x1={c.x1 + R} y1={c.y} x2={c.x2 - R} y2={c.y}
            stroke={c.ended ? 'rgba(255,255,255,0.25)' : 'rgba(147,197,253,0.6)'}
            strokeWidth={3}
            strokeDasharray={c.ended ? '6 6' : undefined}
            strokeLinecap="round"
          />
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
              transform={`translate(${n.x}, ${n.y})`}
              style={{ cursor: opens ? 'pointer' : 'default' }}
              onClick={() => { if (!movedRef.current) onPersonClick?.(p); }}
              onMouseEnter={() => setHoveredId(p.id)}
              onMouseLeave={() => setHoveredId(null)}
            >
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
                {p.displayName.length > 20 ? `${p.displayName.slice(0, 19)}…` : p.displayName}{deceased ? ' †' : ''}
              </text>
              {label && (
                <text y={R + 33} textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize={10.5}>{label}</text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="absolute bottom-3 right-3 flex flex-col gap-1.5">
        <button type="button" onClick={() => setScale((s) => clampScale(s * 1.3))} aria-label="Perbesar" className="w-9 h-9 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10 backdrop-blur-sm transition-colors">
          <ZoomIn size={16} />
        </button>
        <button type="button" onClick={() => setScale((s) => clampScale(s / 1.3))} aria-label="Perkecil" className="w-9 h-9 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10 backdrop-blur-sm transition-colors">
          <ZoomOut size={16} />
        </button>
        <button type="button" onClick={() => { setCenter(home); setScale(1); }} aria-label="Kembali ke tengah" className="w-9 h-9 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10 backdrop-blur-sm transition-colors">
          <Maximize2 size={16} />
        </button>
      </div>
      <div className="absolute bottom-3 left-3 flex flex-wrap gap-3 px-3 py-1.5 rounded-lg text-[11px] text-white/60 bg-black/30 border border-white/10 backdrop-blur-sm pointer-events-none">
        <span>— kandung</span><span>- - angkat</span><span>··· tiri/asuh</span><span>† wafat</span>
      </div>
    </div>
  );
}
