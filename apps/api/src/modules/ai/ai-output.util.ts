/**
 * Pure output validation (rancangan §3.6 langkah 5).
 * - validateOutput: minimal JSON-Schema subset (type, required, properties, items)
 * - assertNoInventedNumbers: invest.* tasks must never emit literal money/percent
 *   figures — numbers come from variables and the calculator, never from the AI.
 */

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value === 'number' && Number.isInteger(value) ? 'integer' : typeof value;
}

function validateValue(schema: any, value: unknown, path: string, errors: string[]): void {
  if (!schema || typeof schema !== 'object') return;
  if (schema.type) {
    const actual = typeOf(value);
    const ok =
      schema.type === actual ||
      (schema.type === 'number' && actual === 'integer') ||
      (Array.isArray(schema.type) && schema.type.includes(actual));
    if (!ok) {
      errors.push(`${path}: diharapkan ${schema.type}, didapat ${actual}`);
      return;
    }
  }
  if (schema.type === 'object' || (schema.properties && typeof value === 'object' && value !== null)) {
    const obj = value as Record<string, unknown>;
    for (const req of schema.required ?? []) {
      if (!(req in obj) || obj[req] === undefined || obj[req] === null || obj[req] === '') {
        errors.push(`${path}.${req}: wajib ada`);
      }
    }
    for (const [key, sub] of Object.entries(schema.properties ?? {})) {
      if (obj[key] !== undefined) validateValue(sub, obj[key], `${path}.${key}`, errors);
    }
  }
  if (schema.type === 'array' && Array.isArray(value) && schema.items) {
    value.forEach((item, i) => validateValue(schema.items, item, `${path}[${i}]`, errors));
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path}: nilai harus salah satu dari ${JSON.stringify(schema.enum)}`);
  }
}

export function validateOutput(schema: unknown, output: unknown): ValidationResult {
  const errors: string[] = [];
  if (!schema) return { ok: true, errors };
  validateValue(schema, output, '$', errors);
  return { ok: errors.length === 0, errors };
}

/**
 * Detects invented figures in text for invest tasks: "Rp 2 miliar", "Rp1.500.000",
 * "15%", "sebesar 20 persen". Returns the offending fragments.
 */
export function findInventedNumbers(text: string): string[] {
  const found: string[] = [];
  const patterns = [
    /Rp\s?[\d][\d.,]*\s?(ribu|juta|miliar|triliun)?/gi,
    /(?:^|\s)(\d+(?:[.,]\d+)?)\s?%(?!\d)/g,
    /(\d+(?:[.,]\d+)?)\s?persen/gi,
    /(?:USD|usd|\$)\s?[\d][\d.,]*/g,
  ];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const frag = m[0].trim();
      if (frag && !found.includes(frag)) found.push(frag);
    }
  }
  return found;
}

/** invest.* tasks: reject output containing literal money/percent (rancangan §4.2). */
export function assertNoInventedNumbers(taskKey: string, text: string): ValidationResult {
  if (!taskKey.startsWith('invest.')) return { ok: true, errors: [] };
  const frags = findInventedNumbers(text);
  if (frags.length === 0) return { ok: true, errors: [] };
  return {
    ok: false,
    errors: frags.map((f) => `angka literal terlarang untuk tugas investasi: "${f}"`),
  };
}
