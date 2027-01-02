import { getTokens, saveTokens, clearAuth } from './auth';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export interface ConnectedFamily {
  familyName: string;
  slug: string;
  ownerId: string;
  ownerName: string;
}

/** Which shared Family Node the current user belongs to, and which circle is theirs. */
export interface FamilyNodeMembership {
  treeId: string;
  nodeId: string;
  role: string;
  slug: string | null;
  isHead: boolean;
}

export interface TreeLayout<C = unknown, M = unknown> {
  /** Null until the user saves their first layout (opening /tree creates nothing). */
  treeId: string | null;
  slug: string | null;
  owner: { name: string; username: string | null; avatar: string | null } | null;
  config: C | null;
  members: M | null;
  updatedAt: string | null;
  isTreeOwner?: boolean;
  connectedFamily?: ConnectedFamily | null;
  familyNode?: FamilyNodeMembership | null;
}

export interface SaveLayoutResult<C = unknown, M = unknown> extends TreeLayout<C, M> {
  /** New account links that now wait for the target's approval. */
  linkRequests?: { nodeId: string; targetUserId: string }[];
  /** Circles whose profile edits were reverted (active account, no consent). */
  protectedNodes?: string[];
}

export interface PersonSuggestion {
  personId: string;
  displayName: string;
  sex: 'MALE' | 'FEMALE' | 'UNKNOWN';
  photo: string | null;
  alive: boolean;
  hasAccount: boolean;
  accountUserId: string | null;
  /** How this person is related to the current user, e.g. "Ayah". */
  relation: string | null;
  /** True when the person already has the role of the circle being edited. */
  roleMatch: boolean;
  /** Other family members whose trees already contain this person. */
  drawnBy: string[];
  score: number;
}

export interface ChangeProposal {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'SUPERSEDED' | 'EXPIRED';
  person: { id: string; displayName: string; photo: string | null };
  /** { field: { from, to } } — fields: displayName, sex, vitalStatus, photo, birthDate, deathDate, birthPlace */
  changes: Record<string, { from: unknown; to: unknown }>;
  note: string | null;
  proposer: { id: string; name: string | null };
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
}

export interface MergeCandidatePerson {
  id: string;
  displayName: string;
  sex: 'MALE' | 'FEMALE' | 'UNKNOWN';
  isPlaceholder: boolean;
  photo: string | null;
  hasAccount: boolean;
  /** Owners of the trees in which this person is drawn. */
  drawnBy: string[];
}

export interface UnitViewPerson {
  id: string;
  displayName: string;
  sex: 'MALE' | 'FEMALE' | 'UNKNOWN';
  vitalStatus: string;
  photo: string | null;
  isPlaceholder: boolean;
  privacy: PersonPrivacy;
  private?: boolean;
  hasAccount: boolean;
  /** PS-14 — almarhum/ah yang memiliki data makam. */
  hasBurial?: boolean;
  /** Family viewers only: guardian-created account not yet activated. */
  earlyAccess?: boolean;
  /** For the profile page (/id/:username); null when hidden or without account. */
  username?: string | null;
  relation: { code: string; label: string; side?: string } | null;
  /** Slug of this person's own family page, if any. */
  unitSlug: string | null;
  /** Circle of this person in the page's tree (member card, claims), if drawn there. */
  nodeId?: string | null;
}

export interface UnitView {
  unit: { slug: string; name: string; redirectTo: string | null; members: string[] };
  egoId: string;
  viewerIsFamily: boolean;
  mode: 'nasab' | 'hukum' | 'sosial';
  persons: UnitViewPerson[];
  parentages: { parentId: string; childId: string; kind: string; certainty?: string; status?: string; birthOrder?: number | null; id?: string; unionId?: string | null }[];
  unions: { aId: string; bId: string | null; status?: string; id?: string }[];
}

// ─── Graph editor (F3-08b): /genealogy/me/editor ─────────────

export interface EditorPerson {
  id: string;
  displayName: string;
  sex: 'MALE' | 'FEMALE' | 'UNKNOWN';
  vitalStatus: string;
  photo: string | null;
  isPlaceholder: boolean;
  privacy: PersonPrivacy;
  birthDate: string | null;
  deathDate: string | null;
  birthPlace: string | null;
  /** F5-08 — how much of each date is meaningful (EXACT/MONTH/YEAR/CIRCA/BEFORE/AFTER/UNKNOWN). */
  birthDatePrecision?: string;
  deathDatePrecision?: string;
  hasAccount: boolean;
  isMe: boolean;
  /** PS-14 — orang wafat yang sudah memiliki data makam mendapat penanda di kanvas. */
  hasBurial?: boolean;
  /** F5-10 — recorded name variants (alias/nickname/married name), used by search & duplicate detection. */
  names?: { id: string; kind: string; value: string }[];
  /** DIRECT = edit applies at once, PROPOSAL = edit becomes a proposal, DENY = read-only. */
  edit: 'DIRECT' | 'PROPOSAL' | 'DENY';
  manage?: 'DIRECT' | 'PROPOSAL' | 'DENY';
  relation: { code: string; label: string } | null;
  relations?: { code: string; label: string }[];
}

