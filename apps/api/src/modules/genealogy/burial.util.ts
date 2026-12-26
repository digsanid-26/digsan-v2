/**
 * PS-01/03 — pure validation rules for burial (persemayaman) data.
 * No database, no Nest — unit-tested.
 *
 * Rules from docs/build-fitur-persemayaman.md §4.7:
 *  - coordinates: latitude −90..90, longitude −180..180, max 6 decimals (≈10 cm)
 *  - text length caps so the public QR page stays light
 *  - enums validated against known values
 */

export const BURIAL_PLACE_KINDS = [
  'PUBLIC_CEMETERY', 'FAMILY_GRAVE', 'WAQF_CEMETERY', 'HEROES_CEMETERY',
  'COLUMBARIUM', 'SCATTERED', 'OTHER',
] as const;
export type BurialPlaceKindT = (typeof BURIAL_PLACE_KINDS)[number];

export const BURIAL_PHOTO_KINDS = ['GRAVE', 'HEADSTONE', 'SURROUNDING'] as const;

export const PRAYER_PRESETS = ['ISLAM', 'KRISTEN', 'KATOLIK', 'HINDU', 'BUDDHA', 'KONGHUCU', 'NONE'] as const;

export const DATE_PRECISIONS = ['EXACT', 'MONTH', 'YEAR', 'CIRCA', 'BEFORE', 'AFTER', 'UNKNOWN'] as const;

export const LOCATION_VISIBILITIES = ['PUBLIC', 'FAMILY', 'PRIVATE'] as const;

/** Fields a burial write may carry, with per-field text length caps. */
export const TEXT_LIMITS: Record<string, number> = {
  cemeteryName: 120,
  address: 300,
  region: 200,
  block: 30,
  plotRow: 30,
  plotNumber: 30,
  directions: 500,
  epitaph: 500,
};

export const EDITABLE_FIELDS = [
  'placeKind', 'cemeteryName', 'address', 'region', 'block', 'plotRow', 'plotNumber',
  'directions', 'latitude', 'longitude', 'accuracyM', 'locationVisibility',
  'burialDate', 'burialDatePrecision', 'showHijri', 'epitaph', 'prayerPreset',
  'showNasab', 'allowIndexing',
] as const;

export interface BurialInput {
  placeKind?: string | null;
  cemeteryName?: string | null;
  address?: string | null;
  region?: string | null;
  block?: string | null;
  plotRow?: string | null;
  plotNumber?: string | null;
  directions?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  accuracyM?: number | null;
  locationVisibility?: string | null;
  burialDate?: string | null;
  burialDatePrecision?: string | null;
  showHijri?: boolean;
  epitaph?: string | null;
  prayerPreset?: string | null;
  showNasab?: boolean;
  allowIndexing?: boolean;
}

const has6 = (n: number) => Math.round(n * 1e6) === n * 1e6 || Math.abs(n * 1e6 - Math.round(n * 1e6)) < 1e-6;

/**
 * Validate a burial write. Returns a list of problems (empty = valid).
 * Lat/lng must be given together or not at all.
 */
export function validateBurial(input: BurialInput): string[] {
  const errors: string[] = [];
  if (input.placeKind != null && !BURIAL_PLACE_KINDS.includes(input.placeKind as never)) errors.push('Jenis tempat tidak dikenal');
  if (input.locationVisibility != null && !LOCATION_VISIBILITIES.includes(input.locationVisibility as never)) errors.push('Visibilitas lokasi tidak dikenal');
  if (input.prayerPreset != null && !PRAYER_PRESETS.includes(input.prayerPreset as never)) errors.push('Preset doa tidak dikenal');
  if (input.burialDatePrecision != null && !DATE_PRECISIONS.includes(input.burialDatePrecision as never)) errors.push('Presisi tanggal tidak dikenal');

  for (const [field, max] of Object.entries(TEXT_LIMITS)) {
    const v = (input as Record<string, unknown>)[field];
    if (typeof v === 'string' && v.length > max) errors.push(`${field} maksimal ${max} karakter`);
  }

  const hasLat = input.latitude != null;
  const hasLng = input.longitude != null;
  if (hasLat !== hasLng) errors.push('Lintang dan bujur harus diisi bersama');
  if (hasLat) {
    if (typeof input.latitude !== 'number' || !Number.isFinite(input.latitude!) || Math.abs(input.latitude!) > 90) errors.push('Lintang tidak sah (−90..90)');
    else if (!has6(input.latitude!)) errors.push('Lintang maksimal 6 angka desimal');
    if (typeof input.longitude !== 'number' || !Number.isFinite(input.longitude!) || Math.abs(input.longitude!) > 180) errors.push('Bujur tidak sah (−180..180)');
    else if (!has6(input.longitude!)) errors.push('Bujur maksimal 6 angka desimal');
  }
  if (input.accuracyM != null && (!Number.isInteger(input.accuracyM) || input.accuracyM < 0 || input.accuracyM > 100000)) errors.push('Akurasi tidak sah (meter, 0–100000)');

  if (input.burialDate != null && input.burialDate !== '') {
    const d = new Date(input.burialDate);
    if (Number.isNaN(d.getTime())) errors.push('Tanggal pemakaman tidak sah');
    else if (d.getTime() > Date.now() + 86_400_000) errors.push('Tanggal pemakaman tidak boleh di masa depan');
  }
  return errors;
}

