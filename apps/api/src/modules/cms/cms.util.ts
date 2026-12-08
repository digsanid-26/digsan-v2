/**
 * CMS-02 — pure rules for the dynamic homepage: counter resolution and
 * article visibility/sorting. No DB here; counts are injected so the rules
 * can be unit-tested and reused by any surface.
 */

/** Dynamic counter sources the admin may pick; each maps to one real count. */
export const COUNTER_SOURCES = ['REGISTERED_USERS', 'PERSONS', 'FAMILY_UNITS', 'UNIONS', 'TREES', 'WORKERS'] as const;
export type CounterSource = (typeof COUNTER_SOURCES)[number];

export interface CounterInput {
  label: string;
  mode: string; // STATIC | DYNAMIC
  staticValue: string | null;
  dynamicSource: string | null;
  suffix: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface ResolvedCounter { label: string; display: string; sortOrder: number }

/** Compact "12K+" style formatting, consistent with the current hardcoded homepage. */
export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${Math.floor(n / 100_000) / 10}M`;
  if (n >= 1_000) return `${Math.floor(n / 100) / 10}K`;
  return String(n);
}

/**
 * Resolve one counter for display. STATIC shows the typed value (+suffix);
 * DYNAMIC formats the live count (+suffix). A dynamic counter whose source is
 * unknown, or a static one without a value, is dropped — the homepage must
 * never render a broken stat.
 */
export function resolveCounter(c: CounterInput, counts: Readonly<Record<string, number>>): ResolvedCounter | null {
  if (!c.isActive) return null;
  if (c.mode === 'STATIC') {
    if (!c.staticValue?.trim()) return null;
    return { label: c.label, display: `${c.staticValue.trim()}${c.suffix ?? ''}`, sortOrder: c.sortOrder };
  }
  if (c.mode === 'DYNAMIC') {
    if (!c.dynamicSource || !(COUNTER_SOURCES as readonly string[]).includes(c.dynamicSource)) return null;
    const n = counts[c.dynamicSource];
    if (n == null) return null;
    return { label: c.label, display: `${formatCount(n)}${c.suffix ?? ''}`, sortOrder: c.sortOrder };
  }
  return null;
}

export const ARTICLE_TYPES = ['NEWS', 'INFO', 'ANNOUNCEMENT', 'EVENT'] as const;

export interface ArticleLike {
  type: string;
  status: string;
  publishedAt: Date | null;
  eventStartAt: Date | null;
  eventEndAt: Date | null;
}

/** Published, and for events still relevant ordering info is the caller's job. */
export function articleVisible(a: ArticleLike): boolean {
  return a.status === 'PUBLISHED';
}

/** Homepage event bucket: upcoming (start in future or ongoing) vs past. */
export function eventState(a: ArticleLike, now: Date): 'UPCOMING' | 'PAST' | null {
  if (a.type !== 'EVENT' || !a.eventStartAt) return null;
  const end = a.eventEndAt ?? a.eventStartAt;
  return end.getTime() >= now.getTime() ? 'UPCOMING' : 'PAST';
}

/** Upcoming events sort nearest-first; past events most-recent-first. */
export function compareEvents(a: ArticleLike, b: ArticleLike, now: Date): number {
  const sa = eventState(a, now), sb = eventState(b, now);
  if (sa !== sb) return sa === 'UPCOMING' ? -1 : 1;
  const ta = a.eventStartAt?.getTime() ?? 0, tb = b.eventStartAt?.getTime() ?? 0;
  return sa === 'UPCOMING' ? ta - tb : tb - ta;
}

/** Slug from a title: lowercase, alphanumeric+dash, Indonesian-safe. */
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
