import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import {
  isHouseholdNode,
  releaseAccountFromNode,
  stripIdentityFields,
  type LayoutMembers,
} from './tree-layout.util';
import { TreeAccessService } from './tree-access.service';

const ADMIN_ROLES = ['admin', 'super_admin'];
const isAdmin = (roles?: string[]) => !!roles?.some((r) => ADMIN_ROLES.includes(r));

/** Legacy Family Node membership (FamilyNodeMember + sharedFamilySlug) and tree identity. Superseded by FamilyUnit for public pages (F3-01); removed in F3-05. */
@Injectable()
export class FamilyNodeService {
  private readonly logger = new Logger(FamilyNodeService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationService,
    private access: TreeAccessService,
  ) {}

  /**
   * Auto-detect the CORE family of a tree — the head, their spouse(s) and their
   * children — from the config-driven layout JSON used by /tree.
   *
   * These are the "anggota tetap" of the Family Node: they always belong to the
   * node and therefore share its single public family page. They are derived
   * (not stored) so the Family Node stays in sync with /tree automatically.
   */
  private deriveCoreMembers(tree: any, ownerName: string) {
    const config = (tree.layoutConfig as Record<string, any>) ?? {};
    const layout = (tree.layoutMembers as Record<string, any>) ?? {};
    const out: any[] = [];

    const push = (nodeId: string, fallbackName: string, familyRole: string, order: number) => {
      const m = layout[nodeId];
      const name = m?.name || fallbackName;
      if (!name) return;
      out.push({
        id: `layout:${nodeId}`,
        nodeId,
        treeId: tree.id,
        userId: m?.linkedUserId ?? null,
        name,
        gender: m?.gender || null,
        photo: m?.photo ?? null,
        email: m?.email || null,
        phone: m?.phone || null,
        familyRole,
        childOrder: order,
        accountStatus: m?.linkedUserId ? 'ACTIVE' : m?.earlyAccess ? 'EARLY_ACCESS' : 'PASSIVE',
        isCore: true,
        source: 'layout',
      });
    };

    // Head of the family (the tree owner)
    push('self', ownerName || 'Kepala Keluarga', 'Kepala Keluarga', 0);

    // Spouse(s)
    const spouseCount = Number(config.spouseCount ?? 0);
    for (let i = 0; i < spouseCount; i++) {
      push(`spouse-${i}`, spouseCount > 1 ? `Pasangan ${i + 1}` : 'Pasangan', 'Pasangan', 1);
    }

    // Children from the config counts
    const childCount = Number(config.childCount ?? 0);
    for (let i = 0; i < childCount; i++) {
      push(`child-${i}`, `Anak ${i + 1}`, 'Anak', 2 + i);
    }

    // Children added explicitly via the tree UI (recursive circles) that hang
    // directly off the head or their spouse — still part of the core family.
    const spouseIds = new Set(Array.from({ length: spouseCount }, (_, i) => `spouse-${i}`));
    for (const [nodeId, m] of Object.entries(layout)) {
      if (!m || m.group !== 'child') continue;
      if (/^child-\d+$/.test(nodeId)) continue; // already covered by the counts
      const parent = m.parentId;
      if (parent === 'self' || (parent && spouseIds.has(parent))) {
        push(nodeId, m.name || 'Anak', 'Anak', 2 + childCount + out.length);
      }
    }

    return out;
  }