/** Keep only editable fields, normalising empty strings to null. */
export function pickEditable(input: BurialInput): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of EDITABLE_FIELDS) {
    if (!(f in input)) continue;
    let v = (input as Record<string, unknown>)[f];
    if (typeof v === 'string' && v.trim() === '') v = null;
    if (typeof v === 'string') v = v.trim() || null;
    out[f] = v;
  }
  if ('burialDate' in out && out.burialDate) out.burialDate = new Date(out.burialDate as string).toISOString();
  return out;
}

/** Field-by-field diff { field: {from, to} } for auditing — skips unchanged values. */
export function diffBurial(before: Record<string, unknown> | null, after: Record<string, unknown>): Record<string, { from: unknown; to: unknown }> {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const [f, to] of Object.entries(after)) {
    const from = before?.[f] ?? null;
    const norm = (x: unknown) => (x instanceof Date ? x.toISOString() : typeof x === 'object' && x !== null && 'toFixed' in x ? Number(x as never) : x);
    if (JSON.stringify(norm(from) ?? null) !== JSON.stringify(norm(to) ?? null)) out[f] = { from: norm(from) ?? null, to: norm(to) ?? null };
  }
  return out;
}

// ─── PS-02 dispute screening (pola F2-07) ─────────────────────

export const BURIAL_DISPUTE_WINDOW_DAYS = 30;

export interface BurialRevisionRow {
  actorId: string | null;
  createdAt: Date;
  fields: Record<string, { from: unknown; to: unknown }>;
  note?: string | null;
}

/**
 * Fields of `changes` another DIRECT manager recently set to a DIFFERENT value.
 * Those fields are frozen (not overwritten) so two relatives cannot flip a grave's
 * data back and forth — they are returned to the caller as conflicts instead.
 * `revisions` newest first.
 */
export function burialConflicts(
  changes: Record<string, { from: unknown; to: unknown }>,
  revisions: BurialRevisionRow[],
  actorId: string,
  managers: ReadonlySet<string>,
  now = new Date(),
  windowDays = BURIAL_DISPUTE_WINDOW_DAYS,
): Map<string, { value: unknown; userId: string; at: string }> {
  const since = now.getTime() - windowDays * 86_400_000;
  const out = new Map<string, { value: unknown; userId: string; at: string }>();
  for (const [field, c] of Object.entries(changes)) {
    const last = revisions.find((r) => r.fields && field in r.fields);
    if (!last || !last.actorId || last.actorId === actorId) continue;
    if (last.createdAt.getTime() < since || !managers.has(last.actorId)) continue;
    const theirs = last.fields[field]?.to;
    if (JSON.stringify(theirs ?? null) === JSON.stringify(c.to ?? null)) continue;
    out.set(field, { value: theirs ?? null, userId: last.actorId, at: last.createdAt.toISOString() });
  }
  return out;
}

// ─── PS-07 public code generator (pure part) ─────────────────

/** Base32 without ambiguous characters (no 0/O, 1/I/L, no vowels to avoid accidental words). */
export const CODE_ALPHABET = '23456789BCDFGHJKMNPQRSTVWXZ';
export const CODE_LENGTH = 8;

export function generateCode(random: (n: number) => number): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[random(CODE_ALPHABET.length)];
  return out;
}

export function isValidCodeShape(code: string): boolean {
  return typeof code === 'string' && code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
}
