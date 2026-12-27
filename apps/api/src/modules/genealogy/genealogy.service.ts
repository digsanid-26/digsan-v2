import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { GraphRepository } from './graph.repository';
import { checkGraph, relationOf, relationsOf, type Kinship, type ParentageKindT } from './graph-rules.util';
import { nameSimilarity } from './merge-rules.util';
import { exportGedcom } from './gedcom.util';

/** How far around the user's own Person suggestions (and links) may reach. */
const SCOPE_UP = 4;
const SCOPE_DOWN = 3;

/** Relation a layout slot of the owner's tree is expected to have to the owner. */
function expectedRelation(nodeId: string | undefined): ((k: Kinship, sex: string) => boolean) | null {
  if (!nodeId) return null;
  if (nodeId === 'parent-0') return (k, sex) => k.code === 'PARENT' && sex !== 'FEMALE';
  if (nodeId === 'parent-1') return (k, sex) => k.code === 'PARENT' && sex !== 'MALE';
  if (/^parent-\d+$/.test(nodeId)) return (k) => k.code === 'PARENT';
  if (/^spouse-\d+$/.test(nodeId)) return (k) => k.code === 'PARTNER';
  if (/^child-\d+$/.test(nodeId)) return (k) => k.code === 'CHILD';
  if (/^(older|younger)-\d+$/.test(nodeId)) return (k) => k.code.startsWith('SIBLING_');
  if (/^gpP-\d+$/.test(nodeId)) return (k) => k.code === 'GRANDPARENT' && k.side !== 'IBU';
  if (/^gpM-\d+$/.test(nodeId)) return (k) => k.code === 'GRANDPARENT' && k.side !== 'AYAH';
  if (/^uncleP[oy]-\d+$/.test(nodeId)) return (k) => k.code === 'PARENT_SIBLING' && k.side !== 'IBU';
  if (/^uncleM[oy]-\d+$/.test(nodeId)) return (k) => k.code === 'PARENT_SIBLING' && k.side !== 'AYAH';
  return null;
}

const MODES: Record<string, ParentageKindT[]> = {
  nasab: ['BIOLOGICAL'],
  hukum: ['BIOLOGICAL', 'ADOPTIVE'],
  sosial: ['BIOLOGICAL', 'ADOPTIVE', 'STEP', 'FOSTER', 'GUARDIAN'],
};