  /** Get the Family Node profile (for the edit page). */
  async getFamilyNode(id: string, userId: string, roles?: string[]) {
    const tree = await this.access.ensureTreeOwner(id, userId, roles);

    // Household members (non-head FamilyNodeMember of another anchor) see that
    // anchor's family node read-only — only the head edits it. Being linked as
    // a parent/sibling in someone's tree does NOT make it your family node.
    const config = (tree.layoutConfig as any) ?? {};
    let canEdit = true;
    let sourceTree = tree;

    const anchor = await this.getAnchorFor(tree.userId);
    if (anchor && anchor.treeId !== tree.id && !(await this.isFamilyNodeHead(tree.userId))) {
      const anchorTree = await this.prisma.familyTree.findUnique({ where: { id: anchor.treeId } });
      if (anchorTree) {
        sourceTree = anchorTree;
        canEdit = isAdmin(roles);
      }
    } else if (config.sharedFamilySlug && config.sharedFamilySlug !== tree.slug) {
      // Legacy marker (pre-FamilyNodeMember data).
      const inviterTree = await this.prisma.familyTree.findFirst({ where: { slug: config.sharedFamilySlug } });
      if (inviterTree && inviterTree.id !== tree.id) {
        sourceTree = inviterTree;
        canEdit = isAdmin(roles);
      }
    }

    const stored = await this.prisma.familyMember.findMany({
      where: { treeId: sourceTree.id },
      orderBy: [{ childOrder: 'asc' }, { createdAt: 'asc' }],
    });

    // Auto-detect the core family (suami/istri/anak-anak) from the layout JSON
    // so the Family Node lists them without any manual grouping step.
    const owner = await this.prisma.user.findUnique({
      where: { id: sourceTree.userId },
      select: { name: true },
    });
    const core = this.deriveCoreMembers(sourceTree, owner?.name || '');

    // Merge: stored FamilyMember rows win over derived ones for the same person
    // (matched on linked account, else on a normalised name).
    const key = (m: any) => (m.userId ? `u:${m.userId}` : `n:${(m.name || '').trim().toLowerCase()}`);
    const seen = new Set(stored.map(key));
    const members = [
      ...stored.map((m) => ({ ...m, isCore: false, source: 'record' })),
      ...core.filter((m) => !seen.has(key(m))),
    ];

    return {
      id: sourceTree.id,
      name: sourceTree.name,
      slug: sourceTree.slug,
      description: sourceTree.description,
      isPublic: sourceTree.isPublic,
      coverImage: sourceTree.coverImage,
      familyImage: sourceTree.familyImage,
      familyBio: sourceTree.familyBio,
      marriageDate: sourceTree.marriageDate,
      marriageStatus: sourceTree.marriageStatus,
      headName: sourceTree.headName,
      config: sourceTree.layoutConfig ?? null,
      layoutMembers: sourceTree.layoutMembers ?? null,
      members,
      canEdit,
    };
  }

  // ─── LAYOUT (config-driven explorer sync) ───────────────────

  /**
   * Whether the tree's owner belongs to ANOTHER household as a non-head member
   * (e.g. a wife whose family page is her husband's). Such a user may not edit
   * family-node profile data on their personal tree; only the head may.
   */
  async isHouseholdMemberElsewhere(tree: { id: string; userId: string; slug: string | null; layoutConfig: any }) {
    const anchor = await this.getAnchorFor(tree.userId);
    if (anchor && anchor.treeId !== tree.id) return !(await this.isFamilyNodeHead(tree.userId));
    const shared = tree.layoutConfig?.sharedFamilySlug as string | undefined;
    if (!shared || shared === tree.slug) return false;
    const other = await this.prisma.familyTree.findFirst({ where: { slug: shared }, select: { id: true } });
    return !!other && other.id !== tree.id;
  }

  // ─── FAMILY NODE MEMBERSHIP (one family = one slug) ─────────

  /**
   * The Family Node a user belongs to, if any — i.e. the anchor tree that owns
   * the shared public slug. Returns null for standalone tree owners.
   */
  async getAnchorFor(userId: string) {
    return this.prisma.familyNodeMember
      .findUnique({
        where: { userId },
        include: { tree: { select: { id: true, slug: true, userId: true } } },
      })
      .catch((err) => {
        this.logger.error(`Failed to resolve family node membership for ${userId}: ${err}`);
        return null;
      });
  }

  /**
   * Whether a user is the head of a Family Node that other people belong to.
   *
   * Such a user owns a live public family page. They must never be demoted
   * into somebody else's node, because that retires the slug the whole
   * household depends on.
   */
  private async isFamilyNodeHead(userId: string): Promise<boolean> {
    const ownedTrees = await this.prisma.familyTree.findMany({
      where: { userId },
      select: { id: true },
    });
    if (ownedTrees.length === 0) return false;
    const ownedIds = ownedTrees.map((t) => t.id);

    const dependents = await this.prisma.familyNodeMember.count({
      where: { treeId: { in: ownedIds }, userId: { not: userId } },
    });
    return dependents > 0;
  }

