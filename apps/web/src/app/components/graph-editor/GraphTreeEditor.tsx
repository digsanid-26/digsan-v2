'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, X, ZoomIn, ZoomOut, UserPlus, Bell } from 'lucide-react';
import { graphApi, type GraphEditorData, type EditorPerson } from '@/lib/tree';
import { layoutGraph } from '@/lib/graphLayout';
import { BRANCH_LABEL, branchKey, closeBranch, disclose, openBranch, relativesOf, type Branch, type BranchKind } from '@/lib/graphExpand';
import PersonPanel from './PersonPanel';
import GraphLegend from '../GraphLegend';
import AddRelativeModal from './AddRelativeModal';
import PendingRelationsModal from './PendingRelationsModal';

/**
 * F3-08b — the /tree editor drawn from and written to the genealogy graph
 * (`/genealogy/me/editor`, F3-08a), replacing the legacy layoutMembers editor.
 * Same visual language as the public family page (F3-03): one circle per
 * Person, branches explored via bubbles, plus editing: add relatives, edit
 * profiles (direct or as proposals), retract relations, drag-to-pin positions
 * (saved to TreeView, compare-and-swap).
 */

const R = 34;
const PAD = 120;
const MIN_SCALE = 0.3;
const MAX_SCALE = 4;

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
const BUBBLE: Record<BranchKind, { dx: number; dy: number; sym: string }> = {
  parents: { dx: 0, dy: -R - 15, sym: '↑' },
  siblings: { dx: -R - 18, dy: -6, sym: '↔' },
  children: { dx: 0, dy: R + 50, sym: '↓' },
  partners: { dx: R + 18, dy: -6, sym: '+' },
};
/** Parentage line style: solid = biological, long dash = adoptive, dots = foster/guardian/step. */
const KIND_DASH: Record<string, string> = { ADOPTIVE: '6 4', STEP: '2 4', FOSTER: '2 4', GUARDIAN: '2 4' };

type Pt = { x: number; y: number };

