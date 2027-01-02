import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../common/database/prisma.service';
import { GenealogyService } from '../genealogy/genealogy.service';
import { FamilyUnitService } from '../genealogy/family-unit.service';
import { filterMembersForViewer, filterProfileForViewer, religionForViewer, type NodePrivacy } from './public-privacy.util';
import { type LayoutMembers } from './tree-layout.util';
import { demoUserIds } from '../genealogy/demo-family.util';

/** Public family & profile pages (slug resolution via FamilyUnit, privacy filtering) and share-link tokens. */
@Injectable()
export class PublicPageService {
  constructor(
    private prisma: PrismaService,
    private genealogy: GenealogyService,
    private units: FamilyUnitService,
  ) {}

  // ─── PUBLIC FAMILY / PROFILE PAGES ──────────────────────────

  /** Public family page data resolved by tree slug. */
  /**
   * F2-09 — family of a page: its owner, anyone drawn in it, and relatives
   * in the owner's family graph (when the graph exists).
   */
  private async isFamilyViewer(tree: { userId: string; layoutMembers: unknown }, viewerId: string | null | undefined): Promise<boolean> {
    if (!viewerId) return false;
    if (viewerId === tree.userId) return true;
    const layout = (tree.layoutMembers as LayoutMembers) ?? {};
    if (Object.values(layout).some((m) => m?.linkedUserId === viewerId || m?.claimedByUserId === viewerId)) return true;
    const viewer = await this.prisma.person.findUnique({ where: { userId: viewerId }, select: { id: true } });
    return !!viewer && (await this.genealogy.scopeOf(tree.userId)).has(viewer.id);
  }

  /** F2-09 — privacy of each circle, from its canonical Person (graph). */
  private async nodePrivacy(treeId: string): Promise<Map<string, NodePrivacy>> {
    const maps = await this.prisma.legacyNodeMap.findMany({
      where: { treeId }, select: { nodeKey: true, person: { select: { privacy: true, vitalStatus: true } } },
    });
    return new Map(maps.map((m) => [m.nodeKey, { privacy: m.person.privacy, living: m.person.vitalStatus !== 'DECEASED' }]));
  }

  /**
   * F3-01 — a public slug names a FamilyUnit (or one of its aliases); the unit
   * is rendered from its legacy tree until the graph view (F3-02). Slugs that
   * are not a unit yet fall back to tree slugs (and the old "-fam" suffix).
   */
  private async resolveSlug(slug: string) {
    const include = { user: { select: { name: true, username: true, avatar: true, bio: true } } } as const;
    const resolved = await this.units.resolve(slug);
    if (resolved?.unit.treeId) {
      const tree = await this.prisma.familyTree.findUnique({ where: { id: resolved.unit.treeId }, include });
      if (tree) return { tree, unit: resolved.unit, redirectTo: resolved.redirectTo };
    }
    const tree = (await this.prisma.familyTree.findUnique({ where: { slug }, include }))
      ?? (slug.endsWith('-fam') ? null : await this.prisma.familyTree.findUnique({ where: { slug: `${slug}-fam` }, include }));
    // F3-08 — a unit made from direct graph writes has no tree; it is still the page.
    if (!tree && resolved) return { tree: null, unit: resolved.unit, redirectTo: resolved.redirectTo };
    return { tree, unit: null, redirectTo: null as string | null };
  }

  async treeBySlug(slug: string) {
    return (await this.resolveSlug(slug)).tree;
  }

  /**
   * Keluarga demo publik: SEMUA anggota unit dibuat oleh akun berperan
   * `demo_family`. Hanya unit seperti ini yang boleh dibaca tanpa login.
   */
  async isDemoSlug(slug: string): Promise<boolean> {
    const resolved = await this.units.resolve(slug);
    if (!resolved) return false;
    const { unit } = resolved;
    const union = unit.unionId ? await this.prisma.union.findUnique({ where: { id: unit.unionId }, select: { partnerAId: true, partnerBId: true } }) : null;
    const members = [union?.partnerAId, union?.partnerBId, unit.singlePersonId].filter((x): x is string => !!x);
    if (!members.length) return false;
    const demoUsers = await demoUserIds(this.prisma);
    if (!demoUsers.length) return false;
    const persons = await this.prisma.person.findMany({ where: { id: { in: members } }, select: { createdById: true } });
    return persons.length === members.length && persons.every((p) => demoUsers.includes(p.createdById));
  }