  /**
   * Record that a user belongs to a Family Node, and retire any competing slug
   * on their personal tree so the household keeps exactly one public page.
   *
   * A user who already heads a Family Node with other members is left untouched:
   * pulling them in would wipe the slug their own household publishes on.
   */
  async joinFamilyNode(treeId: string, userId: string, nodeId: string, role = 'member'): Promise<boolean> {
    // Joining your own anchor tree is a no-op reshuffle; allow it.
    const ownsTarget = await this.prisma.familyTree.findFirst({
      where: { id: treeId, userId },
      select: { id: true },
    });

    if (!ownsTarget && (await this.isFamilyNodeHead(userId))) {
      this.logger.warn(
        `Refusing to join user ${userId} into family node ${treeId}: they already head a family node with members`,
      );
      return false;
    }

    // Never silently move someone out of another household: that household's
    // head linked them first, so a second linker must not "steal" them.
    const current = await this.prisma.familyNodeMember.findUnique({ where: { userId } });
    if (current && current.treeId !== treeId && !current.isHead && !ownsTarget) {
      this.logger.warn(
        `Refusing to move user ${userId} from family node ${current.treeId} to ${treeId}: already a member elsewhere`,
      );
      return false;
    }

    await this.prisma.familyNodeMember.upsert({
      where: { userId },
      update: { treeId, nodeId, role, isHead: !!ownsTarget },
      create: { treeId, userId, nodeId, role, isHead: !!ownsTarget },
    });

    // F3-01 — the joiner's own slug is no longer retired: their FamilyUnit
    // either is the couple's page (slug kept as alias) or their own household.

    this.logger.log(`User ${userId} joined family node ${treeId} as "${nodeId}"`);
    return true;
  }

  /**
   * F2-08 — leave the household page you belong to (you stay drawn in that
   * tree). Your own tree gets its own family page back, and the head is told.
   */
  async leaveFamilyNode(userId: string) {
    const membership = await this.getAnchorFor(userId);
    if (!membership || membership.isHead || membership.tree.userId === userId) {
      throw new BadRequestException('Anda tidak sedang bergabung di halaman keluarga orang lain');
    }
    await this.prisma.familyNodeMember.deleteMany({ where: { userId, treeId: membership.treeId, isHead: false } });
    const slug = await this.restoreOwnPage(userId, membership.tree.slug);
    const who = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    this.notifications.create({
      userId: membership.tree.userId, type: 'SYSTEM' as any, title: 'Anggota keluar dari halaman keluarga',
      message: `${who?.name ?? 'Seorang anggota'} keluar dari halaman keluarga Anda. Ia tetap tercatat di silsilah Anda.`,
      data: { kind: 'FAMILY_NODE_LEFT', treeId: membership.treeId },
    }).catch((err) => this.logger.warn(`notify head failed: ${err}`));
    this.logger.log(`User ${userId} left family node ${membership.treeId}`);
    return { slug };
  }

  /**
   * Give a user's own tree its own family page again after leaving (or being
   * removed from) another household: drop the legacy marker that pointed at
   * that household and mint/keep their slug.
   */
  async restoreOwnPage(userId: string, formerAnchorSlug: string | null): Promise<string | null> {
    let own = await this.prisma.familyTree.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' } });
    if (!own) return null;
    const cfg = (own.layoutConfig as Record<string, any>) ?? {};
    if (cfg.sharedFamilySlug && (!formerAnchorSlug || cfg.sharedFamilySlug === formerAnchorSlug)) {
      own = await this.prisma.familyTree.update({ where: { id: own.id }, data: { layoutConfig: { ...cfg, sharedFamilySlug: null } } });
    }
    return (await this.ensureIdentity(own)).slug;
  }

  /** F2-08 — circles in other people's trees that are tied to my account. */
  async myLinks(userId: string) {
    const rows = await this.prisma.$queryRaw<{ treeId: string; treeName: string; slug: string | null; ownerName: string | null; nodeId: string; nodeName: string | null; pending: boolean }[]>`
      SELECT t.id AS "treeId", t.name AS "treeName", t.slug, u.name AS "ownerName", e.key AS "nodeId",
             e.value->>'name' AS "nodeName",
             (COALESCE(e.value->>'linkedUserId', '') <> ${userId} AND COALESCE(e.value->>'claimedByUserId', '') <> ${userId}) AS "pending"
      FROM family_trees t
      JOIN users u ON u.id = t.user_id
      CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(t.layout_members) = 'object' THEN t.layout_members ELSE '{}'::jsonb END) e
      WHERE t.user_id <> ${userId}
        AND jsonb_typeof(e.value) = 'object'
        AND (e.value->>'linkedUserId' = ${userId} OR e.value->>'claimedByUserId' = ${userId} OR e.value->>'pendingLinkUserId' = ${userId})
      ORDER BY t.name`;
    const anchor = await this.getAnchorFor(userId);
    return rows.map((r) => ({ ...r, householdMember: !!anchor && !anchor.isHead && anchor.treeId === r.treeId }));
  }

