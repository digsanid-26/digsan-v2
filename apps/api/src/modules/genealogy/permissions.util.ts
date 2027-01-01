/**
 * F2-01 — the authority matrix (docs/tasklist-perbaikan.md §3.3) as ONE pure
 * function. Every place that decides "may this user change this person?"
 * asks `decide()` instead of re-implementing role checks.
 *
 * Outcomes:
 *  - DIRECT   : may change it now (audited)
 *  - PROPOSAL : may suggest a change; someone with DIRECT must approve
 *  - DENY     : not allowed
 */

export type Decision = 'DIRECT' | 'PROPOSAL' | 'DENY';

export type Action =
  | 'person.edit'            // profile fields (name, dates, photo, …)
  | 'person.manageStewards'  // appoint/remove co-stewards (wali bersama)
  | 'merge.decide'           // approve/reject merging this person with another
  | 'relation.confirm'       // confirm a relationship touching this person
  | 'burial.edit'            // write burial/resting-place data (PS-02)
  | 'burial.qr'              // activate/regenerate/download the burial QR code (PS-02)
  | 'burial.moderate';       // approve/reject memorial guestbook entries (PS-19)

export type StewardRoleT = 'OWNER' | 'PRIMARY' | 'CO_STEWARD' | 'GUARDIAN';

export interface Actor {
  userId: string;
  roles: string[];
}

export interface PersonContext {
  personId: string;
  /** Account that claimed this person, if any. */
  accountUserId: string | null;
  /** Status of that account (ACTIVE, EARLY_ACCESS, …). */
  accountStatus: string | null;
  /** Who created the early-access account (its guardian). */
  accountCreatedById: string | null;
  vitalStatus: 'LIVING' | 'DECEASED' | 'UNKNOWN';
  mergedIntoId: string | null;
  stewards: { userId: string; role: StewardRoleT }[];
  /** The actor holds a GRANTED guardian consent from this person's account. */
  actorHasConsent: boolean;
  /** The person lies within the actor's family neighbourhood. */
  inActorFamily: boolean;
  /** Placeholder profiles have no burial (PS-02). */
  isPlaceholder?: boolean;
  /** Kinship code of the deceased TO the actor (PARENT/CHILD/PARTNER/SIBLING_FULL/…), null when unrelated. */
  kinshipToActor?: string | null;
}

export interface PermissionResult {
  decision: Decision;
  reason: string;
}

const ADMIN = ['admin', 'super_admin'];
const allow = (reason: string): PermissionResult => ({ decision: 'DIRECT', reason });
const propose = (reason: string): PermissionResult => ({ decision: 'PROPOSAL', reason });
const deny = (reason: string): PermissionResult => ({ decision: 'DENY', reason });

export function decide(actor: Actor, action: Action, p: PersonContext): PermissionResult {
  if (p.mergedIntoId) return deny('Data ini sudah digabung ke orang lain');
  const isAdmin = actor.roles.some((r) => ADMIN.includes(r));
  const stewardRole = p.stewards.find((s) => s.userId === actor.userId)?.role ?? null;
  const isSelf = !!p.accountUserId && p.accountUserId === actor.userId;
  const hasActiveAccount = !!p.accountUserId && p.accountStatus !== 'EARLY_ACCESS';
  const isGuardianOfEarlyAccess = p.accountStatus === 'EARLY_ACCESS' && p.accountCreatedById === actor.userId;

  switch (action) {
    case 'person.edit': {
      if (isSelf) return allow('Data diri sendiri');
      if (hasActiveAccount) {
        // A person with an active account owns their profile.
        if (p.actorHasConsent) return allow('Izin wali dari pemilik akun');
        if (isAdmin) return allow('Admin platform');
        return p.inActorFamily ? propose('Pemilik akun yang menyetujui perubahan') : deny('Bukan anggota keluarga');
      }
      if (isGuardianOfEarlyAccess) return allow('Wali akun early access');
      if (p.accountUserId) {
        // Early-access account managed by someone else.
        if (isAdmin) return allow('Admin platform');
        return p.inActorFamily ? propose('Wali akun early access yang menyetujui') : deny('Bukan anggota keluarga');
      }
      // No account: stewards manage it (for the deceased, every steward).
      if (stewardRole) return allow(p.vitalStatus === 'DECEASED' ? 'Pengelola almarhum/almarhumah' : 'Pengelola data');
      if (isAdmin) return allow('Admin platform');
      return p.inActorFamily ? propose('Pengelola data yang menyetujui perubahan') : deny('Bukan anggota keluarga');
    }

    case 'person.manageStewards': {
      if (isSelf) return allow('Data diri sendiri');
      if (hasActiveAccount) return isAdmin ? allow('Admin platform') : deny('Hanya pemilik akun');
      if (isGuardianOfEarlyAccess) return allow('Wali akun early access');
      if (stewardRole === 'PRIMARY' || stewardRole === 'OWNER' || stewardRole === 'GUARDIAN') return allow('Pengelola utama');
      return isAdmin ? allow('Admin platform') : deny('Hanya pengelola utama');
    }

    case 'merge.decide':
    case 'relation.confirm': {
      if (isSelf) return allow('Data diri sendiri');
      if (hasActiveAccount) return deny('Hanya pemilik akun');
      if (isGuardianOfEarlyAccess) return allow('Wali akun early access');
      if (stewardRole) return allow('Pengelola data');
      return deny('Bukan pengelola orang ini');
    }

    case 'burial.edit':
    case 'burial.qr':
    case 'burial.moderate': {
      // PS-02 — resting-place data belongs to the deceased's closest circle.
      if (p.vitalStatus !== 'DECEASED') return deny('Persemayaman hanya untuk orang yang sudah wafat');
      if (p.isPlaceholder) return deny('Profil pengganti tidak memiliki persemayaman');
      const closest = ['PARTNER', 'CHILD', 'PARENT', 'SIBLING_FULL'];
      const direct =
        !!stewardRole || isGuardianOfEarlyAccess ||
        (!!p.kinshipToActor && closest.includes(p.kinshipToActor));
      if (direct) return allow(stewardRole ? 'Pengelola almarhum/almarhumah' : isGuardianOfEarlyAccess ? 'Wali akun early access' : 'Kerabat terdekat almarhum/almarhumah');
      if (action === 'burial.qr' || action === 'burial.moderate') return deny('Hanya pengelola dan kerabat terdekat');
      // burial.edit: other connected relatives may propose.
      if (p.kinshipToActor || p.inActorFamily) return propose('Kerabat terdekat yang menyetujui perubahan');
      return deny('Bukan anggota keluarga');
    }
  }
}

/**
 * Who must approve a decision on a person: the account itself, the
 * early-access guardian, or (no account) every steward.
 */
export function approversFor(p: PersonContext): string[] {
  if (p.accountUserId && p.accountStatus !== 'EARLY_ACCESS') return [p.accountUserId];
  if (p.accountUserId && p.accountCreatedById) return [p.accountCreatedById];
  return [...new Set(p.stewards.map((s) => s.userId))];
}