  async getPublicFamily(slug: string, opts: { viewerId?: string | null } = {}) {
    const { tree, unit, redirectTo } = await this.resolveSlug(slug);
    const demo = await this.isDemoSlug(slug);

    // Public reads never mutate data.
    // F3-08 — a unit made from direct graph writes has no legacy tree: its page
    // is the unit's own profile, drawn entirely from the graph view.
    if (!tree && unit) {
      return {
        viewerIsFamily: false,
        demo,
        slug: unit.slug,
        redirectTo,
        name: unit.name,
        description: unit.description,
        coverImage: unit.coverImage,
        familyImage: unit.familyImage,
        familyBio: unit.familyBio,
        marriageDate: unit.marriageDate,
        marriageStatus: unit.marriageStatus,
        headName: unit.headName,
        config: null,
        members: {},
        owner: null,
        updatedAt: unit.updatedAt,
      };
    }
    if (!tree) throw new NotFoundException('Keluarga tidak ditemukan');
    const mainFamilyName = (tree.layoutConfig as any)?.mainFamilyName as string | undefined;
    // F3-05 — the page is drawn from the graph (GET /public/family/view/:slug);
    // members only carry this tree's own circles (member card, claims).
    const [viewerIsFamily, privacy] = await Promise.all([this.isFamilyViewer(tree, opts.viewerId), this.nodePrivacy(tree.id)]);
    const members = filterMembersForViewer((tree.layoutMembers as LayoutMembers) ?? {}, { viewerIsFamily, privacyOf: (id) => privacy.get(id) });
    // F3-01 — the page is a FamilyUnit; its profile wins over the rendering tree's.
    const profile = unit ?? tree;
    return {
      viewerIsFamily,
      demo,
      slug: unit?.slug ?? tree.slug,
      redirectTo,
      name: unit?.name || mainFamilyName?.trim() || tree.user?.name || tree.name,
      description: profile.description,
      coverImage: profile.coverImage,
      familyImage: profile.familyImage,
      familyBio: profile.familyBio,
      marriageDate: profile.marriageDate,
      marriageStatus: profile.marriageStatus,
      headName: profile.headName,
      config: tree.layoutConfig ?? null,
      members,
      owner: tree.user,
      updatedAt: tree.updatedAt,
    };
  }