  /**
   * F2-08 — "Ini bukan saya lagi": release my account from a circle in
   * someone else's tree. The circle stays as a person without account (so
   * their tree keeps its shape); I leave that household page if I was in it,
   * get my own page back, and the tree owner is told. The graph follows on
   * the next sync: the circle becomes its own Person and every relation that
   * tree drew to my account is retracted.
   */
  async releaseMyLink(userId: string, treeId: string, nodeId: string) {
    const tree = await this.prisma.familyTree.findUnique({ where: { id: treeId }, select: { id: true, userId: true, slug: true } });
    if (!tree) throw new NotFoundException('Pohon keluarga tidak ditemukan');
    if (tree.userId === userId) throw new BadRequestException('Ini pohon Anda sendiri');

    await this.access.updateLayoutAtomically(treeId, (_t, layout) => {
      const released = releaseAccountFromNode(layout[nodeId], userId);
      if (!released) throw new NotFoundException('Lingkaran ini tidak terhubung dengan akun Anda');
      return { ...layout, [nodeId]: released };
    });
    await this.prisma.nodeLinkRequest.updateMany({
      where: { treeId, nodeId, targetUserId: userId, status: 'PENDING' },
      data: { status: 'CANCELLED', respondedAt: new Date() },
    });
    const wasMember = (await this.prisma.familyNodeMember.deleteMany({ where: { userId, treeId, isHead: false } })).count > 0;
    const slug = wasMember ? await this.restoreOwnPage(userId, tree.slug) : null;

    const who = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    this.notifications.create({
      userId: tree.userId, type: 'SYSTEM' as any, title: 'Tautan akun dilepas',
      message: `${who?.name ?? 'Seorang anggota'} melepas akunnya dari lingkaran di silsilah Anda. Lingkaran itu tetap ada tanpa akun.`,
      data: { kind: 'LINK_RELEASED', treeId, nodeId },
    }).catch((err) => this.logger.warn(`notify owner failed: ${err}`));
    return { treeId, nodeId, leftHousehold: wasMember, slug };
  }

  /**
   * The set of node ids a member owns inside a shared layout: their own circle
   * plus everything descending from it. Spouse links are treated as
   * co-ownership, so a child whose ``parentId`` points to the partner is
   * included in the other parent's slice as well. Grown iteratively so
   * arbitrarily deep descendant chains are covered.
   */
  private collectOwnSlice(layout: Record<string, any>, rootNodeId: string): Set<string> {
    // Build a bidirectional spouse map so we can treat a partner's children
    // as our own.
    const spouseOf = new Map<string, string>();
    for (const [id, m] of Object.entries(layout)) {
      const sp = m?.spouseId;
      if (sp && typeof sp === 'string') {
        spouseOf.set(id, sp);
        spouseOf.set(sp, id);
      }
    }

    const own = new Set<string>([rootNodeId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const [id, m] of Object.entries(layout)) {
        if (own.has(id)) continue;
        const parent = m?.parentId;
        if (parent && (own.has(parent) || (spouseOf.has(parent) && own.has(spouseOf.get(parent)!)))) {
          own.add(id);
          grew = true;
        }
      }
    }
    return own;
  }

  /**
   * Targeted write-back.
   *
   * A Family Node member may edit their OWN slice of the shared layout — their
   * circle and its descendants — without being the head of the household. The
   * head keeps ownership of everything else, so a shared page stays coherent
   * while each person remains the author of their own branch.
   */
  async saveFamilyNodeSlice(userId: string, patch: Record<string, any>, roles?: string[]) {
    const anchor = await this.getAnchorFor(userId);
    if (!anchor) {
      throw new NotFoundException('Anda belum tergabung dalam Family Node manapun');
    }

    let isHead = false;
    const updated = await this.access.updateLayoutAtomically(anchor.treeId, (tree, layout) => {
      isHead = tree.userId === userId;
      const allowed = (isHead || isAdmin(roles)) ? null : this.collectOwnSlice(layout, anchor.nodeId);

      const rejected = allowed
        ? Object.keys(patch).filter((nodeId) => !allowed.has(nodeId))
        : [];
      if (rejected.length) {
        throw new ForbiddenException(
          `Anda hanya dapat mengubah bagian keluarga Anda sendiri. Ditolak: ${rejected.join(', ')}`,
        );
      }

      const next = { ...layout };
      for (const [nodeId, value] of Object.entries(patch)) {
        // Account links are never writable through a slice — only via approval flows.
        next[nodeId] = { ...next[nodeId], ...stripIdentityFields(value as Record<string, any>, next[nodeId]) };
      }
      return next;
    });

    this.logger.log(
      `User ${userId} wrote ${Object.keys(patch).length} node(s) into family node ${updated.id}`,
    );

    return {
      treeId: updated.id,
      slug: updated.slug,
      nodeId: anchor.nodeId,
      isHead,
      members: updated.layoutMembers,
    };
  }