export default function GraphTreeEditor() {
  const [data, setData] = useState<GraphEditorData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addCtx, setAddCtx] = useState<{ of: EditorPerson; as: 'parent' | 'child' | 'partner' | 'sibling' } | null>(null);
  const [showPending, setShowPending] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const d = await graphApi.getEditor();
      setData(d);
      setError(null);
      const pending = await import('@/lib/tree').then((m) => m.treeApi.getPendingRelations()).catch(() => []);
      setPendingCount(pending.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat silsilah');
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((n) => (n === msg ? null : n)), 4000);
  };

  if (error && !data) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 bg-[#0f0f1a] text-white/70">
        <p>{error}</p>
        <button type="button" onClick={reload} className="rounded-lg bg-blue-500 px-4 py-2 text-sm text-white hover:bg-blue-600">Coba lagi</button>
      </div>
    );
  }
  if (!data) {
    return <div className="h-full flex items-center justify-center bg-[#0f0f1a]"><div className="w-8 h-8 rounded-full border-2 border-white/20 border-t-white/80 animate-spin" /></div>;
  }

  const mutate = async (run: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    try {
      await run();
      await reload();
      return true;
    } catch (e) {
      flash(e instanceof Error ? e.message : fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative h-full bg-[#0f0f1a] overflow-hidden">
      <GraphLegend />
      <EditorCanvas
        data={data}
        onPersonClick={(p) => setSelectedId(p.id)}
        busy={busy}
      />
      {data.persons.length <= 1 && (
        <EmptyState
          ego={data.persons.find((p) => p.isMe) ?? data.persons[0]}
          onAdd={(as) => setAddCtx({ of: data.persons.find((p) => p.isMe) ?? data.persons[0], as })}
        />
      )}

      {/* Top bar */}
      <div className="absolute top-3 right-3 flex items-center gap-2">
        {busy && <div className="w-4 h-4 rounded-full border-2 border-white/20 border-t-white/80 animate-spin" />}
        <button
          type="button"
          onClick={async () => {
            try {
              const { gedcom, filename } = await graphApi.exportGedcom();
              const url = URL.createObjectURL(new Blob([gedcom], { type: 'text/plain;charset=utf-8' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = filename || 'silsilah.ged';
              a.click();
              URL.revokeObjectURL(url);
            } catch (e) {
              flash(e instanceof Error ? e.message : 'Gagal mengunduh GEDCOM');
            }
          }}
          className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/10 px-3 py-2 text-xs text-white backdrop-blur-sm"
          title="Unduh silsilah Anda sebagai berkas GEDCOM 5.5.1 (standar silsilah, bisa dibuka di aplikasi lain)"
        >
          Unduh .ged
        </button>
        <a
          href="/tree/legacy"
          className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/10 px-3 py-2 text-xs text-white backdrop-blur-sm"
          title="Undangan, early access, dan klaim masih di editor lama selama masa transisi"
        >
          Editor lama
        </a>
        <button
          type="button"
          onClick={() => setShowPending(true)}
          className="relative flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/10 px-3 py-2 text-xs text-white backdrop-blur-sm"
          title="Hubungan yang menunggu konfirmasi Anda"
        >
          <Bell size={14} />
          Konfirmasi
          {pendingCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-amber-500 text-[11px] font-bold flex items-center justify-center">{pendingCount}</span>
          )}
        </button>
      </div>

      {notice && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 max-w-md rounded-lg bg-slate-800/95 border border-white/15 px-4 py-2.5 text-sm text-white shadow-xl backdrop-blur-sm z-30">
          {notice}
        </div>
      )}

      {selectedId && (
        <PersonPanel
          key={selectedId}
          data={data}
          personId={selectedId}
          onClose={() => setSelectedId(null)}
          onAdd={(as) => {
            const p = data.persons.find((x) => x.id === selectedId);
            if (p) setAddCtx({ of: p, as });
          }}
          onMutate={mutate}
          flash={flash}
        />
      )}

      {addCtx && (
        <AddRelativeModal
          data={data}
          of={addCtx.of}
          as={addCtx.as}
          onClose={() => setAddCtx(null)}
          onDone={async (warnings) => {
            setAddCtx(null);
            await reload();
            flash(warnings.length ? `Ditambahkan. Perhatian: ${warnings.join('; ')}` : 'Anggota keluarga ditambahkan');
          }}
          onError={flash}
        />
      )}

      {showPending && <PendingRelationsModal onClose={() => setShowPending(false)} onDecided={reload} />}
    </div>
  );
}

// ─── Empty state ─────────────────────────────────────────────

function EmptyState({ ego, onAdd }: { ego: EditorPerson | undefined; onAdd: (as: 'parent' | 'child' | 'partner' | 'sibling') => void }) {
  if (!ego) return null;
  return (
    <div className="absolute inset-x-0 top-16 mx-auto max-w-sm rounded-2xl bg-slate-800/90 border border-white/10 p-5 text-center backdrop-blur-sm z-20 pointer-events-none">
      <UserPlus className="mx-auto mb-2 text-blue-300" size={28} />
      <h2 className="text-white font-semibold">Mulai silsilah keluarga Anda</h2>
      <p className="mt-1 text-sm text-white/60">Ketuk lingkaran Anda, atau langsung:</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2 pointer-events-auto">
        {(['parent', 'partner', 'child', 'sibling'] as const).map((as) => (
          <button key={as} type="button" onClick={() => onAdd(as)} className="rounded-lg bg-blue-500/80 hover:bg-blue-500 px-3 py-1.5 text-xs font-medium text-white">
            {as === 'parent' ? '+ Orang tua' : as === 'partner' ? '+ Pasangan' : as === 'child' ? '+ Anak' : '+ Saudara'}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Canvas ──────────────────────────────────────────────────

function EditorCanvas({ data, onPersonClick, busy }: { data: GraphEditorData; onPersonClick: (p: EditorPerson) => void; busy: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const nodeDragRef = useRef<{ id: string; startX: number; startY: number; orig: Pt; moved: boolean } | null>(null);
  const movedRef = useRef(false);
  const dragMovedRef = useRef(false);
  const [scale, setScale] = useState(1);
  const [center, setCenter] = useState<Pt | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [open, setOpen] = useState<Branch[]>([]);
  const [focusOn, setFocusOn] = useState<string | null>(null);
  // Positions pinned by the user (server) plus local unsaved overrides.
  const [pins, setPinsState] = useState<Record<string, Pt>>({});
  const pinsRef = useRef<Record<string, Pt>>({});
  const positionsUpdatedAtRef = useRef<string | null>(null);
  const setPins = useCallback((up: Record<string, Pt> | ((p: Record<string, Pt>) => Record<string, Pt>)) => {
    setPinsState((prev) => {
      const next = typeof up === 'function' ? up(prev) : up;
      pinsRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    setPins(data.positions ?? {});
    positionsUpdatedAtRef.current = data.positionsUpdatedAt;
  }, [data, setPins]);

  const people = useMemo(() => new Map(data.persons.map((p) => [p.id, p])), [data.persons]);
  const roots = useMemo(() => {
    const out = [data.egoId];
    for (const u of data.unions) {
      if (!u.bId || u.status !== 'ONGOING') continue;
      if (u.aId === data.egoId) out.push(u.bId);
      else if (u.bId === data.egoId) out.push(u.aId);
    }
    return out;
  }, [data]);

  const rel = useMemo(() => relativesOf(data.parentages, data.unions), [data.parentages, data.unions]);
  const shown = useMemo(() => disclose(roots, rel, open), [roots, rel, open]);
  useEffect(() => {
    if (shown.branches.length !== open.length) setOpen(shown.branches);
  }, [shown.branches, open.length]);

  const layout = useMemo(() => {
    const vis = shown.visible;
    return layoutGraph(
      data.persons.filter((p) => vis.has(p.id)),
      data.parentages.filter((p) => vis.has(p.parentId) && vis.has(p.childId)),
      data.unions.filter((u) => vis.has(u.aId) && (!u.bId || vis.has(u.bId))),
      roots,
    );
  }, [data, shown.visible, roots]);

  // Final positions: pinned nodes keep their place, the rest follow the auto layout.
  const pos = useMemo(() => {
    const m = new Map<string, Pt & { gen: number }>();
    for (const n of layout.nodes) {
      const pin = pins[n.id];
      m.set(n.id, pin ? { x: pin.x, y: pin.y, gen: n.gen } : { x: n.x, y: n.y, gen: n.gen });
    }
    return m;
  }, [layout, pins]);

  // Couple + child lines derived from the final positions.
  const coupleKey = (a: string, b: string) => [a, b].sort().join('|');
  const couplePairs = useMemo(() => {
    const set = new Set<string>();
    for (const u of data.unions) if (u.bId) set.add(coupleKey(u.aId, u.bId));
    return set;
  }, [data.unions]);

  const childLines = useMemo(() => {
    const lines: { key: string; childId: string; fromX: number; fromY: number; toX: number; toY: number; kind: string; proposed: boolean }[] = [];
    const byChild = new Map<string, typeof data.parentages>();
    for (const p of data.parentages) {
      if (!pos.has(p.childId) || !pos.has(p.parentId)) continue;
      byChild.set(p.childId, [...(byChild.get(p.childId) ?? []), p]);
    }
    for (const [childId, ps] of byChild) {
      const child = pos.get(childId)!;
      const done = new Set<string>();
      for (const p of ps) {
        if (done.has(p.parentId)) continue;
        const parent = pos.get(p.parentId)!;
        const partner = ps.find((q) => q.parentId !== p.parentId && !done.has(q.parentId) && couplePairs.has(coupleKey(p.parentId, q.parentId)));
        const fx = partner ? (parent.x + pos.get(partner.parentId)!.x) / 2 : parent.x;
        const fy = partner ? Math.min(parent.y, pos.get(partner.parentId)!.y) : parent.y;
        done.add(p.parentId);
        if (partner) done.add(partner.parentId);
        lines.push({ key: p.id, childId, fromX: fx, fromY: fy, toX: child.x, toY: child.y, kind: p.kind, proposed: p.status === 'PROPOSED' });
      }
    }
    return lines;
  }, [data.parentages, pos, couplePairs]);

  const coupleLines = useMemo(() => {
    const out: { key: string; x1: number; x2: number; y: number; ended: boolean; proposed: boolean; a: string; b: string }[] = [];
    for (const u of data.unions) {
      if (!u.bId || !pos.has(u.aId) || !pos.has(u.bId)) continue;
      const a = pos.get(u.aId)!, b = pos.get(u.bId)!;
      out.push({
        key: u.id, a: u.aId, b: u.bId,
        x1: Math.min(a.x, b.x), x2: Math.max(a.x, b.x), y: (a.y + b.y) / 2,
        ended: ['DIVORCED', 'ANNULLED', 'SEPARATED'].includes(u.status),
        proposed: u.confirmStatus === 'PROPOSED',
      });
    }
    return out;
  }, [data.unions, pos]);

  const latest = shown.branches.length - 1;
  const latestFrom = latest >= 0 ? shown.branches[latest].personId : null;
  const opacityOf = (id: string) => {
    if (latest < 0 || id === latestFrom) return 1;
    const by = shown.revealedBy.get(id) ?? -1;
    if (by === latest) return 1;
    return by === -1 ? 0.7 : 0.35;
  };

  const box = useMemo(() => {
    const xs = [...pos.values()].map((p) => p.x);
    const ys = [...pos.values()].map((p) => p.y);
    const minX = Math.min(...xs, 0), maxX = Math.max(...xs, 0), minY = Math.min(...ys, 0), maxY = Math.max(...ys, 0);
    const x0 = minX - R - PAD, x1 = maxX + R + PAD, y0 = minY - R - PAD, y1 = maxY + R + 60 + PAD;
    return { w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }, [pos]);

  const home = useMemo(() => {
    const ego = pos.get(data.egoId);
    return ego ? { x: ego.x, y: ego.y } : { x: box.cx, y: box.cy };
  }, [pos, data.egoId, box]);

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
  const pxPerUnit = () => (containerRef.current?.getBoundingClientRect().width ?? 800) / viewW;

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setScale((s) => clampScale(s * (e.deltaY > 0 ? 0.9 : 1.1)));
  };

  const onBackgroundDown = (e: React.PointerEvent) => {
    if (nodeDragRef.current) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    panRef.current = { x: e.clientX, y: e.clientY, cx, cy };
    movedRef.current = false;
    setDragging(true);
  };

  const onNodeDown = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const p = pos.get(id);
    if (!p) return;
    nodeDragRef.current = { id, startX: e.clientX, startY: e.clientY, orig: { x: p.x, y: p.y }, moved: false };
  };

  const savePins = async (next: Record<string, Pt>) => {
    try {
      const res = await graphApi.savePositions(next, positionsUpdatedAtRef.current);
      positionsUpdatedAtRef.current = res.updatedAt;
    } catch {
      // Stale or offline: a reload will reconcile; don't block editing.
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const nd = nodeDragRef.current;
    if (nd) {
      const dx = (e.clientX - nd.startX) / pxPerUnit();
      const dy = (e.clientY - nd.startY) / pxPerUnit();
      if (Math.abs(e.clientX - nd.startX) > 4 || Math.abs(e.clientY - nd.startY) > 4) nd.moved = true;
      if (nd.moved) setPins((p) => ({ ...p, [nd.id]: { x: nd.orig.x + dx, y: nd.orig.y + dy } }));
      return;
    }
    if (!panRef.current) return;
    if (Math.abs(e.clientX - panRef.current.x) > 3 || Math.abs(e.clientY - panRef.current.y) > 3) movedRef.current = true;
    setCenter({ x: panRef.current.cx - (e.clientX - panRef.current.x) / pxPerUnit(), y: panRef.current.cy - (e.clientY - panRef.current.y) / pxPerUnit() });
  };

  const onPointerUp = () => {
    const nd = nodeDragRef.current;
    if (nd) {
      nodeDragRef.current = null;
      if (nd.moved) {
        dragMovedRef.current = true;
        void savePins({ ...pinsRef.current });
      }
      return;
    }
    panRef.current = null;
    setDragging(false);
  };

  const expand = (b: Branch) => {
    if (movedRef.current) return;
    setOpen((o) => openBranch(o, b));
    setFocusOn(b.personId);
  };
  const nameOf = (id: string) => people.get(id)?.displayName ?? '?';

  return (
    <div className="absolute inset-0" style={{ position: 'absolute', overflow: 'hidden' }}>
      <div
        ref={containerRef}
        className="absolute inset-0"
        style={{ touchAction: 'none', cursor: dragging ? 'grabbing' : 'grab', opacity: busy ? 0.85 : 1 }}
        onWheel={onWheel}
        onPointerDown={onBackgroundDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        <svg viewBox={viewBox} className="w-full h-full" style={{ display: 'block' }}>
          {childLines.map((c) => {
            const midY = c.fromY + (c.toY - c.fromY) / 2;
            return (
              <path
                key={c.key}
                d={`M ${c.fromX} ${c.fromY} V ${midY} H ${c.toX} V ${c.toY - R}`}
                fill="none"
                stroke={c.proposed ? 'rgba(245,158,11,0.7)' : 'rgba(255,255,255,0.25)'}
                strokeWidth={2}
                strokeDasharray={c.proposed ? '5 4' : KIND_DASH[c.kind]}
                opacity={opacityOf(c.childId)}
              />
            );
          })}
          {coupleLines.map((c) => (
            <g key={c.key}>
              <line
                x1={c.x1 + R} y1={c.y} x2={c.x2 - R} y2={c.y}
                stroke={c.proposed ? 'rgba(245,158,11,0.7)' : c.ended ? 'rgba(255,255,255,0.25)' : 'rgba(147,197,253,0.6)'}
                strokeWidth={3}
                strokeDasharray={c.ended || c.proposed ? '6 6' : undefined}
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
          {layout.nodes.map((n) => {
            const p = people.get(n.id);
            const at = pos.get(n.id);
            if (!p || !at) return null;
            const deceased = p.vitalStatus === 'DECEASED';
            const label = p.isMe ? 'Saya' : (p.relations && p.relations.length > 1 ? p.relations.map((r) => r.label).join(' · ') : p.relation?.label);
            const pinned = !!pins[p.id];
            return (
              <g
                key={p.id}
                style={{ transform: `translate(${at.x}px, ${at.y}px)`, transition: nodeDragRef.current ? 'none' : 'transform 300ms ease, opacity 300ms ease', opacity: opacityOf(p.id), cursor: 'pointer' }}
                onMouseEnter={() => setHoveredId(p.id)}
                onMouseLeave={() => setHoveredId(null)}
                onPointerDown={(e) => onNodeDown(e, p.id)}
                onClick={() => {
                  if (movedRef.current || dragMovedRef.current) { dragMovedRef.current = false; return; }
                  onPersonClick(p);
                }}
              >
                <g>
                  <title>{[p.displayName, label, 'Seret untuk memindahkan, klik untuk detail'].filter(Boolean).join(' · ')}</title>
                  {p.isMe && <circle r={R + 6} fill="none" stroke="rgba(245,158,11,0.5)" strokeWidth={3} />}
                  {hoveredId === p.id && <circle r={R + 4} fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth={2} />}
                  <circle r={R} fill={p.isMe ? '#1e293b' : '#151528'} stroke={p.sex === 'FEMALE' ? 'rgba(244,114,182,0.5)' : p.sex === 'MALE' ? 'rgba(96,165,250,0.5)' : 'rgba(255,255,255,0.15)'} strokeWidth={2} opacity={p.isPlaceholder ? 0.6 : 1} />
                  {p.photo ? (
                    <>
                      <clipPath id={`ge-${p.id}`}><circle r={R - 3} /></clipPath>
                      <image href={p.photo} x={-R} y={-R} width={R * 2} height={R * 2} clipPath={`url(#ge-${p.id})`} preserveAspectRatio="xMidYMid slice" style={deceased ? { filter: 'grayscale(1)' } : undefined} />
                    </>
                  ) : (
                    <text textAnchor="middle" dominantBaseline="central" fill="rgba(255,255,255,0.6)" fontSize={15} fontWeight={600}>{initials(p.displayName)}</text>
                  )}
                  {p.hasAccount && (
                    <g transform={`translate(${R - 8}, ${R - 10})`}>
                      <circle r={7} fill="#10b981" />
                      <text textAnchor="middle" dominantBaseline="central" fill="white" fontSize={9} fontWeight={800}>✓</text>
                    </g>
                  )}
                  {deceased && p.hasBurial && (
                    <g transform={`translate(${-R + 8}, ${R - 10})`}>
                      <circle r={7} fill="#7c3aed" />
                      <text textAnchor="middle" dominantBaseline="central" fill="white" fontSize={9}>✿</text>
                      <title>Ada data persemayaman — buka detail orang ini</title>
                    </g>
                  )}
                  <text y={R + 18} textAnchor="middle" fill="rgba(255,255,255,0.88)" fontSize={12} fontWeight={600}>
                    {p.displayName.length > 20 ? `${p.displayName.slice(0, 19)}…` : p.displayName}{deceased ? ' †' : ''}
                  </text>
                  {label && <text y={R + 33} textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize={10.5}>{label}</text>}
                  {pinned && <circle cx={-R + 6} cy={-R + 6} r={3} fill="rgba(147,197,253,0.8)"><title>Posisi disematkan</title></circle>}
                </g>
                {shown.bubbles.filter((b) => b.personId === p.id).map((b) => {
                  const at2 = BUBBLE[b.kind];
                  const text = `${at2.sym}${b.count}`;
                  const w = 12 + text.length * 7;
                  return (
                    <g
                      key={b.kind}
                      transform={`translate(${at2.dx}, ${at2.dy})`}
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => { e.stopPropagation(); expand({ personId: p.id, kind: b.kind }); }}
                      onPointerDown={(e) => e.stopPropagation()}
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

      {shown.branches.length > 0 && (
        <div className="absolute top-3 left-3 right-40 flex flex-wrap items-center gap-1.5 pointer-events-none">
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
      <div className="absolute bottom-3 left-3 flex flex-wrap gap-3 px-3 py-1.5 rounded-lg text-[11px] text-white/60 bg-black/30 border border-white/10 backdrop-blur-sm pointer-events-none">
        <span>↑ orang tua</span><span>↔ saudara</span><span>↓ anak</span><span>+ pasangan lain</span><span>seret lingkaran = pindahkan</span><span>† wafat</span>
      </div>
    </div>
  );
}