  /** Public personal-profile page resolved by tree slug + username. */
  async getPublicProfile(slug: string, username: string, opts: { viewerId?: string | null } = {}) {
    const tree = await this.treeBySlug(slug);
    if (!tree) throw new NotFoundException('Keluarga tidak ditemukan');

    const user = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true, name: true, username: true, avatar: true, bio: true, status: true, createdAt: true, birthDate: true, birthPlace: true, education: true, occupation: true, hobbies: true, religion: true, religionVisibility: true, profileVisibility: true },
    });
    if (!user) throw new NotFoundException('Profil tidak ditemukan');

    // Is this user the owner (self) of the family? Expose their layout member.
    const isOwner = user.id === tree.userId;
    const members = (await this.prisma.familyTree.findUnique({ where: { id: tree.id }, select: { layoutMembers: true } }))?.layoutMembers as any;
    // The owner is always the 'self' node; anyone else (e.g. an early-access
    // member) is resolved by the link stored on their layout node.
    const nodeId = isOwner ? 'self' : this.findLayoutNodeForUser(members, user.id);
    const node = nodeId && members ? members[nodeId] ?? null : null;
    if (!isOwner && !node) throw new NotFoundException('Profil tidak ditemukan di keluarga ini');

    // F2-09 — the person viewing their own profile, and family, see everything.
    const viewerIsFamily = opts.viewerId === user.id || await this.isFamilyViewer({ userId: tree.userId, layoutMembers: members }, opts.viewerId);
    const person = await this.prisma.person.findUnique({ where: { userId: user.id }, select: { privacy: true, vitalStatus: true } });
    return {
      family: { slug: tree.slug, name: (tree.layoutConfig as any)?.mainFamilyName || tree.name },
      profile: filterProfileForViewer({
        name: node?.publicName || user.name,
        username: user.username,
        avatar: user.avatar || node?.photo || null,
        bio: user.bio,
        isOwner,
        nodeId,
        familyRole: node?.role || null,
        gender: node?.gender || null,
        alive: node?.alive !== false,
        earlyAccess: user.status === 'EARLY_ACCESS',
        joinedAt: user.createdAt,
        birthDate: user.birthDate,
        birthPlace: user.birthPlace,
        education: user.education,
        occupation: user.occupation,
        hobbies: user.hobbies,
        religion: religionForViewer(user.religion, user.religionVisibility as any, viewerIsFamily),
      }, { viewerIsFamily, visibility: (user.profileVisibility as any) ?? null, privacy: person ? { privacy: person.privacy, living: person.vitalStatus !== 'DECEASED' } : undefined }),
    };
  }

  /** Public personal-profile page resolved by username only (no family slug needed). */
  async getPublicProfileByUsername(username: string, opts: { viewerId?: string | null } = {}) {
    const user = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true, name: true, username: true, avatar: true, bio: true, status: true, createdAt: true, birthDate: true, birthPlace: true, education: true, occupation: true, hobbies: true, religion: true, religionVisibility: true, profileVisibility: true },
    });
    if (!user) throw new NotFoundException('Profil tidak ditemukan');

    // Find the family tree this user belongs to.
    // First check if they own a tree, otherwise find a tree where they're a linked/claimed member.
    let tree = await this.prisma.familyTree.findFirst({
      where: { userId: user.id },
      select: { id: true, slug: true, name: true, layoutConfig: true, layoutMembers: true, userId: true },
    });

    let isOwner = !!tree;
    let nodeId: string | null = null;
    let node: any = null;

    if (tree) {
      nodeId = 'self';
      node = (tree.layoutMembers as any)?.['self'] ?? null;
    } else {
      // Search all trees for a layout member linked to this user
      const allTrees = await this.prisma.familyTree.findMany({
        select: { id: true, slug: true, name: true, layoutConfig: true, layoutMembers: true, userId: true },
      });
      for (const t of allTrees) {
        const members = (t.layoutMembers as any) ?? {};
        const foundNodeId = this.findLayoutNodeForUser(members, user.id);
        if (foundNodeId) {
          tree = t;
          nodeId = foundNodeId;
          node = members[foundNodeId] ?? null;
          break;
        }
      }
    }

    if (!tree) throw new NotFoundException('Profil tidak ditemukan di keluarga mana pun');

    const viewerIsFamily = opts.viewerId === user.id || await this.isFamilyViewer(tree, opts.viewerId);
    const person = await this.prisma.person.findUnique({ where: { userId: user.id }, select: { privacy: true, vitalStatus: true } });
    return {
      family: { slug: tree.slug, name: (tree.layoutConfig as any)?.mainFamilyName || tree.name },
      profile: filterProfileForViewer({
        name: node?.publicName || user.name,
        username: user.username,
        avatar: user.avatar || node?.photo || null,
        bio: user.bio,
        isOwner,
        nodeId,
        familyRole: node?.role || null,
        gender: node?.gender || null,
        alive: node?.alive !== false,
        earlyAccess: user.status === 'EARLY_ACCESS',
        joinedAt: user.createdAt,
        birthDate: user.birthDate,
        birthPlace: user.birthPlace,
        education: user.education,
        occupation: user.occupation,
        hobbies: user.hobbies,
        religion: religionForViewer(user.religion, user.religionVisibility as any, viewerIsFamily),
      }, { viewerIsFamily, visibility: (user.profileVisibility as any) ?? null, privacy: person ? { privacy: person.privacy, living: person.vitalStatus !== 'DECEASED' } : undefined }),
    };
  }

  // ─── PUBLIC LINK TOKENS ─────────────────────────────────────

  /** Check if a user is the owner of a tree by slug. */
  async isTreeOwner(slug: string, userId: string): Promise<boolean> {
    const tree = await this.treeBySlug(slug);
    return tree?.userId === userId;
  }

  /** Check if a user is a member (or owner) of a tree by slug. */
  async isTreeMember(slug: string, userId: string): Promise<boolean> {
    const tree = await this.treeBySlug(slug);
    if (!tree) return false;
    if (tree.userId === userId) return true;

    // Explicit Family Node membership (one family = one slug).
    const nodeMember = await this.prisma.familyNodeMember
      .findFirst({ where: { treeId: tree.id, userId }, select: { id: true } })
      .catch(() => null);
    if (nodeMember) return true;

    const member = await this.prisma.familyMember.findFirst({
      where: { treeId: tree.id, userId },
      select: { id: true },
    });
    if (member) return true;
    // Early-access members are linked on the layout blob rather than via a
    // FamilyMember row, so they'd otherwise be locked out of their own family.
    return this.findLayoutNodeForUser(tree.layoutMembers, userId) !== null;
  }

  /** Find the layout node id a user is linked to, or null. */
  private findLayoutNodeForUser(layoutMembers: unknown, userId: string): string | null {
    const layout = (layoutMembers as Record<string, any>) ?? {};
    for (const [nodeId, m] of Object.entries(layout)) {
      if (m && typeof m === 'object' && (m.linkedUserId === userId || m.claimedByUserId === userId)) return nodeId;
    }
    return null;
  }

  /** Check if a user has super_user role. */
  async isSuperUser(userId: string): Promise<boolean> {
    const userRoles = await this.prisma.userRole.findMany({
      where: { userId },
      include: { role: { select: { name: true } } },
    });
    return userRoles.some((ur) => ur.role.name === 'super_user');
  }

  /** Get the configured expiry hours for public links (default 8, admin-configurable). */
  private async getPublicLinkExpiryHours(): Promise<number> {
    const setting = await this.prisma.systemSettings.findUnique({
      where: { key: 'public_link_expiry_hours' },
    });
    const val = setting ? parseInt(setting.value, 10) : 8;
    return isNaN(val) || val <= 0 ? 8 : val;
  }

  /** Generate a time-limited token for a public family/profile page. */
  async generatePublicLinkToken(userId: string, slug: string, username?: string) {
    const tree = await this.treeBySlug(slug);
    if (!tree) throw new NotFoundException('Keluarga tidak ditemukan');

    // Only the tree owner can generate tokens for their family
    if (tree.userId !== userId) {
      throw new ForbiddenException('Hanya pemilik keluarga yang dapat membuat link publik');
    }

    const hours = await this.getPublicLinkExpiryHours();
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + hours);

    const record = await this.prisma.publicLinkToken.create({
      data: { token, slug, username: username || null, userId, expiresAt },
    });

    return { token: record.token, expiresAt: record.expiresAt, slug, username: username || null };
  }

  /** Validate a public link token. Returns true if valid, throws if expired/invalid. */
  async validatePublicLinkToken(token: string, slug: string, username?: string): Promise<boolean> {
    const record = await this.prisma.publicLinkToken.findUnique({ where: { token } });
    if (!record) throw new ForbiddenException('Token link publik tidak valid');
    // Same family page under another name (alias, renamed slug, "-fam" variant) is fine (F3-01).
    if (record.slug !== slug) {
      const [a, b] = await Promise.all([this.treeBySlug(record.slug), this.treeBySlug(slug)]);
      if (!a || !b || a.id !== b.id) throw new ForbiddenException('Token tidak sesuai untuk keluarga ini');
    }
    if (username && record.username && record.username !== username) {
      throw new ForbiddenException('Token tidak sesuai untuk profil ini');
    }
    if (record.expiresAt < new Date()) {
      throw new ForbiddenException('Token link publik telah kedaluwarsa. Silakan minta link baru.');
    }
    return true;
  }

  /** Validate a public link token by username only (no slug needed). */
  async validatePublicLinkTokenByUsername(token: string, username?: string): Promise<boolean> {
    const record = await this.prisma.publicLinkToken.findUnique({ where: { token } });
    if (!record) throw new ForbiddenException('Token link publik tidak valid');
    if (username && record.username && record.username !== username) {
      throw new ForbiddenException('Token tidak sesuai untuk profil ini');
    }
    if (record.expiresAt < new Date()) {
      throw new ForbiddenException('Token link publik telah kedaluwarsa. Silakan minta link baru.');
    }
    return true;
  }
}
