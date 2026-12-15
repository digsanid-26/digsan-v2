/**
 * Pure prompt template rendering (rancangan §3.4/§3.6 langkah 3).
 * Variables use {{name}} or dotted paths {{brand.tone}}. Unknown variables
 * render as empty string — a template must never leak raw {{braces}} into
 * the model prompt, but a missing variable must never crash a run either.
 */

export interface BrandKitVars {
  tone?: string;
  palette?: unknown;
  fonts?: unknown;
  avoidWords?: unknown;
  taglines?: unknown;
}

function lookup(vars: Record<string, unknown>, path: string): unknown {
  let cur: unknown = vars;
  for (const part of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function renderTemplate(template: string, vars: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, path: string) => {
    const value = lookup(vars, path);
    if (value == null) return '';
    if (typeof value === 'string') return value;
    return JSON.stringify(value);
  });
}

/** Build the brand.* variable scope from a brand kit row. */
export function brandVars(kit: BrandKitVars | null | undefined): Record<string, unknown> {
  if (!kit) return {};
  return {
    tone: kit.tone ?? '',
    palette: kit.palette ?? '',
    fonts: kit.fonts ?? '',
    avoidWords: kit.avoidWords ?? '',
    taglines: kit.taglines ?? '',
  };
}

/** List all variable paths referenced by a template (for the playground UI). */
export function templateVariables(template: string): string[] {
  const found = new Set<string>();
  for (const m of template.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) found.add(m[1]);
  return [...found];
}