export interface EditorParentage {
  id: string;
  parentId: string;
  childId: string;
  kind: string;
  certainty: string;
  /** Derived (F2-03): PROPOSED until the account it touches confirms. */
  status: string;
  unionId: string | null;
  birthOrder: number | null;
  /** Care-relation time range (F5-06): when the foster/guardianship started and ended. */
  startDate?: string | null;
  endDate?: string | null;
  /** Who of mine asserts it: 'direct' (written through the graph) and/or 'tree' (my legacy tree). */
  mine: string[];
}

export interface EditorUnion {
  id: string;
  aId: string;
  bId: string | null;
  kind: string;
  status: string;
  confirmStatus: string;
  mine: string[];
}

export interface GraphEditorData {
  egoId: string;
  persons: EditorPerson[];
  parentages: EditorParentage[];
  unions: EditorUnion[];
  positions: Record<string, { x: number; y: number }>;
  positionsUpdatedAt: string | null;
}

export interface AddRelativePayload {
  as: 'parent' | 'child' | 'partner' | 'sibling';
  of: string;
  personId?: string;
  username?: string;
  person?: {
    displayName?: string;
    sex?: 'MALE' | 'FEMALE';
    vitalStatus?: 'LIVING' | 'DECEASED' | 'UNKNOWN';
    photo?: string | null;
    birthDate?: string;
    deathDate?: string;
    birthPlace?: string;
  };
  kind?: string;
  otherParentId?: string;
  sharedParentIds?: string[];
  unionStatus?: 'ONGOING' | 'DIVORCED' | 'WIDOWED' | 'UNKNOWN';
  birthOrder?: number;
}

export interface AddRelativeResult {
  personId: string;
  placeholderParentId: string | null;
  relations: { kind: 'PARENTAGE' | 'UNION'; id: string }[];
  warnings: string[];
}

export interface RecentMerge {
  id: string;
  keep: { id: string; displayName: string };
  mergedName: string | null;
  mergedAt: string;
}

export interface MergeCandidate {
  id: string;
  score: number;
  reasons: string[];
  personA: MergeCandidatePerson | null;
  personB: MergeCandidatePerson | null;
  sharedChildren: string[];
  myDecision: boolean | null;
  approvalsNeeded: number;
  approvalsGiven: number;
}

export interface MyLink {
  treeId: string;
  treeName: string;
  slug: string | null;
  ownerName: string | null;
  nodeId: string;
  nodeName: string | null;
  /** Link request not answered yet. */
  pending: boolean;
  /** I belong to this tree's household page (Family Node). */
  householdMember: boolean;
}

export interface PendingRelation {
  kind: 'PARENTAGE' | 'UNION';
  id: string;
  /** e.g. "Bapak Slamet adalah ayah Anda" */
  description: string;
  proposedBy: string | null;
  createdAt: string;
}

export type PersonPrivacy = 'PUBLIC' | 'FAMILY' | 'PRIVATE';

export interface PersonDispute {
  id: string;
  field: string;
  fieldLabel: string;
  person: { id: string; displayName: string };
  createdAt: string;
  versions: { value: unknown; by: string | null; mine: boolean; at: string }[];
  /** RESOLVER = closest relative who decides; PARTY = can only concede to another version. */
  myRole: 'RESOLVER' | 'ADMIN' | 'PARTY';
}

export interface PersonHistoryEntry {
  at: string;
  kind: 'EDIT' | 'PROPOSAL' | 'MERGE' | 'STEWARD' | 'PRIVACY' | 'RELATION' | 'LINK';
  actor: string | null;
  text: string;
  source: string;
  adminOverride?: boolean;
}

export interface Stewardships {
  /** My own Person in the family graph (null before the graph knows me). */
  me: { personId: string; privacy: PersonPrivacy } | null;
  persons: {
    id: string;
    displayName: string;
    photo: string | null;
    deceased: boolean;
    privacy: PersonPrivacy;
    relation: string | null;
    myRole: 'OWNER' | 'PRIMARY' | 'CO_STEWARD' | 'GUARDIAN' | null;
    stewards: { userId: string; name: string | null; role: string }[];
  }[];
  familyAccounts: { userId: string; name: string | null; relation: string | null }[];
}

export interface IncomingLinkRequest {
  id: string;
  treeId: string;
  treeName: string;
  nodeId: string;
  nodeName: string;
  nodeRole: string | null;
  requester: { id: string; name: string; avatar: string | null } | null;
  createdAt: string;
}

let refreshingPromise: Promise<boolean> | null = null;

async function tryRefreshToken(): Promise<boolean> {
  if (refreshingPromise) return refreshingPromise;
  const tokens = getTokens();
  if (!tokens?.refreshToken) return false;
  refreshingPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });
      if (!res.ok) { clearAuth(); return false; }
      const body = await res.json().catch(() => ({}));
      const newTokens = (body as any).data ?? body;
      if (newTokens?.accessToken && newTokens?.refreshToken) {
        saveTokens({ accessToken: newTokens.accessToken, refreshToken: newTokens.refreshToken });
        return true;
      }
      clearAuth();
      return false;
    } catch {
      clearAuth();
      return false;
    } finally {
      refreshingPromise = null;
    }
  })();
  return refreshingPromise;
}

