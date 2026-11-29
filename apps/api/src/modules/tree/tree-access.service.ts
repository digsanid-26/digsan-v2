import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { slugify } from '../../common/utils/slug.util';
import { GraphSyncService } from '../genealogy/graph-sync.service';
import { type LayoutMembers } from './tree-layout.util';

const ADMIN_ROLES = ['admin', 'super_admin'];
const isAdmin = (roles?: string[]) => !!roles?.some((r) => ADMIN_ROLES.includes(r));

@Injectable()

/** Shared tree helpers: ownership/access checks, default trees, unique slugs/usernames, atomic layout writes. */
@Injectable()
export class TreeAccessService {
  constructor(
    private prisma: PrismaService,
    private graphSync: GraphSyncService,
  ) {}

  /** The user's default tree (owned first, else one they were invited into), without creating anything. */
  async findDefaultTree(userId: string) {
    const owned = await this.prisma.familyTree.findFirst({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    if (owned) return owned;

    const memberOf = await this.prisma.familyMember.findFirst({
      where: { userId },
      include: { tree: true },
      orderBy: { createdAt: 'asc' },
    });
    return memberOf?.tree ?? null;
  }

  /** Returns the user's default tree (creating one if none exists). Only for write paths. */
  async getOrCreateDefaultTree(userId: string) {
    const existing = await this.findDefaultTree(userId);
    if (existing) return existing;

    // Create a new tree
    const newTree = await this.prisma.familyTree.create({
      data: { name: 'Pohon Keluarga Saya', userId },
    });

    // Auto-assign super_user role to the tree creator (first-time tree owner)
    await this.assignSuperUserRole(userId);

    return newTree;
  }

  /** Like getOrCreateDefaultTree but ONLY returns trees owned by the user.
   *  Never returns a tree the user is merely a member of.
   *  Used when we need to modify the user's own tree (e.g. syncLinkedUser). */
  async getOrCreateOwnedTree(userId: string) {
    const owned = await this.prisma.familyTree.findFirst({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    if (owned) return owned;

    const newTree = await this.prisma.familyTree.create({
      data: { name: 'Pohon Keluarga Saya', userId },
    });
    await this.assignSuperUserRole(userId);
    return newTree;
  }

  /**
   * Assign the super_user role to a first-time tree creator. Early-access
   * accounts (managed on someone's behalf) never receive it automatically.
   */
  private async assignSuperUserRole(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
    if (!user || user.status === 'EARLY_ACCESS') return;
    const role = await this.prisma.role.findUnique({ where: { name: 'super_user' } });
    if (!role) return;
    await this.prisma.userRole.upsert({
      where: { userId_roleId: { userId, roleId: role.id } },
      update: {},
      create: { userId, roleId: role.id },
    }).catch(() => {});
  }

  /** Generate a unique tree slug from a base string. */
  async uniqueTreeSlug(base: string, excludeId?: string): Promise<string> {
    const root = slugify(base);
    let candidate = root;
    let n = 1;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const found = await this.prisma.familyTree.findUnique({ where: { slug: candidate } });
      if (!found || found.id === excludeId) return candidate;
      n += 1;
      candidate = `${root}-${n}`;
    }
  }

  /** Generate a unique username from a base string. */
  async uniqueUsername(base: string, excludeId?: string): Promise<string> {
    const root = slugify(base, 'user');
    let candidate = root;
    let n = 1;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const found = await this.prisma.user.findUnique({ where: { username: candidate } });
      if (!found || found.id === excludeId) return candidate;
      n += 1;
      candidate = `${root}-${n}`;
    }
  }

  // ─── HELPERS ────────────────────────────────────────────────

  /**
   * Read-modify-write of `layoutMembers` with compare-and-swap on `updatedAt`,
   * so concurrent writers (head, slice members, approvals) never silently
   * overwrite each other. Retries a few times before giving up with 409.
   */
  async updateLayoutAtomically(
    treeId: string,
    mutate: (tree: Awaited<ReturnType<PrismaService['familyTree']['findUniqueOrThrow']>>, layout: LayoutMembers) => LayoutMembers,
    attempts = 3,
  ) {
    for (let i = 0; i < attempts; i++) {
      const tree = await this.prisma.familyTree.findUnique({ where: { id: treeId } });
      if (!tree) throw new NotFoundException('Pohon keluarga tidak ditemukan');
      const next = mutate(tree, { ...((tree.layoutMembers as LayoutMembers) ?? {}) });
      const res = await this.prisma.familyTree.updateMany({
        where: { id: treeId, updatedAt: tree.updatedAt },
        data: { layoutMembers: next as any },
      });
      if (res.count === 1) {
        this.graphSync.syncTreeInBackground(treeId);
        return this.prisma.familyTree.findUniqueOrThrow({ where: { id: treeId } });
      }
    }
    throw new ConflictException('Silsilah sedang diubah oleh orang lain. Silakan coba lagi.');
  }

  /**
   * Only the tree owner (or a platform admin) may manage a tree. `super_user`
   * is a capability tier for one's OWN trees, never a cross-tree bypass.
   */
  async ensureTreeOwner(treeId: string, userId: string, roles?: string[]) {
    const tree = await this.prisma.familyTree.findUnique({ where: { id: treeId } });
    if (!tree) throw new NotFoundException('Pohon keluarga tidak ditemukan');
    if (tree.userId !== userId && !isAdmin(roles)) {
      throw new ForbiddenException('Akses ditolak');
    }
    return tree;
  }

  async ensureTreeAccess(treeId: string, userId?: string) {
    const tree = await this.prisma.familyTree.findUnique({ where: { id: treeId } });
    if (!tree) throw new NotFoundException('Pohon keluarga tidak ditemukan');
    if (!tree.isPublic && userId && tree.userId !== userId) {
      throw new ForbiddenException('Akses ditolak');
    }
    return tree;
  }
}
