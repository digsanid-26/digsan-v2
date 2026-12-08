/**
 * F5-09 — pure evidence rules (unit-tested, no DB).
 *
 * Evidence supports claims and dispute resolution. Visibility:
 *  - PRIVATE (default): uploader, stewards/accounts of the target person, admins
 *  - FAMILY: additionally anyone in the target person's family scope
 *  - PUBLIC: anyone who may view the target at all
 * Sensitive documents (akta, putusan pengadilan) must stay PRIVATE — the default.
 */

export const EVIDENCE_KINDS = ['DOCUMENT', 'PHOTO', 'ORAL', 'DNA_SUMMARY', 'OTHER'] as const;
export const EVIDENCE_TARGETS = ['PERSON', 'PARENTAGE', 'UNION', 'DISPUTE'] as const;
export const EVIDENCE_VISIBILITIES = ['PRIVATE', 'FAMILY', 'PUBLIC'] as const;

export interface EvidenceLike {
  visibility: string;
  uploadedById: string;
}

export interface EvidenceViewer {
  userId: string;
  isAdmin: boolean;
  /** Steward of (or the account behind) the evidence's target person. */
  isSteward: boolean;
  /** Inside the target person's family scope (sosial neighbourhood). */
  isFamily: boolean;
}

/** May this viewer see this piece of evidence at all? */
export function evidenceVisible(e: EvidenceLike, v: EvidenceViewer): boolean {
  if (v.isAdmin || e.uploadedById === v.userId) return true;
  switch (e.visibility) {
    case 'PUBLIC':
      return true;
    case 'FAMILY':
      return v.isFamily || v.isSteward;
    default: // PRIVATE — the safe default for akta/putusan/dna
      return v.isSteward;
  }
}

/** Validate a new evidence record; returns an error message or null. */
export function evidenceInputError(input: { targetType?: string; kind?: string; visibility?: string; fileUrl?: string | null; note?: string | null }): string | null {
  if (!input.targetType || !(EVIDENCE_TARGETS as readonly string[]).includes(input.targetType)) return 'Jenis target bukti tidak dikenal';
  if (!input.kind || !(EVIDENCE_KINDS as readonly string[]).includes(input.kind)) return 'Jenis bukti tidak dikenal';
  if (input.visibility && !(EVIDENCE_VISIBILITIES as readonly string[]).includes(input.visibility)) return 'Visibilitas tidak dikenal';
  if (!input.fileUrl && !(input.note ?? '').trim()) return 'Bukti perlu berkas atau catatan';
  return null;
}