  /**
   * One-off backfill: derive FamilyNodeMember rows from the pre-existing
   * `linkedUserId` links and legacy `sharedFamilySlug` markers, so households
   * that were already connected collapse onto a single public page.
   *
   * Precedence — a user linked into someone else's tree belongs THERE; only
   * users who are nobody's linked member become head of their own node.
   */
  async backfillFamilyNodeMembers(): Promise<{ linked: number; heads: number; slugsRetired: number }> {
    const trees = await this.prisma.familyTree.findMany({
      select: { id: true, slug: true, userId: true, layoutConfig: true, layoutMembers: true },
      orderBy: { createdAt: 'asc' },
    });
    const bySlug = new Map<string, { id: string; userId: string }>();
    for (const t of trees) if (t.slug) bySlug.set(t.slug, { id: t.id, userId: t.userId });

    const claimed = new Set<string>();
    let linked = 0;
    let heads = 0;
    let slugsRetired = 0;

    // Pass 1 — people linked into another person's HOUSEHOLD (spouse/children).
    // Parents, siblings etc. linked elsewhere keep their own household page.
    const householdNodeOf = (layout: LayoutMembers, uid: string) =>
      Object.entries(layout).find(([id, m]) => (m?.linkedUserId === uid || m?.claimedByUserId === uid) && isHouseholdNode(id, layout))?.[0];
    for (const t of trees) {
      const layout = (t.layoutMembers as LayoutMembers) ?? {};
      for (const [nodeId, m] of Object.entries(layout)) {
        const uid = m?.linkedUserId || m?.claimedByUserId;
        if (!uid || uid === t.userId || claimed.has(uid) || !isHouseholdNode(nodeId, layout)) continue;
        try {
          if (await this.joinFamilyNode(t.id, uid, nodeId, nodeId.startsWith('spouse') ? 'spouse' : 'member')) {
            claimed.add(uid);
            linked += 1;
          }
        } catch (err) {
          this.logger.error(`Backfill: failed to link ${uid} → tree ${t.id}: ${err}`);
        }
      }
    }

    // Pass 2 — legacy sharedFamilySlug markers, honoured only when the anchor
    // really has this user in its household (old code also set them for siblings).
    const byId = new Map(trees.map((t) => [t.id, t]));
    for (const t of trees) {
      if (claimed.has(t.userId)) continue;
      const shared = (t.layoutConfig as any)?.sharedFamilySlug as string | undefined;
      const anchor = shared ? bySlug.get(shared) : undefined;
      if (!anchor || anchor.id === t.id) continue;
      const nodeId = householdNodeOf((byId.get(anchor.id)?.layoutMembers as LayoutMembers) ?? {}, t.userId);
      if (!nodeId) continue;
      try {
        if (await this.joinFamilyNode(anchor.id, t.userId, nodeId, 'member')) {
          claimed.add(t.userId);
          if (t.slug) slugsRetired += 1;
          linked += 1;
        }
      } catch (err) {
        this.logger.error(`Backfill: failed legacy link ${t.userId} → tree ${anchor.id}: ${err}`);
      }
    }

    // Pass 3 — remaining tree owners become head of their own node.
    for (const t of trees) {
      if (claimed.has(t.userId)) continue;
      try {
        await this.prisma.familyNodeMember.upsert({
          where: { userId: t.userId },
          update: { treeId: t.id, nodeId: 'self', role: 'head', isHead: true },
          create: { treeId: t.id, userId: t.userId, nodeId: 'self', role: 'head', isHead: true },
        });
        claimed.add(t.userId);
        heads += 1;
      } catch (err) {
        this.logger.error(`Backfill: failed head membership for ${t.userId}: ${err}`);
      }
    }

    this.logger.log(`Backfill complete: ${linked} linked, ${heads} heads, ${slugsRetired} slugs retired`);
    return { linked, heads, slugsRetired };
  }