export async function authRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const tokens = getTokens();
  if (!tokens?.accessToken) {
    const err = new Error('Tidak terautentikasi') as Error & { status: number };
    err.status = 401;
    throw err;
  }
  const res = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.accessToken}`,
      ...options.headers,
    },
  });
  const body = await res.json().catch(() => ({}));

  // Auto-refresh on 401 and retry once
  if (res.status === 401) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      const newTokens = getTokens();
      const retryRes = await fetch(`${API_URL}${endpoint}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${newTokens!.accessToken}`,
          ...options.headers,
        },
      });
      const retryBody = await retryRes.json().catch(() => ({}));
      if (!retryRes.ok) {
        const err = new Error((retryBody as { message?: string }).message || `HTTP ${retryRes.status}`) as Error & { status: number };
        err.status = retryRes.status;
        throw err;
      }
      return ((retryBody as { data?: unknown }).data ?? retryBody) as T;
    }
    clearAuth();
  }

  if (!res.ok) {
    const err = new Error((body as { message?: string }).message || `HTTP ${res.status}`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  // ResponseInterceptor wraps responses as { statusCode, data, timestamp }.
  return ((body as { data?: unknown }).data ?? body) as T;
}

export type ConsentStatus = 'PENDING' | 'GRANTED' | 'REJECTED' | 'REVOKED';

export type NodeClaimStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface NodeClaimItem {
  id: string;
  treeId: string;
  treeName: string;
  treeSlug: string | null;
  nodeId: string;
  nodeName: string;
  nodeRole: string | null;
  nodeGender: string | null;
  status: NodeClaimStatus;
  note: string | null;
  createdAt: string;
  respondedAt: string | null;
  claimant?: {
    id: string;
    name: string;
    username: string | null;
    email: string;
    phone: string | null;
    avatar: string | null;
  };
}

export interface GuardianConsent {
  id: string;
  treeId: string;
  nodeId: string;
  requesterId: string;
  targetUserId: string | null;
  targetEmail: string | null;
  targetPhone: string | null;
  status: ConsentStatus;
  scope: string;
  note: string | null;
  createdAt: string;
  respondedAt: string | null;
}

export interface FamilyNodeMember {
  id: string;
  name: string;
  gender: string | null;
  photo: string | null;
  email: string | null;
  phone: string | null;
  familyRole: string | null;
  accountStatus: string | null;
  /** Auto-detected core family (head / spouse / children) — permanent member. */
  isCore?: boolean;
  /** 'layout' when derived from the /tree layout, 'record' when a stored row. */
  source?: 'layout' | 'record';
  /** Layout node id when derived from /tree. */
  nodeId?: string;
}

export interface FamilyNodeData {
  id: string;
  name: string;
  slug: string | null;
  description: string | null;
  isPublic: boolean;
  coverImage: string | null;
  familyImage: string | null;
  familyBio: string | null;
  marriageDate: string | null;
  marriageStatus: string | null;
  headName: string | null;
  config: unknown;
  layoutMembers: unknown;
  members: FamilyNodeMember[];
  /** False for connected users — read-only preview mode. */
  canEdit?: boolean;
}

export interface UpdateFamilyNodePayload {
  name: string;
  description: string;
  isPublic: boolean;
  coverImage: string;
  familyImage: string;
  familyBio: string;
  marriageDate: string;
  marriageStatus: 'ONGOING' | 'DIVORCED' | 'WIDOWED' | 'NONE';
  headName: string;
}

export const treeApi = {
  getLayout: <C = unknown, M = unknown>() =>
    authRequest<TreeLayout<C, M>>('/trees/layout'),

  saveLayout: <C = unknown, M = unknown>(payload: { config?: C; members?: M; baseUpdatedAt?: string | null }) =>
    authRequest<SaveLayoutResult<C, M>>('/trees/layout', {
      method: 'PUT',
      body: JSON.stringify({ ...payload, baseUpdatedAt: payload.baseUpdatedAt || undefined }),
    }),

  // ─── Genealogy graph: "sudah ada di silsilah?" (search before create) ─
  suggestPersons: (params: { q?: string; nodeId?: string }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.nodeId) qs.set('nodeId', params.nodeId);
    return authRequest<PersonSuggestion[]>(`/genealogy/me/suggest?${qs.toString()}`);
  },

  // ─── Genealogy graph: change proposals (F2-02) ───────────────
  getProposals: (box: 'incoming' | 'outgoing' = 'incoming') =>
    authRequest<ChangeProposal[]>(`/genealogy/proposals?box=${box}`),

  decideProposal: (proposalId: string, approve: boolean) =>
    authRequest<{ id: string; status: ChangeProposal['status'] }>(`/genealogy/proposals/${encodeURIComponent(proposalId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ approve }),
    }),

  withdrawProposal: (proposalId: string) =>
    authRequest<{ id: string; status: 'WITHDRAWN' }>(`/genealogy/proposals/${encodeURIComponent(proposalId)}`, { method: 'DELETE' }),

  // ─── Genealogy graph: duplicate persons (Fase 2) ─────────────
  getMergeCandidates: () =>
    authRequest<MergeCandidate[]>('/genealogy/merge-candidates'),

  decideMerge: (candidateId: string, approve: boolean) =>
    authRequest<{ id: string; status: 'OPEN' | 'REJECTED' | 'MERGED'; waitingFor?: number }>(`/genealogy/merge-candidates/${encodeURIComponent(candidateId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ approve }),
    }),

  // ─── Genealogy graph: family page view (F3-02) ──────────────
  getUnitView: (slug: string, opts: { up?: number; down?: number; mode?: 'nasab' | 'hukum' | 'sosial' | 'khi' } = {}) => {
    const q = new URLSearchParams(Object.entries(opts).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
    return authRequest<UnitView>(`/genealogy/units/${encodeURIComponent(slug)}/view${q.size ? `?${q}` : ''}`);
  },

  getRecentMerges: () =>
    authRequest<RecentMerge[]>('/genealogy/merges'),

  unmerge: (candidateId: string) =>
    authRequest<{ restoredPersonId: string; keepPersonId: string }>(`/genealogy/merge-candidates/${encodeURIComponent(candidateId)}/unmerge`, { method: 'POST' }),

  // ─── Genealogy graph: relation confirmation (F2-03) ──────────
  getPendingRelations: () =>
    authRequest<PendingRelation[]>('/genealogy/relations/pending'),

  decideRelation: (kind: PendingRelation['kind'], id: string, approve: boolean) =>
    authRequest<{ kind: string; id: string; status: 'PROPOSED' | 'CONFIRMED' | 'REJECTED' }>(
      `/genealogy/relations/${kind.toLowerCase()}/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ approve }) },
    ),

  // ─── Genealogy graph: co-stewards / wali bersama (F2-01) ────
  getStewardships: () =>
    authRequest<Stewardships>('/genealogy/me/stewardships'),

  addCoSteward: (personId: string, userId: string) =>
    authRequest<unknown>(`/genealogy/persons/${encodeURIComponent(personId)}/stewards`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  getDisputes: () =>
    authRequest<PersonDispute[]>('/genealogy/disputes'),

  resolveDispute: (disputeId: string, versionIndex: number) =>
    authRequest<{ id: string; status: 'RESOLVED'; value: unknown }>(`/genealogy/disputes/${encodeURIComponent(disputeId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ versionIndex }),
    }),

  getPersonHistory: (personId: string) =>
    authRequest<PersonHistoryEntry[]>(`/genealogy/persons/${encodeURIComponent(personId)}/history`),

  setPersonPrivacy: (personId: string, privacy: PersonPrivacy) =>
    authRequest<{ personId: string; privacy: PersonPrivacy }>(`/genealogy/persons/${encodeURIComponent(personId)}/privacy`, {
      method: 'PATCH',
      body: JSON.stringify({ privacy }),
    }),

  removeCoSteward: (personId: string, userId: string) =>
    authRequest<unknown>(`/genealogy/persons/${encodeURIComponent(personId)}/stewards/${encodeURIComponent(userId)}`, { method: 'DELETE' }),

  // ─── My account in other people's trees (F2-08) ─────────────
  getMyLinks: () =>
    authRequest<MyLink[]>('/trees/me/links'),

  releaseMyLink: (treeId: string, nodeId: string) =>
    authRequest<{ treeId: string; nodeId: string; leftHousehold: boolean; slug: string | null }>(
      `/trees/me/links/${encodeURIComponent(treeId)}/${encodeURIComponent(nodeId)}`,
      { method: 'DELETE' },
    ),

  // ─── Link requests ("Apakah ini Anda?" sent by a tree owner) ─
  getIncomingLinkRequests: () =>
    authRequest<IncomingLinkRequest[]>('/trees/link-requests/incoming'),

  respondLinkRequest: (requestId: string, approve: boolean) =>
    authRequest<{ id: string; status: 'APPROVED' | 'REJECTED' }>(`/trees/link-requests/${encodeURIComponent(requestId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ approve }),
    }),

  syncLinkedUser: (nodeId: string) =>
    authRequest<{ treeId: string; slug: string; nodeId: string; member: any; synced: any }>(`/trees/sync-linked-user/${nodeId}`, {
      method: 'POST',
    }),

  /** Admin: re-mint slugs for trees whose slug was wiped. */
  /** Write back only the caller's own slice of the shared Family Node layout. */
  saveFamilyNodeSlice: <M = unknown>(members: Record<string, unknown>) =>
    authRequest<{ treeId: string; slug: string | null; nodeId: string; isHead: boolean; members: M }>('/trees/family-node/slice', {
      method: 'PUT',
      body: JSON.stringify({ members }),
    }),

  leaveFamilyNode: () =>
    authRequest<{ message: string }>('/trees/family-node/membership', {
      method: 'DELETE',
    }),

  setSlug: (slug?: string) =>
    authRequest<{ slug: string; owner: { name: string; username: string | null; avatar: string | null } | null }>('/trees/slug', {
      method: 'PUT',
      body: JSON.stringify({ slug }),
    }),

  setSlugForTree: (treeId: string, slug?: string) =>
    authRequest<{ slug: string; owner: { name: string; username: string | null; avatar: string | null } | null }>(`/trees/${encodeURIComponent(treeId)}/slug`, {
      method: 'PUT',
      body: JSON.stringify({ slug }),
    }),

  // ─── Guardianship consent ───────────────────────────────────
  getConsents: () => authRequest<GuardianConsent[]>('/trees/consents'),

  getIncomingConsents: () =>
    authRequest<GuardianConsent[]>('/trees/consents/incoming'),

  requestConsent: (payload: {
    nodeId: string;
    targetUserId?: string;
    targetEmail?: string;
    targetPhone?: string;
    note?: string;
  }) =>
    authRequest<GuardianConsent>('/trees/consents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  respondConsent: (consentId: string, grant: boolean) =>
    authRequest<GuardianConsent>(`/trees/consents/${consentId}`, {
      method: 'PATCH',
      body: JSON.stringify({ grant }),
    }),

  revokeConsent: (consentId: string) =>
    authRequest<GuardianConsent>(`/trees/consents/${consentId}`, {
      method: 'DELETE',
    }),

  // ─── Email invitation ───────────────────────────────────────
  inviteByEmail: (payload: { email: string; nodeId?: string; message?: string }) =>
    authRequest<TreeInvitation>('/trees/invite', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // ─── Public-tree node claim ("Apakah ini Anda?") ────────────
  claimNode: (slug: string, nodeId: string) =>
    authRequest<{ claimId: string; status: string; message: string }>('/trees/claim', {
      method: 'POST',
      body: JSON.stringify({ slug, nodeId }),
    }),

  // ─── Super User: manage node claims ─────────────────────────
  getPendingClaims: () =>
    authRequest<NodeClaimItem[]>('/trees/super-user/claims'),

  respondToClaim: (claimId: string, approve: boolean) =>
    authRequest<{ claimId: string; status: string; message: string }>(`/trees/super-user/claims/${encodeURIComponent(claimId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ approve }),
    }),

  // ─── User: check own claim statuses ─────────────────────────
  getMyClaims: () =>
    authRequest<NodeClaimItem[]>('/trees/claims/me'),

  // ─── Super User: create early access for a layout node ──────
  createEarlyAccessForNode: (nodeId: string, email: string, password: string, phone?: string) =>
    authRequest<{ message: string; nodeId: string; user: { id: string; email: string; name: string; status: string } }>(`/trees/early-access/${encodeURIComponent(nodeId)}`, {
      method: 'POST',
      body: JSON.stringify({ email, password, phone }),
    }),

  // ─── Accept tree invitation ─────────────────────────────────
  acceptInvitation: (token: string) =>
    authRequest<{ message: string; member: unknown; treeId: string; slug: string }>(`/trees/invitations/${token}/accept`, {
      method: 'POST',
    }),

  // ─── Onboarding: request family connection ──────────────────
  requestFamilyConnection: (targetUserId: string, relationship: string, note?: string) =>
    authRequest<{ message: string; invitationId: string }>('/trees/connect-request', {
      method: 'POST',
      body: JSON.stringify({ targetUserId, relationship, note }),
    }),

  // ─── Onboarding: search users & families ────────────────────
  search: (q: string) =>
    authRequest<{
      users: { id: string; name: string; username: string | null; avatar: string | null; email: string; type: 'user' }[];
      families: { id: string; name: string; slug: string | null; userId: string; user: { id: string; name: string; avatar: string | null }; type: 'family' }[];
    }>(`/trees/search?q=${encodeURIComponent(q)}`),

  // ─── Onboarding: pending invitations ────────────────────────
  pendingInvitations: () =>
    authRequest<{
      id: string;
      token: string;
      message: string | null;
      createdAt: string;
      tree: { id: string; name: string; slug: string | null; user: { id: string; name: string; avatar: string | null } };
    }[]>(`/trees/invitations/pending`),

  // ─── Family Node profile ───────────────────────────────────
  getFamilyNode: (treeId: string) =>
    authRequest<FamilyNodeData>(`/trees/family-node/${encodeURIComponent(treeId)}`),

  updateFamilyNode: (treeId: string, payload: Partial<UpdateFamilyNodePayload>) =>
    authRequest<FamilyNodeData>(`/trees/${encodeURIComponent(treeId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};

export interface TreeInvitation {
  id: string;
  treeId: string;
  email: string | null;
  phone: string | null;
  nodeId: string | null;
  message: string | null;
  token: string;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'CANCELLED';
  expiresAt: string;
  createdAt: string;
}

// ─── Public (unauthenticated) family & profile pages ──────────

export interface PublicFamily<C = unknown, M = unknown> {
  slug: string | null;
  /** F3-01 — the requested slug is an alias; the family's page lives at this slug. */
  redirectTo?: string | null;
  /** The viewer counts as family of this page (sees contacts and private relatives). */
  viewerIsFamily?: boolean;
  /** Keluarga demo publik — semua data fiktif, terbuka tanpa login. */
  demo?: boolean;
  name: string;
  description: string | null;
  coverImage: string | null;
  familyImage: string | null;
  familyBio: string | null;
  marriageDate: string | null;
  marriageStatus: string | null;
  headName: string | null;
  config: C | null;
  members: M | null;
  owner: { name: string; username: string | null; avatar: string | null; bio: string | null } | null;
  updatedAt: string;
}

export interface PublicProfile {
  family: { slug: string | null; name: string };
  profile: {
    name: string;
    username: string | null;
    avatar: string | null;
    bio: string | null;
    isOwner: boolean;
    joinedAt: string;
    birthDate: string | null;
    birthPlace: string | null;
    education: string | null;
    occupation: string | null;
    hobbies: string | null;
  };
}

async function publicRequest<T>(endpoint: string, authToken?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
  const res = await fetch(`${API_URL}${endpoint}`, { headers });
  const body = await res.json().catch(() => ({}));

  // Auto-refresh on 401/403 if we sent an auth token (it may have expired)
  if ((res.status === 401 || res.status === 403) && authToken) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      const newTokens = getTokens();
      const retryRes = await fetch(`${API_URL}${endpoint}`, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${newTokens!.accessToken}`,
        },
      });
      const retryBody = await retryRes.json().catch(() => ({}));
      if (retryRes.ok) {
        return ((retryBody as { data?: unknown }).data ?? retryBody) as T;
      }
    }
  }

  if (!res.ok) {
    const err = new Error((body as { message?: string }).message || `HTTP ${res.status}`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  // ResponseInterceptor wraps responses as { statusCode, data, timestamp }.
  return ((body as { data?: unknown }).data ?? body) as T;
}

export const publicTreeApi = {
  getFamily: <C = unknown, M = unknown>(slug: string, token?: string, authToken?: string) =>
    publicRequest<PublicFamily<C, M>>(`/public/family/${encodeURIComponent(slug)}${token ? `?t=${token}` : ''}`, authToken),

  /** F3-03 — the family page drawn from the graph (login, or a share-link token). */
  getFamilyView: (slug: string, token?: string, authToken?: string, mode?: 'nasab' | 'hukum' | 'sosial' | 'khi') => {
    const q = new URLSearchParams();
    if (token) q.set('t', token);
    if (mode) q.set('mode', mode);
    return publicRequest<UnitView>(`/public/family/view/${encodeURIComponent(slug)}${q.size ? `?${q}` : ''}`, authToken);
  },

  getProfile: (slug: string, username: string, token?: string, authToken?: string) =>
    publicRequest<PublicProfile>(`/public/family/${encodeURIComponent(slug)}/${encodeURIComponent(username)}${token ? `?t=${token}` : ''}`, authToken),

  getProfileByUsername: (username: string, token?: string, authToken?: string) =>
    publicRequest<PublicProfile>(`/public/family/profile/${encodeURIComponent(username)}${token ? `?t=${token}` : ''}`, authToken),

  generatePublicLink: async (slug: string, username?: string) => {
    const tokens = getTokens();
    if (!tokens?.accessToken) throw new Error('Not authenticated');
    const res = await fetch(`${API_URL}/trees/public-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.accessToken}` },
      body: JSON.stringify({ slug, username }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body as { message?: string }).message || `HTTP ${res.status}`);
    return ((body as { data?: unknown }).data ?? body) as { token: string; expiresAt: string; slug: string; username: string | null };
  },
};

// ─── Pending node claim (across register/login redirect) ─────
// When an unauthenticated visitor confirms "Apakah ini Anda?" on a public
// family tree, we remember which node they want to claim, send them to
// register/login, then finish the claim once they have a session.

const PENDING_CLAIM_KEY = 'digsan_pending_claim';

export interface PendingClaim { slug: string; nodeId: string; /** Graph person when the claim started from the graph page (F3-08); legacy nodeId kept for the transition. */ personId?: string; }

export function savePendingClaim(claim: PendingClaim) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(PENDING_CLAIM_KEY, JSON.stringify(claim));
}

export function getPendingClaim(): PendingClaim | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(PENDING_CLAIM_KEY);
  return raw ? JSON.parse(raw) : null;
}

export function clearPendingClaim() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(PENDING_CLAIM_KEY);
}

// ─── Graph editor API (F3-08b) ───────────────────────────────

// ─── PS-01 — persemayaman ───────────────────────────────────

export interface BurialPhoto {
  id: string;
  url: string;
  kind: 'GRAVE' | 'HEADSTONE' | 'SURROUNDING';
  caption: string | null;
  sortOrder: number;
  isPrimary: boolean;
}

export interface Burial {
  id: string;
  personId: string;
  placeKind: string;
  cemeteryName: string | null;
  address: string | null;
  region: string | null;
  block: string | null;
  plotRow: string | null;
  plotNumber: string | null;
  directions: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  accuracyM: number | null;
  locationVisibility: 'PUBLIC' | 'FAMILY' | 'PRIVATE';
  burialDate: string | null;
  burialDatePrecision: string;
  showHijri: boolean;
  epitaph: string | null;
  prayerPreset: string | null;
  /** PS-17 — preferensi pengingat haul keluarga; null = tidak ada pengingat. */
  haulReminders?: { days?: number[]; annualMasehi?: boolean; annualHijri?: boolean } | null;
  showNasab: boolean;
  allowIndexing: boolean;
  publicCode: string | null;
  version: number;
  locationHidden?: boolean;
  photos: BurialPhoto[];
}

export interface BurialEditorData {
  person: { id: string; displayName: string; vitalStatus: string };
  burial: Burial | null;
  permission: {
    edit: { decision: 'DIRECT' | 'PROPOSAL' | 'DENY'; reason: string };
    qr: { decision: 'DIRECT' | 'PROPOSAL' | 'DENY'; reason: string };
  };
}

export interface BurialProposal {
  id: string;
  personId: string;
  proposerId: string;
  payload: Record<string, unknown>;
  note: string | null;
  status: string;
  createdAt: string;
}

export const graphApi = {
  getEditor: () =>
    authRequest<GraphEditorData>('/genealogy/me/editor'),

  addRelative: (payload: AddRelativePayload) =>
    authRequest<AddRelativeResult>('/genealogy/me/relatives', { method: 'POST', body: JSON.stringify(payload) }),

  updateRelation: (kind: 'PARENTAGE' | 'UNION', id: string, details: Record<string, unknown>) =>
    authRequest<{ updated: boolean }>(`/genealogy/relations/${kind.toLowerCase()}/${encodeURIComponent(id)}/details`, {
      method: 'PATCH',
      body: JSON.stringify(details),
    }),

  retractRelation: (kind: 'PARENTAGE' | 'UNION', id: string) =>
    authRequest<{ kind: string; id: string; removed: boolean }>(`/genealogy/relations/${kind.toLowerCase()}/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  deletePerson: (personId: string) =>
    authRequest<{ personId: string; deleted: boolean }>(`/genealogy/persons/${encodeURIComponent(personId)}`, { method: 'DELETE' }),

  savePositions: (positions: Record<string, { x: number; y: number }>, baseUpdatedAt?: string | null) =>
    authRequest<{ updatedAt: string }>('/genealogy/me/positions', {
      method: 'PUT',
      body: JSON.stringify({ positions, baseUpdatedAt: baseUpdatedAt || undefined }),
    }),

  addName: (personId: string, kind: string, value: string) =>
    authRequest<{ id: string }>(`/genealogy/persons/${encodeURIComponent(personId)}/names`, {
      method: 'POST',
      body: JSON.stringify({ kind, value }),
    }),

  listEvidence: (targetType: string, targetId: string) =>
    authRequest<{ id: string; kind: string; note: string | null; fileUrl: string | null; visibility: string; uploaderName: string; createdAt: string }[]>(
      `/genealogy/evidence/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`),
  addEvidence: (input: { targetType: string; targetId: string; kind: string; note?: string; fileUrl?: string; visibility?: string }) =>
    authRequest<{ id: string }>(`/genealogy/evidence`, { method: 'POST', body: JSON.stringify(input) }),
  removeEvidence: (id: string) =>
    authRequest<{ removed: boolean }>(`/genealogy/evidence/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  uploadEvidence: async (file: File): Promise<{ url: string }> => {
    const tokens = getTokens();
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${API_URL}/genealogy/evidence/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens?.accessToken ?? ''}` },
      body: fd,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((json as { message?: string }).message ?? 'Gagal mengunggah berkas');
    return ((json as { data?: { url: string } }).data ?? json) as { url: string };
  },
  removeName: (personId: string, nameId: string) =>
    authRequest<{ removed: boolean }>(`/genealogy/persons/${encodeURIComponent(personId)}/names/${encodeURIComponent(nameId)}`, { method: 'DELETE' }),

  // ─── PS-03/05 — persemayaman ────────────────────────────────

  getBurial: (personId: string) =>
    authRequest<BurialEditorData>(`/genealogy/persons/${encodeURIComponent(personId)}/burial`),

  putBurial: (personId: string, payload: Record<string, unknown>) =>
    authRequest<{ proposed?: boolean; proposalId?: string; burial?: Burial; conflicts?: Record<string, unknown> }>(
      `/genealogy/persons/${encodeURIComponent(personId)}/burial`, { method: 'PUT', body: JSON.stringify(payload) }),

  uploadBurialPhoto: async (personId: string, file: File, kind: string, caption?: string): Promise<BurialPhoto> => {
    const tokens = getTokens();
    const fd = new FormData();
    fd.append('file', file);
    fd.append('kind', kind);
    if (caption) fd.append('caption', caption);
    const res = await fetch(`${API_URL}/genealogy/persons/${encodeURIComponent(personId)}/burial/photos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens?.accessToken ?? ''}` },
      body: fd,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((json as { message?: string }).message ?? 'Gagal mengunggah foto');
    return ((json as { data?: BurialPhoto }).data ?? json) as BurialPhoto;
  },

  updateBurialPhoto: (photoId: string, patch: { caption?: string | null; kind?: string; sortOrder?: number; isPrimary?: boolean }) =>
    authRequest<BurialPhoto>(`/genealogy/burial-photos/${encodeURIComponent(photoId)}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  removeBurialPhoto: (photoId: string) =>
    authRequest<{ removed: boolean }>(`/genealogy/burial-photos/${encodeURIComponent(photoId)}`, { method: 'DELETE' }),

  burialProposals: (box: 'incoming' | 'outgoing') =>
    authRequest<BurialProposal[]>(`/genealogy/burial-proposals?box=${box}`),

  decideBurialProposal: (id: string, approve: boolean, note?: string) =>
    authRequest<{ status: string }>(`/genealogy/burial-proposals/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ approve, note }) }),

  // ─── PS-07/08 — kode & unduhan QR ───────────────────────────

  activateBurialCode: (personId: string) =>
    authRequest<{ code: string; previousRetired: boolean }>(`/genealogy/persons/${encodeURIComponent(personId)}/burial/code`, { method: 'POST' }),

  deactivateBurialCode: (personId: string) =>
    authRequest<{ deactivated: boolean }>(`/genealogy/persons/${encodeURIComponent(personId)}/burial/code`, { method: 'DELETE' }),

  markBurialQrInstalled: (personId: string) =>
    authRequest<{ installedAt: string }>(`/genealogy/persons/${encodeURIComponent(personId)}/burial/qr-installed`, { method: 'POST' }),

  /** Unduhan berkas (SVG/PNG/PDF) — fetch ber-token lalu simpan sebagai blob. */
  downloadBurialQr: async (personId: string, format: 'svg' | 'png' | 'pdf', size?: number): Promise<void> => {
    const tokens = getTokens();
    const q = `format=${format}${format === 'pdf' && size ? `&size=${size}` : ''}`;
    const res = await fetch(`${API_URL}/genealogy/persons/${encodeURIComponent(personId)}/burial/qr?${q}`, {
      headers: { Authorization: `Bearer ${tokens?.accessToken ?? ''}` },
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new Error((json as { message?: string }).message ?? 'Gagal mengunduh QR');
    }
    const blob = await res.blob();
    const name = res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? `qr.${format}`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },

  /** Applied at once with DIRECT authority, otherwise sent as a proposal. */
  changePerson: (personId: string, changes: Record<string, unknown>, note?: string) =>
    authRequest<{ applied?: boolean; proposalId?: string }>(`/genealogy/persons/${encodeURIComponent(personId)}/proposals`, {
      method: 'POST',
      body: JSON.stringify({ changes, note }),
    }),

  /** F4-05 — my family scope as a GEDCOM 5.5.1 file. */
  exportGedcom: () =>
    authRequest<{ gedcom: string; filename: string }>('/genealogy/me/export-gedcom'),

  /** Graph-native invite: ask someone by email/phone to claim this person. */
  invitePerson: (personId: string, payload: { email?: string; phone?: string; message?: string }) =>
    authRequest<{ inviteId: string; token: string; resent: boolean; expiresAt: string }>(`/genealogy/persons/${encodeURIComponent(personId)}/invite`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  myInvites: () =>
    authRequest<{ token: string; person: { id: string; displayName: string; photo: string | null }; inviterName: string | null; message: string | null; expiresAt: string }[]>('/genealogy/invites'),

  peekInvite: (token: string) =>
    authRequest<{ personName: string; inviterName: string | null; message: string | null; alreadyClaimed: boolean; email: string | null }>(`/genealogy/invites/${encodeURIComponent(token)}`),

  acceptInvite: (token: string) =>
    authRequest<{ status: 'OPEN' | 'MERGED'; message: string }>(`/genealogy/invites/${encodeURIComponent(token)}/accept`, { method: 'POST' }),

  /** Graph-native claim: "this person is me" — merge proposal decided by their stewards. */
  claimPerson: (personId: string) =>
    authRequest<{ id: string; status: 'OPEN' | 'MERGED' | 'REJECTED'; waitingFor?: number }>(`/genealogy/persons/${encodeURIComponent(personId)}/claim`, { method: 'POST' }),

  /** super_user only: login credentials for a person without an account. */
  createEarlyAccess: (personId: string, payload: { email: string; password: string; phone?: string }) =>
    authRequest<{ publicProfileUrl: string; user: { id: string; email: string; username: string } }>(`/genealogy/persons/${encodeURIComponent(personId)}/early-access`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