/** Read side of the canonical genealogy graph (Fase 1: read-only, ego = current user). */
@Injectable()
export class GenealogyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: GraphRepository,
  ) {}

  private async egoOf(userId: string) {
    const ego = await this.prisma.person.findUnique({ where: { userId }, select: { id: true } });
    if (!ego) throw new NotFoundException('Data silsilah Anda belum tersedia di model graf');
    return ego.id;
  }

  /** Family view around the current user, with each person's relation label. */
  async myView(userId: string, up = 3, down = 2, mode = 'hukum') {
    const egoId = await this.egoOf(userId);
    const kinds = MODES[mode] ?? MODES.hukum;
    const ids = await this.graph.neighborhood(egoId, Math.min(Math.max(up, 0), 10), Math.min(Math.max(down, 0), 10));
    const g = await this.graph.loadGraph(ids);
    const persons = await this.prisma.person.findMany({
      where: { id: { in: ids } },
      select: { id: true, displayName: true, sex: true, vitalStatus: true, photo: true, isPlaceholder: true, userId: true, privacy: true },
    });
    return {
      egoId,
      mode: MODES[mode] ? mode : 'hukum',
      persons: persons.map(({ userId: uid, ...p }) => ({
        ...p,
        hasAccount: !!uid,
        relation: relationOf(g, egoId, p.id, kinds),
      })),
      parentages: g.parentages,
      unions: g.unions,
    };
  }

  /** "Who is this person to me?" */
  async relationToMe(userId: string, otherId: string, mode = 'hukum') {
    const egoId = await this.egoOf(userId);
    const other = await this.prisma.person.findUnique({ where: { id: otherId }, select: { id: true, displayName: true } });
    if (!other) throw new NotFoundException('Orang tidak ditemukan');
    const g = await this.graph.loadGraph(await this.graph.relationSubgraphIds(egoId, otherId));
    const all = relationsOf(g, egoId, otherId, MODES[mode] ?? MODES.hukum);
    if (!all.length) throw new NotFoundException('Belum ditemukan hubungan keluarga dengan orang ini');
    // F5-12 — every applicable relation (collapsed pedigrees: "sepupu sekaligus ipar").
    return { egoId, person: other, relation: all[0], relations: all };
  }

  /** Persons a user may refer to from their own tree: their family neighbourhood. */
  async scopeOf(userId: string): Promise<Set<string>> {
    const ego = await this.prisma.person.findUnique({ where: { userId }, select: { id: true } });
    if (!ego) return new Set();
    return new Set(await this.graph.neighborhood(ego.id, SCOPE_UP, SCOPE_DOWN));
  }

  /**
   * F2-05 — "search before create". People already recorded in the user's
   * family (by anyone) who match the typed name and/or the slot being filled,
   * so the user links to them instead of drawing a duplicate.
   *
   * With an empty query and a known slot (e.g. `parent-0`) it lists the people
   * the graph already knows in that role ("your father, drawn by Adi").
   */
  async suggest(userId: string, q: string | undefined, nodeId: string | undefined) {
    const ego = await this.prisma.person.findUnique({ where: { userId }, select: { id: true } });
    if (!ego) return [];
    const query = (q ?? '').trim();
    const expect = expectedRelation(nodeId);
    if (query.length < 3 && !expect) return [];

    const ids = [...(await this.scopeOf(userId))].filter((id) => id !== ego.id);
    if (!ids.length) return [];

    // People already used by another circle of the user's own tree are not offered again.
    const ownTree = await this.prisma.familyTree.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    const used = new Set(
      ownTree
        ? (await this.prisma.legacyNodeMap.findMany({ where: { treeId: ownTree.id, nodeKey: { not: nodeId ?? '' } }, select: { personId: true } })).map((m) => m.personId)
        : [],
    );

    const g = await this.graph.loadGraph([ego.id, ...ids]);
    const persons = await this.prisma.person.findMany({
      where: { id: { in: ids }, mergedIntoId: null, isPlaceholder: false },
      select: {
        id: true, displayName: true, sex: true, photo: true, vitalStatus: true, userId: true,
        names: { select: { value: true } },
        legacyNodes: { select: { tree: { select: { userId: true, user: { select: { name: true } } } } } },
      },
    });

    const out = [];
    for (const p of persons) {
      if (used.has(p.id)) continue;
      const relation = relationOf(g, ego.id, p.id);
      const roleMatch = !!(expect && relation && expect(relation, p.sex));
      const sim = query.length >= 3 ? Math.max(nameSimilarity(query, p.displayName), ...p.names.map((n) => nameSimilarity(query, n.value))) : 0;
      if (query.length >= 3 ? sim < 0.6 && !(roleMatch && sim >= 0.4) : !roleMatch) continue;
      const drawnBy = [...new Set(p.legacyNodes.filter((n) => n.tree.userId !== userId).map((n) => n.tree.user?.name).filter(Boolean))];
      out.push({
        personId: p.id,
        displayName: p.displayName,
        sex: p.sex,
        photo: p.photo,
        alive: p.vitalStatus !== 'DECEASED',
        hasAccount: !!p.userId,
        // Accounts are linked through a confirmation request, so the client needs the id.
        accountUserId: p.userId ?? null,
        relation: relation?.label ?? null,
        roleMatch,
        drawnBy,
        score: Math.round(((roleMatch ? 0.5 : 0) + 0.5 * sim) * 100) / 100,
      });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 6);
  }

  /**
   * People without an account that the user manages (steward of), with their
   * stewards, plus family members with an account who could be appointed as
   * co-steward ("wali bersama").
   */
  async stewardships(userId: string) {
    const ego = await this.prisma.person.findUnique({ where: { userId }, select: { id: true, privacy: true } });
    const managed = await this.prisma.person.findMany({
      where: { stewards: { some: { userId } }, userId: null, mergedIntoId: null, isPlaceholder: false },
      select: {
        id: true, displayName: true, photo: true, vitalStatus: true, privacy: true,
        stewards: { select: { userId: true, role: true } },
      },
      orderBy: { displayName: 'asc' },
    });
    const scope = ego ? [...(await this.scopeOf(userId))] : [];
    const g = ego ? await this.graph.loadGraph([ego.id, ...scope]) : null;
    const relationTo = (id: string) => (ego && g ? relationOf(g, ego.id, id)?.label ?? null : null);

    const accounts = await this.prisma.person.findMany({
      where: { id: { in: scope }, userId: { not: null }, NOT: { userId } },
      select: { id: true, userId: true, user: { select: { name: true } } },
    });
    const names = new Map(
      (await this.prisma.user.findMany({
        where: { id: { in: [...new Set(managed.flatMap((p) => p.stewards.map((s) => s.userId)))] } }, select: { id: true, name: true },
      })).map((u) => [u.id, u.name]),
    );
    return {
      me: ego ? { personId: ego.id, privacy: ego.privacy } : null,
      persons: managed.map((p) => ({
        id: p.id, displayName: p.displayName, photo: p.photo, deceased: p.vitalStatus === 'DECEASED', privacy: p.privacy,
        relation: relationTo(p.id),
        myRole: p.stewards.find((s) => s.userId === userId)?.role ?? null,
        stewards: p.stewards.map((s) => ({ userId: s.userId, name: names.get(s.userId) ?? null, role: s.role })),
      })),
      familyAccounts: accounts.map((a) => ({ userId: a.userId!, name: a.user?.name ?? null, relation: relationTo(a.id) })),
    };
  }

  /** F4-05 — export the user's family scope as a GEDCOM 5.5.1 file. */
  async exportGedcom(userId: string): Promise<string> {
    const ego = await this.prisma.person.findUnique({ where: { userId }, select: { id: true } });
    if (!ego) throw new NotFoundException('Data silsilah Anda belum tersedia di model graf');
    const ids = [...(await this.scopeOf(userId))];
    if (!ids.includes(ego.id)) ids.push(ego.id);
    const [persons, parentages, unions] = await Promise.all([
      this.prisma.person.findMany({
        where: { id: { in: ids }, mergedIntoId: null },
        select: {
          id: true, displayName: true, sex: true,
          birthDate: true, birthDatePrecision: true, birthPlace: true,
          deathDate: true, deathDatePrecision: true, vitalStatus: true,
        },
      }),
      this.prisma.parentage.findMany({
        where: { parentId: { in: ids }, childId: { in: ids } },
        select: { parentId: true, childId: true, kind: true, unionId: true },
      }),
      this.prisma.union.findMany({
        where: { partnerAId: { in: ids } },
        select: { id: true, partnerAId: true, partnerBId: true, status: true, startDate: true, endDate: true },
      }),
    ]);
    // PS-13 — makam dalam scope. Lokasi PRIVAT tidak diekspor sama sekali
    // (tanpa PLAC/MAP); yang lain mengekspor koordinat bila keluarga mencatatnya.
    const burialRows = await this.prisma.burial.findMany({
      where: { personId: { in: ids } },
      select: { personId: true, burialDate: true, burialDatePrecision: true, cemeteryName: true, region: true, latitude: true, longitude: true, locationVisibility: true },
    });
    const burials = burialRows.map((b) => {
      const priv = b.locationVisibility === 'PRIVATE';
      return {
        personId: b.personId,
        burialDate: b.burialDate,
        burialDatePrecision: b.burialDatePrecision,
        place: priv ? null : [b.cemeteryName, b.region].filter(Boolean).join(', ') || null,
        latitude: priv || b.latitude == null ? null : Number(b.latitude),
        longitude: priv || b.longitude == null ? null : Number(b.longitude),
      };
    });
    return exportGedcom({ persons, parentages, unions, burials });
  }

  /**
   * F4-06 — reconciliation metrics: open duplicates, stale proposals,
   * disputed relations, and graph invariants in one snapshot. Designed to be
   * cheap enough for a daily job (or an admin dashboard) — counts only.
   */
  async reconciliationMetrics() {
    const now = new Date();
    const [openMergeCandidates, staleProposals, disputedParentages, disputedUnions, hangingTombstones, placeholderPersons] = await Promise.all([
      this.prisma.mergeCandidate.count({ where: { status: 'OPEN' } }),
      this.prisma.changeProposal.count({ where: { status: 'PENDING', expiresAt: { lt: now } } }),
      this.prisma.parentage.count({ where: { status: 'DISPUTED' } }),
      this.prisma.union.count({ where: { confirmStatus: 'DISPUTED' } }),
      // Tombstoned persons that still have a user account or stewards attached.
      this.prisma.person.count({ where: { mergedIntoId: { not: null }, OR: [{ userId: { not: null } }, { stewards: { some: {} } }] } }),
      this.prisma.person.count({ where: { isPlaceholder: true, mergedIntoId: null } }),
    ]);
    const issues = checkGraph(await this.graph.loadAll());
    const invariants: Record<string, number> = {};
    for (const i of issues) invariants[i.code] = (invariants[i.code] ?? 0) + 1;
    return {
      at: now.toISOString(),
      openMergeCandidates,
      staleProposals,
      disputed: { parentages: disputedParentages, unions: disputedUnions },
      hangingTombstones,
      placeholderPersons,
      invariants,
    };
  }

  /** Admin: invariant check over the whole graph (F1-07). */
  async check() {
    const issues = checkGraph(await this.graph.loadAll());
    const counts: Record<string, number> = {};
    for (const i of issues) counts[i.code] = (counts[i.code] ?? 0) + 1;
    return { counts, issues: issues.slice(0, 200) };
  }
}
