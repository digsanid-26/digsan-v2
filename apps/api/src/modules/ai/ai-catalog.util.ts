/**
 * Pure parsing of the OpenRouter model catalog (AI-05). The /models endpoint
 * shape: { data: [{ id, name, context_length, architecture: { input_modalities,
 * output_modalities }, pricing: {...} }] } — defensive against missing fields.
 */

export interface CatalogModelRow {
  slug: string;
  name: string;
  inputKinds: string[];
  outputKind: string; // text | image | video | audio | embedding
  pricing: unknown;
  contextLength: number | null;
}

function mapOutputKind(modalities: string[] | undefined, slug: string): string {
  const out = (modalities ?? []).map((m) => m.toLowerCase());
  if (out.includes('video')) return 'video';
  if (out.includes('image')) return 'image';
  if (out.includes('audio')) return 'audio';
  if (slug.includes('embed')) return 'embedding';
  return 'text';
}

export function parseCatalogModels(payload: unknown): CatalogModelRow[] {
  const data = (payload as { data?: unknown[] })?.data;
  if (!Array.isArray(data)) return [];
  const rows: CatalogModelRow[] = [];
  for (const raw of data) {
    const m = raw as {
      id?: string; name?: string; context_length?: number;
      architecture?: { input_modalities?: string[]; output_modalities?: string[] };
      pricing?: unknown;
    };
    if (!m?.id || typeof m.id !== 'string') continue;
    rows.push({
      slug: m.id,
      name: typeof m.name === 'string' && m.name ? m.name : m.id,
      inputKinds: m.architecture?.input_modalities ?? ['text'],
      outputKind: mapOutputKind(m.architecture?.output_modalities, m.id),
      pricing: m.pricing ?? null,
      contextLength: typeof m.context_length === 'number' ? m.context_length : null,
    });
  }
  return rows;
}

/** Slugs present in the catalog but missing a mark — used to flag stale rows. */
export function staleSlugs(existingSlugs: string[], catalogSlugs: string[]): string[] {
  const live = new Set(catalogSlugs);
  return existingSlugs.filter((s) => !live.has(s));
}