  /**
   * Ensure the tree has a slug (derived from the main family name) and the
   * owner has a username. Runs on write paths (layout save, sync, invitation).
   * With `write: false` it only resolves the identity — GET endpoints must
   * never mutate data.
   * Never throws — returns best-effort identity so layout operations stay stable.
   */
  async ensureIdentity(
    tree: { id: string; slug: string | null; name: string; userId: string; layoutConfig: any },
    opts: { write?: boolean } = {},
  ) {
    const write = opts.write !== false;
    if (!write) return this.resolveIdentity(tree);
    let slug = tree.slug;
    const familyName = (tree.layoutConfig?.mainFamilyName as string) || tree.name || 'keluarga';
    const desiredBase = familyName.endsWith('-fam') ? familyName : `${familyName}-fam`;
    const sharedFamilySlug = tree.layoutConfig?.sharedFamilySlug as string | undefined;

    // Membership wins over everything: if this user belongs to a Family Node
    // anchored on another tree, that anchor's slug is their public page and we
    // must never mint a second one.
    const anchor = await this.getAnchorFor(tree.userId);
    const anchoredElsewhere = !!anchor && anchor.treeId !== tree.id && !!anchor.tree?.slug;
    // A user who heads their own Family Node keeps their own page. Without this
    // guard a wrongly-recorded anchor would silently retire every slug they try
    // to set, so the family page could never be recreated.
    const headsOwnNode = anchoredElsewhere ? await this.isFamilyNodeHead(tree.userId) : false;

    if (anchoredElsewhere && headsOwnNode) {
      this.logger.warn(
        `Tree ${tree.id} owner ${tree.userId} heads their own family node but is anchored to ${anchor!.treeId}; dropping the stale anchor`,
      );
      await this.prisma.familyNodeMember
        .deleteMany({ where: { userId: tree.userId, treeId: anchor!.treeId } })
        .catch((err) => this.logger.error(`Failed to drop stale anchor for ${tree.userId}: ${err}`));

      // The legacy marker points at the other household's page — clear it so a
      // fresh slug is minted below instead of adopting theirs.
      if (sharedFamilySlug) {
        await this.prisma.familyTree
          .update({
            where: { id: tree.id },
            data: { layoutConfig: { ...(tree.layoutConfig ?? {}), sharedFamilySlug: null } as any },
          })
          .catch((err) => this.logger.error(`Failed to clear stale sharedFamilySlug on tree ${tree.id}: ${err}`));
      }
    }

    if (anchoredElsewhere && !headsOwnNode) {
      // F3-01 — the tree keeps its slug (it becomes an alias of the couple's FamilyUnit).
      slug = anchor!.tree!.slug;
    } else if (!slug) {
      if (sharedFamilySlug && !headsOwnNode) {
        // Legacy path for data created before FamilyNodeMember existed.
        slug = sharedFamilySlug;
      } else {
        // This is a standalone tree owner — create a unique slug.
        try {
          slug = await this.access.uniqueTreeSlug(desiredBase, tree.id);
          await this.prisma.familyTree.update({ where: { id: tree.id }, data: { slug } });
          this.logger.log(`Created slug "${slug}" for tree ${tree.id} (base: "${desiredBase}")`);
        } catch (err) {
          this.logger.error(`Failed to create slug for tree ${tree.id}: ${err}`);
          slug = null;
        }
      }
    }

    let owner: { name: string; username: string | null; avatar: string | null } | null = null;
    try {
      const ownerRow = await this.prisma.user.findUnique({
        where: { id: tree.userId },
        select: { id: true, name: true, username: true, avatar: true },
      });
      let username = ownerRow?.username || null;
      if (ownerRow && !username) {
        username = await this.access.uniqueUsername(ownerRow.name, ownerRow.id);
        await this.prisma.user.update({ where: { id: ownerRow.id }, data: { username } });
        this.logger.log(`Created username "${username}" for user ${ownerRow.id}`);
      }
      owner = ownerRow ? { name: ownerRow.name, username, avatar: ownerRow.avatar } : null;
    } catch (err) {
      this.logger.error(`Failed to ensure username for tree ${tree.id}: ${err}`);
    }

    return { slug, owner };
  }

