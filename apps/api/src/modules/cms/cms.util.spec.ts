import { resolveCounter, formatCount, eventState, compareEvents, slugify, articleVisible } from './cms.util';

describe('formatCount / resolveCounter (CMS-02)', () => {
  it('formats compactly like the current hardcoded homepage', () => {
    expect(formatCount(500)).toBe('500');
    expect(formatCount(12_400)).toBe('12.4K');
    expect(formatCount(10_000)).toBe('10K');
    expect(formatCount(2_500_000)).toBe('2.5M');
  });

  const base = { label: 'Keluarga', mode: 'STATIC', staticValue: '10K', dynamicSource: null, suffix: '+', sortOrder: 0, isActive: true };

  it('static shows the typed value with suffix', () => {
    expect(resolveCounter(base, {})!.display).toBe('10K+');
  });
  it('dynamic formats the live count', () => {
    const out = resolveCounter({ ...base, mode: 'DYNAMIC', dynamicSource: 'PERSONS' }, { PERSONS: 52_300 });
    expect(out!.display).toBe('52.3K+');
  });
  it('drops inactive, unknown-source, and valueless counters', () => {
    expect(resolveCounter({ ...base, isActive: false }, {})).toBeNull();
    expect(resolveCounter({ ...base, mode: 'DYNAMIC', dynamicSource: 'NOPE' }, {})).toBeNull();
    expect(resolveCounter({ ...base, mode: 'DYNAMIC', dynamicSource: 'PERSONS' }, {})).toBeNull();
    expect(resolveCounter({ ...base, staticValue: ' ' }, {})).toBeNull();
  });
});

describe('events (CMS-02)', () => {
  const now = new Date('2026-06-15T00:00:00Z');
  const ev = (start: string, end?: string) => ({
    type: 'EVENT', status: 'PUBLISHED',
    publishedAt: null,
    eventStartAt: new Date(start), eventEndAt: end ? new Date(end) : null,
  });

  it('classifies upcoming (incl. ongoing) vs past by END time', () => {
    expect(eventState(ev('2026-06-20'), now)).toBe('UPCOMING');
    expect(eventState(ev('2026-06-10', '2026-06-16'), now)).toBe('UPCOMING'); // ongoing
    expect(eventState(ev('2026-06-10', '2026-06-12'), now)).toBe('PAST');
    expect(eventState({ ...ev('2026-06-20'), type: 'NEWS' }, now)).toBeNull();
  });

  it('upcoming sort nearest-first, past most-recent-first, upcoming before past', () => {
    const a = ev('2026-06-20'), b = ev('2026-06-18'), past = ev('2026-06-01');
    expect(compareEvents(a, b, now)).toBeGreaterThan(0); // b (18th) before a (20th)
    expect(compareEvents(b, past, now)).toBeLessThan(0); // upcoming before past
  });

  it('only published articles are visible', () => {
    expect(articleVisible({ type: 'NEWS', status: 'PUBLISHED', publishedAt: null, eventStartAt: null, eventEndAt: null })).toBe(true);
    expect(articleVisible({ type: 'NEWS', status: 'DRAFT', publishedAt: null, eventStartAt: null, eventEndAt: null })).toBe(false);
  });
});

describe('slugify (CMS-02)', () => {
  it('makes url-safe slugs', () => {
    expect(slugify('Keluarga Besar Haji Ahmad!')).toBe('keluarga-besar-haji-ahmad');
    expect(slugify('  Acara Tahunan 2026 ')).toBe('acara-tahunan-2026');
  });
});
