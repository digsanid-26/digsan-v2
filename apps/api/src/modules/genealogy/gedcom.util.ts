/**
 * GEDCOM 5.5.1 export (F4-05) — pure serializer from the genealogy graph.
 * No DB access; the service gathers the user's graph scope and passes it here.
 *
 * Mapping:
 * - Person → INDI (NAME, SEX, BIRT/DEAT with date precision, FAMS/FAMC links).
 * - Union → FAM (HUSB/WIFE by sex, MARR/DIV from status + dates).
 * - Parentage → child attached to the FAM of the parents' union when both
 *   parents share one (or `unionId` points at it); otherwise a single-parent
 *   FAM is synthesized so no lineage is lost. Non-biological kinds surface as
 *   the FAMC pedigree linkage (`2 PEDI adopted` / `foster`); kinds GEDCOM
 *   cannot express (step/guardian) keep the link with a NOTE.
 */

export interface GedcomPerson {
  id: string;
  displayName: string;
  sex?: string | null; // MALE | FEMALE | UNKNOWN
  birthDate?: Date | string | null;
  birthDatePrecision?: string | null;
  birthPlace?: string | null;
  deathDate?: Date | string | null;
  deathDatePrecision?: string | null;
  vitalStatus?: string | null; // LIVING | DECEASED | UNKNOWN
}

export interface GedcomParentage {
  parentId: string;
  childId: string;
  kind?: string | null; // BIOLOGICAL | ADOPTIVE | STEP | FOSTER | GUARDIAN
  unionId?: string | null;
}

export interface GedcomUnion {
  id: string;
  partnerAId: string;
  partnerBId?: string | null;
  status?: string | null; // ACTIVE | DIVORCED | WIDOWED | SEPARATED | ANNULLED | UNKNOWN
  startDate?: Date | string | null;
  endDate?: Date | string | null;
}