  /** Read-only counterpart of ensureIdentity: same resolution rules, no writes. */
  private async resolveIdentity(tree: { id: string; slug: string | null; userId: string; layoutConfig: any }) {
    const sharedFamilySlug = tree.layoutConfig?.sharedFamilySlug as string | undefined;
    const anchor = await this.getAnchorFor(tree.userId);
    const anchoredElsewhere = !!anchor && anchor.treeId !== tree.id && !!anchor.tree?.slug;
    const headsOwnNode = anchoredElsewhere ? await this.isFamilyNodeHead(tree.userId) : false;

    let slug = tree.slug;
    if (anchoredElsewhere && !headsOwnNode) slug = anchor!.tree!.slug;
    else if (!slug && sharedFamilySlug && !headsOwnNode) slug = sharedFamilySlug;

    const ownerRow = await this.prisma.user
      .findUnique({ where: { id: tree.userId }, select: { name: true, username: true, avatar: true } })
      .catch(() => null);
    const owner = ownerRow ? { name: ownerRow.name, username: ownerRow.username, avatar: ownerRow.avatar } : null;
    return { slug, owner };
  }

  /** Recover slugs for trees that had them wiped by the syncLinkedUser bug.
   *  Recreate slugs for trees with null slug. For trees with sharedFamilySlug,
   *  check if the shared slug still exists — if not, the sharedFamilySlug is
   *  stale (from the old syncLinkedUser bug) and is cleared before recovering.
   *  Returns count of recovered slugs. */
  async recoverSlugs(): Promise<{ recovered: number; details: { treeId: string; slug: string }[] }> {
    const trees = await this.prisma.familyTree.findMany({
      where: { slug: null },
    });
    const details: { treeId: string; slug: string }[] = [];
    for (const tree of trees) {
      // Never re-mint a slug for someone who belongs to another Family Node —
      // that is exactly how duplicate family pages were created.
      const anchor = await this.getAnchorFor(tree.userId);
      if (anchor && anchor.treeId !== tree.id) {
        // Unless they actually head their own node: an earlier bug could
        // demote a head into somebody else's node and wipe the slug their
        // household publishes on. Drop the bad anchor and recover.
        if (await this.isFamilyNodeHead(tree.userId)) {
          this.logger.log(
            `Dropping bad anchor ${anchor.treeId} for head ${tree.userId} and recovering slug for tree ${tree.id}`,
          );
          await this.prisma.familyNodeMember
            .deleteMany({ where: { userId: tree.userId, treeId: anchor.treeId } })
            .catch((err) => this.logger.error(`Failed to drop bad anchor for ${tree.userId}: ${err}`));
        } else {
          this.logger.log(`Skipping slug recovery for tree ${tree.id} (member of family node ${anchor.treeId})`);
          continue;
        }
      }

      const config = (tree.layoutConfig as any) ?? {};
      if (config.sharedFamilySlug) {
        // Check if the shared slug actually points to an existing tree.
        // If it does, this is a legitimate connected user — skip.
        // If it doesn't, the sharedFamilySlug is stale (from the old
        // syncLinkedUser bug that nulled the inviter's own slug) — clear it
        // and recover the slug.
        const inviter = await this.prisma.familyTree.findUnique({
          where: { slug: config.sharedFamilySlug },
          select: { id: true },
        }).catch(() => null);
        if (inviter) continue; // Legitimate connected user
        // Stale sharedFamilySlug — clear it
        this.logger.log(`Clearing stale sharedFamilySlug "${config.sharedFamilySlug}" from tree ${tree.id} (no tree has that slug)`);
        await this.prisma.familyTree.update({
          where: { id: tree.id },
          data: { layoutConfig: { ...config, sharedFamilySlug: null } as any },
        });
      }
      try {
        const familyName = config.mainFamilyName || tree.name || 'keluarga';
        const desiredBase = familyName.endsWith('-fam') ? familyName : `${familyName}-fam`;
        const slug = await this.access.uniqueTreeSlug(desiredBase, tree.id);
        await this.prisma.familyTree.update({ where: { id: tree.id }, data: { slug } });
        details.push({ treeId: tree.id, slug });
        this.logger.log(`Recovered slug "${slug}" for tree ${tree.id}`);
      } catch (err) {
        this.logger.error(`Failed to recover slug for tree ${tree.id}: ${err}`);
      }
    }
    return { recovered: details.length, details };
  }

  /**
   * Admin repair for data damaged by the old linking rules. Dry-run unless
   * `apply` is true; returns what was (or would be) changed.
   *
   * 1. `sharedFamilySlug` pointing at the tree's own household or at a slug
   *    that no longer exists → cleared.
   * 2. Non-head FamilyNodeMember rows whose circle in the anchor is NOT a
   *    household circle (parents, siblings… merged in by the old sync) or no
   *    longer links to that user → removed, and their legacy marker cleared.
   *    Their own slug can then be restored with POST /trees/recover-slugs.
   */
  async repairFamilyLinks(apply = false) {
    const report = {
      apply,
      clearedMarkers: [] as { treeId: string; sharedFamilySlug: string; reason: string }[],
      removedMemberships: [] as { userId: string; anchorTreeId: string; nodeId: string; reason: string }[],
    };

    const trees = await this.prisma.familyTree.findMany({
      select: { id: true, userId: true, slug: true, layoutConfig: true, layoutMembers: true },
    });
    const bySlug = new Map(trees.filter((t) => t.slug).map((t) => [t.slug!, t]));
    const byId = new Map(trees.map((t) => [t.id, t]));
    const markersToClear = new Map<string, string>();

    for (const t of trees) {
      const shared = (t.layoutConfig as any)?.sharedFamilySlug as string | undefined;
      if (!shared) continue;
      const target = bySlug.get(shared);
      const reason = !target ? 'slug tidak ada' : target.userId === t.userId ? 'menunjuk ke keluarga sendiri' : null;
      if (reason) {
        report.clearedMarkers.push({ treeId: t.id, sharedFamilySlug: shared, reason });
        markersToClear.set(t.id, reason);
      }
    }

    const memberships = await this.prisma.familyNodeMember.findMany({ where: { isHead: false } });
    for (const fm of memberships) {
      const anchor = byId.get(fm.treeId);
      if (!anchor || anchor.userId === fm.userId) continue;
      const layout = (anchor.layoutMembers as LayoutMembers) ?? {};
      const node = layout[fm.nodeId];
      const linksUser = node?.linkedUserId === fm.userId || node?.claimedByUserId === fm.userId;
      const reason = !linksUser
        ? 'lingkaran tidak lagi tertaut ke user ini'
        : !isHouseholdNode(fm.nodeId, layout)
          ? 'bukan anggota rumah tangga (orang tua/saudara/dll.)'
          : null;
      if (!reason) continue;
      report.removedMemberships.push({ userId: fm.userId, anchorTreeId: fm.treeId, nodeId: fm.nodeId, reason });
      for (const own of trees.filter((x) => x.userId === fm.userId)) {
        if ((own.layoutConfig as any)?.sharedFamilySlug && (own.layoutConfig as any).sharedFamilySlug === anchor.slug) {
          markersToClear.set(own.id, 'keanggotaan rumah tangga dihapus');
        }
      }
    }

    if (apply) {
      for (const fm of report.removedMemberships) {
        await this.prisma.familyNodeMember.deleteMany({ where: { userId: fm.userId, treeId: fm.anchorTreeId, isHead: false } });
      }
      for (const treeId of markersToClear.keys()) {
        const t = byId.get(treeId)!;
        await this.prisma.familyTree.update({
          where: { id: treeId },
          data: { layoutConfig: { ...((t.layoutConfig as any) ?? {}), sharedFamilySlug: null } as any },
        });
      }
      this.logger.log(
        `repairFamilyLinks applied: ${markersToClear.size} markers cleared, ${report.removedMemberships.length} memberships removed`,
      );
    }
    return report;
  }

  /**
   * Point the legacy `sharedFamilySlug` marker of real household members (rows
   * in FamilyNodeMember for this anchor) at the new slug. Parents, siblings and
   * anyone who heads their own household are never touched, and their family
   * name is never overwritten.
   */
  async propagateSlugToHousehold(anchorTreeId: string, headUserId: string, slug: string) {
    const memberships = await this.prisma.familyNodeMember.findMany({
      where: { treeId: anchorTreeId, userId: { not: headUserId } },
      select: { userId: true },
    });
    for (const { userId } of memberships) {
      try {
        if (await this.isFamilyNodeHead(userId)) continue;
        const own = await this.prisma.familyTree.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' } });
        if (!own || own.id === anchorTreeId) continue;
        const cfg = (own.layoutConfig as any) ?? {};
        await this.prisma.familyTree.update({
          where: { id: own.id },
          data: { layoutConfig: { ...cfg, sharedFamilySlug: slug } as any },
        });
      } catch (err) {
        this.logger.error(`Failed to propagate slug to household member ${userId}: ${err}`);
      }
    }
  }
}