export interface GedcomBurial {
  personId: string;
  burialDate?: Date | string | null;
  burialDatePrecision?: string | null;
  /** Sudah disaring pemanggil: lokasi PRIVAT tidak pernah masuk ke sini. */
  place?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface GedcomInput {
  persons: GedcomPerson[];
  parentages: GedcomParentage[];
  unions: GedcomUnion[];
  burials?: GedcomBurial[];
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function gedcomDate(value: Date | string | null | undefined, precision?: string | null): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const day = d.getUTCDate();
  const mon = MONTHS[d.getUTCMonth()];
  const year = d.getUTCFullYear();
  switch (precision) {
    case 'YEAR':
      return `${year}`;
    case 'MONTH':
      return `${mon} ${year}`;
    case 'ABOUT':
      return `ABT ${day} ${mon} ${year}`;
    case 'BEFORE':
      return `BEF ${day} ${mon} ${year}`;
    case 'AFTER':
      return `AFT ${day} ${mon} ${year}`;
    case 'UNKNOWN':
    case null:
    case undefined:
      return `${day} ${mon} ${year}`;
    default:
      return `${day} ${mon} ${year}`;
  }
}

/** GEDCOM 5.5.1: LATI/LONG berawalan arah (N/S, E/W) diikuti derajat desimal. */
function gedcomLat(v: number): string {
  return `${v >= 0 ? 'N' : 'S'}${Math.abs(v)}`;
}
function gedcomLong(v: number): string {
  return `${v >= 0 ? 'E' : 'W'}${Math.abs(v)}`;
}

function sanitize(value: string): string {
  // GEDCOM lines are limited in practice; strip newlines and @ markers.
  return value.replace(/[\r\n]+/g, ' ').replace(/@/g, '').trim();
}

function gedcomName(displayName: string): string {
  const clean = sanitize(displayName);
  // Indonesian names rarely split cleanly; keep the full name as given name.
  return clean.includes('/') ? clean.replace(/\//g, '') : clean;
}

function pedigreeOf(kind?: string | null): string | null {
  switch (kind) {
    case 'ADOPTIVE':
      return 'adopted';
    case 'FOSTER':
    case 'GUARDIAN':
      return 'foster';
    default:
      return null;
  }
}

export function exportGedcom(input: GedcomInput): string {
  const lines: string[] = [];
  const push = (level: number, tag: string, value?: string | null, xref?: string) => {
    const head = xref ? `${level} ${xref} ${tag}` : `${level} ${tag}`;
    lines.push(value != null && value !== '' ? `${head} ${value}` : head);
  };

  // Assign xrefs deterministically (input order).
  const indiXref = new Map<string, string>();
  input.persons.forEach((p, i) => indiXref.set(p.id, `@I${i + 1}@`));
  const famXref = new Map<string, string>();
  input.unions.forEach((u, i) => famXref.set(u.id, `@F${i + 1}@`));

  // Group parentages by child.
  const parentagesByChild = new Map<string, GedcomParentage[]>();
  for (const pg of input.parentages) {
    if (!indiXref.has(pg.parentId) || !indiXref.has(pg.childId)) continue;
    const list = parentagesByChild.get(pg.childId) ?? [];
    list.push(pg);
    parentagesByChild.set(pg.childId, list);
  }

  // Synthesize extra FAMs for parent groups that do not line up with a union,
  // so every parentage survives the round trip. Key: sorted parent ids.
  const unionKey = (u: GedcomUnion) => [u.partnerAId, u.partnerBId].filter(Boolean).sort().join('|');
  const famByKey = new Map<string, string>();
  for (const u of input.unions) famByKey.set(unionKey(u), famXref.get(u.id)!);
  const extraFams = new Map<string, { xref: string; parentIds: string[] }>();
  let extraCount = input.unions.length;
  const famForParents = (parentIds: string[], unionId?: string | null): string => {
    if (unionId && famXref.has(unionId)) return famXref.get(unionId)!;
    const key = [...parentIds].sort().join('|');
    const existing = famByKey.get(key);
    if (existing) return existing;
    const extra = extraFams.get(key);
    if (extra) return extra.xref;
    extraCount += 1;
    const xref = `@F${extraCount}@`;
    extraFams.set(key, { xref, parentIds });
    return xref;
  };

  // Decide each child's family + pedigree.
  interface ChildLink {
    fam: string;
    pedi: string | null;
    note: string | null;
  }
  const childLinks = new Map<string, ChildLink>();
  for (const [childId, pgs] of parentagesByChild) {
    // Prefer the group of biological/adoptive parents; fall back to whatever exists.
    const ordered = [...pgs].sort((a, b) => (a.kind === 'BIOLOGICAL' ? -1 : 0) - (b.kind === 'BIOLOGICAL' ? -1 : 0));
    const primary = ordered[0];
    const sameUnion = ordered.filter((pg) => pg.unionId && pg.unionId === primary.unionId);
    const group = sameUnion.length > 1 ? sameUnion : ordered.filter((pg) => !pg.unionId || pg.unionId === primary.unionId);
    const parentIds = [...new Set(group.map((pg) => pg.parentId))];
    const fam = famForParents(parentIds, primary.unionId);
    const nonBio = group.find((pg) => pedigreeOf(pg.kind));
    const step = group.some((pg) => pg.kind === 'STEP' || pg.kind === 'GUARDIAN');
    childLinks.set(childId, {
      fam,
      pedi: nonBio ? pedigreeOf(nonBio.kind) : null,
      note: step && !nonBio ? 'Non-biological parentage (step/guardian) in source data' : null,
    });
  }

  // ---- Header ----
  push(0, 'HEAD');
  push(1, 'SOUR', 'Digsan');
  push(2, 'NAME', 'Digsan Family Tree');
  push(1, 'GEDC');
  push(2, 'VERS', '5.5.1');
  push(2, 'FORM', 'LINEAGE-LINKED');
  push(1, 'CHAR', 'UTF-8');

  // ---- Individuals ----
  const famsOf = new Map<string, Set<string>>(); // personId -> fams where partner
  const registerPartner = (personId: string | null | undefined, fam: string) => {
    if (!personId || !indiXref.has(personId)) return;
    const set = famsOf.get(personId) ?? new Set<string>();
    set.add(fam);
    famsOf.set(personId, set);
  };
  for (const u of input.unions) {
    const fam = famXref.get(u.id)!;
    registerPartner(u.partnerAId, fam);
    registerPartner(u.partnerBId, fam);
  }
  for (const extra of extraFams.values()) {
    for (const pid of extra.parentIds) registerPartner(pid, extra.xref);
  }

  const burialByPerson = new Map((input.burials ?? []).map((b) => [b.personId, b]));

  for (const p of input.persons) {
    const xref = indiXref.get(p.id)!;
    push(0, 'INDI', null, xref);
    push(1, 'NAME', gedcomName(p.displayName));
    push(1, 'SEX', p.sex === 'MALE' ? 'M' : p.sex === 'FEMALE' ? 'F' : 'U');
    const birth = gedcomDate(p.birthDate, p.birthDatePrecision);
    if (birth || p.birthPlace) {
      push(1, 'BIRT');
      if (birth) push(2, 'DATE', birth);
      if (p.birthPlace) push(2, 'PLAC', sanitize(p.birthPlace));
    }
    const death = gedcomDate(p.deathDate, p.deathDatePrecision);
    if (death || p.vitalStatus === 'DECEASED') {
      push(1, 'DEAT');
      if (death) push(2, 'DATE', death);
    }
    // PS-13 — persemayaman: 1 BURI / 2 DATE / 2 PLAC / 3 MAP / 4 LATI / 4 LONG.
    const burial = burialByPerson.get(p.id);
    if (burial) {
      const bdate = gedcomDate(burial.burialDate, burial.burialDatePrecision);
      push(1, 'BURI');
      if (bdate) push(2, 'DATE', bdate);
      if (burial.place) push(2, 'PLAC', sanitize(burial.place));
      if (burial.latitude != null && burial.longitude != null) {
        push(3, 'MAP');
        push(4, 'LATI', gedcomLat(burial.latitude));
        push(4, 'LONG', gedcomLong(burial.longitude));
      }
    }
    for (const fam of famsOf.get(p.id) ?? []) push(1, 'FAMS', fam);
    const childLink = childLinks.get(p.id);
    if (childLink) {
      push(1, 'FAMC', childLink.fam);
      if (childLink.pedi) push(2, 'PEDI', childLink.pedi);
      if (childLink.note) push(2, 'NOTE', childLink.note);
    }
  }

  // ---- Families ----
  const writeFam = (
    xref: string,
    partnerIds: (string | null | undefined)[],
    opts: { status?: string | null; startDate?: Date | string | null; endDate?: Date | string | null; synthetic?: boolean },
  ) => {
    push(0, 'FAM', null, xref);
    const present = partnerIds.filter((pid): pid is string => !!pid && indiXref.has(pid));
    const sexOf = (pid: string) => input.persons.find((p) => p.id === pid)?.sex;
    const husband = present.find((pid) => sexOf(pid) === 'MALE') ?? (present.length === 1 ? present[0] : undefined);
    const wife = present.find((pid) => sexOf(pid) === 'FEMALE') ?? present.find((pid) => pid !== husband);
    if (husband) push(1, 'HUSB', indiXref.get(husband)!);
    if (wife && wife !== husband) push(1, 'WIFE', indiXref.get(wife)!);
    // Children attached to this family.
    for (const [childId, link] of childLinks) {
      if (link.fam === xref) push(1, 'CHIL', indiXref.get(childId)!);
    }
    const start = gedcomDate(opts.startDate, null);
    const end = gedcomDate(opts.endDate, null);
    const divorced = opts.status === 'DIVORCED' || opts.status === 'ANNULLED';
    if (!opts.synthetic && (!divorced || start)) {
      push(1, 'MARR');
      if (start) push(2, 'DATE', start);
    }
    if (divorced) {
      push(1, 'DIV');
      if (end) push(2, 'DATE', end);
    }
    if (opts.synthetic) push(1, 'NOTE', 'Single-parent or non-union parentage in source data');
  };

  for (const u of input.unions) {
    writeFam(famXref.get(u.id)!, [u.partnerAId, u.partnerBId], {
      status: u.status,
      startDate: u.startDate,
      endDate: u.endDate,
    });
  }
  for (const extra of extraFams.values()) {
    writeFam(extra.xref, extra.parentIds, { synthetic: true });
  }

  push(0, 'TRLR');
  return lines.join('\n') + '\n';
}
