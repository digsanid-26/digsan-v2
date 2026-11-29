import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/database/prisma.service';
import { slugify } from '../../common/utils/slug.util';
import { CreateTreeDto } from './dto/create-tree.dto';
import { UpdateTreeDto } from './dto/update-tree.dto';
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { UpdateCardStyleDto } from './dto/card-style.dto';
import { GraphSyncService } from '../genealogy/graph-sync.service';
import { GenealogyService } from '../genealogy/genealogy.service';
import { FamilyUnitService } from '../genealogy/family-unit.service';
import { decide as decidePermission } from '../genealogy/permissions.util';
import {
  protectedFieldsChanged,
  revertProtectedFields,
  sanitizeLayoutMembers,
  type LayoutMembers,
} from './tree-layout.util';
import { TreeAccessService } from './tree-access.service';
import { FamilyNodeService } from './family-node.service';
import { LinkService } from './link.service';

const ADMIN_ROLES = ['admin', 'super_admin'];
const isAdmin = (roles?: string[]) => !!roles?.some((r) => ADMIN_ROLES.includes(r));

@Injectable()
export class TreeService {
  private readonly logger = new Logger(TreeService.name);

  constructor(
    private prisma: PrismaService,
    private graphSync: GraphSyncService,
    private genealogy: GenealogyService,
    private units: FamilyUnitService,
    private access: TreeAccessService,
    private familyNodes: FamilyNodeService,
    private links: LinkService,
  ) {}

  // ─── TREE CRUD ──────────────────────────────────────────────

  async findAll(userId: string) {
    return this.prisma.familyTree.findMany({
      where: { userId },
      include: {
        _count: { select: { members: true } },
        cardStyle: true,
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findPublicTrees(page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [trees, total] = await Promise.all([
      this.prisma.familyTree.findMany({
        where: { isPublic: true },
        include: {
          user: { select: { id: true, name: true, avatar: true } },
          _count: { select: { members: true } },
        },
        orderBy: { updatedAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.familyTree.count({ where: { isPublic: true } }),
    ]);
    return { trees, total, page, totalPages: Math.ceil(total / limit) };
  }

  async create(userId: string, dto: CreateTreeDto) {
    const tree = await this.prisma.familyTree.create({
      data: {
        name: dto.name,
        description: dto.description,
        isPublic: dto.isPublic ?? false,
        userId,
      },
    });

    // Auto-create the creator as the first member
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user) {
      await this.prisma.familyMember.create({
        data: {
          treeId: tree.id,
          userId,
          name: user.name,
          email: user.email,
          phone: user.phone,
          isCreator: true,
          familyRole: 'Saya',
        },
      });
    }

    this.graphSync.syncTreeInBackground(tree.id);
    return tree;
  }

  async findOne(id: string, userId?: string) {
    const tree = await this.prisma.familyTree.findUnique({
      where: { id },
      include: {
        members: {
          include: {
            parent: { select: { id: true, name: true } },
            spouse: { select: { id: true, name: true } },
            children: { select: { id: true, name: true, gender: true, childOrder: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
        cardStyle: true,
        user: { select: { id: true, name: true, avatar: true } },
      },
    });

    if (!tree) {
      throw new NotFoundException('Pohon keluarga tidak ditemukan');
    }

    // If not public, only owner can view
    if (!tree.isPublic && userId && tree.userId !== userId) {
      throw new ForbiddenException('Akses ditolak');
    }

    return tree;
  }

  async update(id: string, userId: string, dto: UpdateTreeDto, roles?: string[]) {
    const tree = await this.access.ensureTreeOwner(id, userId, roles);

    // Household members of another family node cannot edit that family node.
    if (!isAdmin(roles) && (await this.familyNodes.isHouseholdMemberElsewhere(tree))) {
      throw new ForbiddenException('Hanya kepala keluarga yang dapat mengedit Family Node');
    }

    const updated = await this.prisma.familyTree.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.isPublic !== undefined && { isPublic: dto.isPublic }),
        ...(dto.coverImage !== undefined && { coverImage: dto.coverImage }),
        ...(dto.familyImage !== undefined && { familyImage: dto.familyImage }),
        ...(dto.familyBio !== undefined && { familyBio: dto.familyBio }),
        ...(dto.marriageDate !== undefined && { marriageDate: new Date(dto.marriageDate) }),
        ...(dto.marriageStatus !== undefined && { marriageStatus: dto.marriageStatus }),
        ...(dto.headName !== undefined && { headName: dto.headName }),
      },
    });
    await this.units.updateProfileForTree(id, {
      description: dto.description, coverImage: dto.coverImage, familyImage: dto.familyImage, familyBio: dto.familyBio,
      marriageDate: dto.marriageDate !== undefined ? new Date(dto.marriageDate) : undefined, marriageStatus: dto.marriageStatus, headName: dto.headName,
    });
    // marriageStatus feeds the owner's first Union in the graph.
    if (dto.marriageStatus !== undefined) this.graphSync.syncTreeInBackground(id);
    return updated;
  }

  async remove(id: string, userId: string, roles?: string[]) {
    await this.access.ensureTreeOwner(id, userId, roles);
    // Retract this tree's graph assertions first; the cascade would otherwise
    // leave relationships nobody asserts any more.
    if (this.graphSync.enabled) await this.graphSync.retractTree(id);
    await this.prisma.familyTree.delete({ where: { id } });
    return { message: 'Pohon keluarga berhasil dihapus' };
  }

  /** Get the saved explorer layout (config + members) for the current user. */
  async getLayout(userId: string) {
    // Read-only: merely opening /tree must not create a tree, mint slugs or
    // grant roles. The tree is created on the first save.
    const tree = await this.access.findDefaultTree(userId);
    if (!tree) {
      const anchor = await this.familyNodes.getAnchorFor(userId);
      const myUnit = await this.units.primaryForUser(userId);
      return {
        treeId: null,
        slug: myUnit?.slug ?? anchor?.tree?.slug ?? null,
        owner: null,
        config: null,
        members: null,
        updatedAt: null,
        isTreeOwner: true,
        connectedFamily: null,
        familyNode: anchor
          ? { treeId: anchor.treeId, nodeId: anchor.nodeId, role: anchor.role, slug: anchor.tree?.slug ?? null, isHead: false }
          : null,
      };
    }
    const identity = await this.familyNodes.ensureIdentity(tree, { write: false });

    // Check if this user is a connected member (not the tree owner)
    const isTreeOwner = tree.userId === userId;
    let connectedFamily: { familyName: string; slug: string; ownerId: string; ownerName: string } | null = null;

    if (!isTreeOwner) {
      // User is a member of someone else's tree — return inviter's family info
      const inviterConfig = (tree.layoutConfig as any) ?? {};
      const sharedSlug = inviterConfig.sharedFamilySlug || identity.slug || '';
      const ownerName = identity.owner?.name || '';
      const familyName = inviterConfig.mainFamilyName
        || (tree.name && tree.name !== 'Pohon Keluarga Saya' ? tree.name : null)
        || (ownerName ? `Keluarga ${ownerName}` : 'Keluarga');
      connectedFamily = {
        familyName,
        slug: sharedSlug,
        ownerId: tree.userId,
        ownerName,
      };
    }

    // For connected users (tree owners with sharedFamilySlug set by syncLinkedUser),
    // resolve the inviter's family info for the "connected to" UI.
    if (isTreeOwner) {
      const config = (tree.layoutConfig as any) ?? {};
      if (config.sharedFamilySlug) {
        // This user is connected to another family — resolve inviter info
        const inviterTree = await this.prisma.familyTree.findUnique({
          where: { slug: config.sharedFamilySlug },
          select: { name: true, userId: true, layoutConfig: true },
        }).catch(() => null);
        // A marker pointing back at the user's own household is stale data, not a connection.
        if (inviterTree && inviterTree.userId !== userId) {
          const inviterConfig = (inviterTree.layoutConfig as any) ?? {};
          const inviterOwner = await this.prisma.user.findUnique({
            where: { id: inviterTree.userId },
            select: { name: true },
          }).catch(() => null);
          connectedFamily = {
            familyName: inviterConfig.mainFamilyName || inviterTree.name || 'Keluarga',
            slug: config.sharedFamilySlug,
            ownerId: inviterTree.userId,
            ownerName: inviterOwner?.name || '',
          };
        }
      }
    }

    // For connected users, return the shared slug as the main slug
    const effectiveSlug = !isTreeOwner
      ? (connectedFamily?.slug || identity.slug)
      : identity.slug;

    // Explicit Family Node membership — tells the client which shared page this
    // user belongs to and which circle is theirs to edit.
    const anchor = await this.familyNodes.getAnchorFor(userId);
    const familyNode = anchor
      ? {
          treeId: anchor.treeId,
          nodeId: anchor.nodeId,
          role: anchor.role,
          slug: anchor.tree?.slug ?? null,
          isHead: anchor.tree?.userId === userId,
        }
      : null;

    const myUnit = await this.units.primaryForUser(userId);
    return {
      treeId: tree.id,
      slug: myUnit?.slug ?? familyNode?.slug ?? effectiveSlug,
      owner: identity.owner,
      config: tree.layoutConfig ?? null,
      members: tree.layoutMembers ?? null,
      updatedAt: tree.updatedAt,
      isTreeOwner,
      connectedFamily,
      familyNode,
    };
  }

  /** Manually create or update the family slug. */
  async setSlug(userId: string, desiredSlug?: string) {
    const tree = await this.access.getOrCreateDefaultTree(userId);
    if (tree.userId !== userId) {
      throw new ForbiddenException('Hanya pemilik pohon yang dapat mengatur slug');
    }
    const familyName = (tree.layoutConfig as any)?.mainFamilyName || tree.name || 'keluarga';
    const base = desiredSlug?.trim() || (familyName.endsWith('-fam') ? familyName : `${familyName}-fam`);
    const unit = await this.prisma.familyUnit.findFirst({ where: { treeId: tree.id }, orderBy: { createdAt: 'asc' } });
    const desired = slugify(base);
    const slug = unit?.slug === desired ? desired : await this.units.uniqueSlug(this.prisma, base, tree.id);
    await this.prisma.familyTree.update({ where: { id: tree.id }, data: { slug } });
    if (unit) await this.units.renameSlug(unit.id, slug);
    this.logger.log(`Slug manually set to "${slug}" for tree ${tree.id}`);

    await this.familyNodes.propagateSlugToHousehold(tree.id, tree.userId, slug);

    const owner = await this.prisma.user.findUnique({
      where: { id: tree.userId },
      select: { id: true, name: true, username: true, avatar: true },
    });
    let username = owner?.username || null;
    if (owner && !username) {
      try {
        username = await this.access.uniqueUsername(owner.name, owner.id);
        await this.prisma.user.update({ where: { id: owner.id }, data: { username } });
      } catch (err) {
        this.logger.error(`Failed to create username: ${err}`);
      }
    }
    return { slug, owner: owner ? { name: owner.name, username, avatar: owner.avatar } : null };
  }

  /** Set slug on a specific tree (for Family Node page). */
  async setSlugForTree(treeId: string, userId: string, desiredSlug?: string, roles?: string[]) {
    const tree = await this.access.ensureTreeOwner(treeId, userId, roles);

    const config = (tree.layoutConfig as any) ?? {};
    if (!isAdmin(roles) && (await this.familyNodes.isHouseholdMemberElsewhere(tree))) {
      throw new ForbiddenException('Hanya kepala keluarga yang dapat mengatur slug Family Node ini');
    }

    const familyName = config.mainFamilyName || tree.name || 'keluarga';
    const base = desiredSlug?.trim() || (familyName.endsWith('-fam') ? familyName : `${familyName}-fam`);
    const slug = await this.access.uniqueTreeSlug(base, tree.id);
    await this.prisma.familyTree.update({ where: { id: tree.id }, data: { slug } });
    this.logger.log(`Slug set to "${slug}" for tree ${tree.id} (via Family Node page)`);

    await this.familyNodes.propagateSlugToHousehold(tree.id, tree.userId, slug);

    const owner = await this.prisma.user.findUnique({
      where: { id: tree.userId },
      select: { id: true, name: true, username: true, avatar: true },
    });
    return { slug, owner: owner ? { name: owner.name, username: owner.username, avatar: owner.avatar } : null };
  }

  /**
   * Persist the explorer layout (config + members) for the current user.
   *
   * Authority rules enforced here (see tree-layout.util):
   * - account links (`linkedUserId`) cannot be written directly; a new link
   *   becomes a NodeLinkRequest the target must approve;
   * - server-controlled fields (verified, earlyAccess, claims) keep their values;
   * - profile fields of a node linked to an ACTIVE account need a granted consent;
   * - `baseUpdatedAt` (optional) rejects stale writes with 409 instead of
   *   silently overwriting someone else's changes.
   * Nothing is written into other users' trees.
   */
  async saveLayout(userId: string, config: unknown, members: unknown, baseUpdatedAt?: string) {
    const tree = await this.access.getOrCreateDefaultTree(userId);

    // Only the tree owner can save layout changes.
    if (tree.userId !== userId) {
      throw new ForbiddenException('Hanya pemilik pohon yang dapat menyimpan perubahan bagan');
    }
    if (baseUpdatedAt && new Date(baseUpdatedAt).getTime() !== tree.updatedAt.getTime()) {
      throw new ConflictException({
        statusCode: 409,
        message: 'Silsilah telah diubah di tempat lain sejak terakhir dimuat. Muat ulang untuk menggabungkan perubahan.',
        updatedAt: tree.updatedAt,
      });
    }

    const oldMembers = (tree.layoutMembers as LayoutMembers) ?? {};
    let nextMembers: LayoutMembers | undefined;
    const linkRequests: { nodeId: string; userId: string }[] = [];
    let cancelledRequests: { nodeId: string; userId: string }[] = [];
    let unlinked: { nodeId: string; userId: string }[] = [];
    const protectedNodes: string[] = [];

    if (members && typeof members === 'object') {
      const res = sanitizeLayoutMembers(oldMembers, members as LayoutMembers, userId);
      if (res.errors.length) throw new BadRequestException(res.errors.join('; '));
      nextMembers = res.members;
      cancelledRequests = res.cancelledRequests;
      unlinked = res.unlinked;

      // Drop link wishes for accounts that do not exist.
      const wanted = [...new Set(res.linkRequests.map((r) => r.userId))];
      const existing = wanted.length
        ? new Set((await this.prisma.user.findMany({ where: { id: { in: wanted } }, select: { id: true } })).map((u) => u.id))
        : new Set<string>();
      for (const r of res.linkRequests) {
        if (existing.has(r.userId)) linkRequests.push(r);
        else delete nextMembers[r.nodeId]?.pendingLinkUserId;
      }

      // F2-05 — a circle may point at an existing Person ("sudah ada di
      // silsilah") only if that Person is in the owner's family neighbourhood,
      // has no account (accounts go through link requests), and is not
      // already used by another circle of this tree.
      const wantGraph = Object.entries(nextMembers).filter(
        ([id, m]) => m && typeof m === 'object' && m.graphPersonId && m.graphPersonId !== oldMembers[id]?.graphPersonId,
      );
      if (wantGraph.length) {
        const scope = await this.genealogy.scopeOf(userId);
        const accounts = new Set(
          (await this.prisma.person.findMany({
            where: { id: { in: wantGraph.map(([, m]) => m.graphPersonId as string) }, userId: { not: null } },
            select: { id: true },
          })).map((p) => p.id),
        );
        for (const [id, m] of wantGraph) {
          const pid = m.graphPersonId as string;
          const usedElsewhere = Object.entries(nextMembers).some(([other, o]) => other !== id && o?.graphPersonId === pid);
          if (!scope.has(pid) || accounts.has(pid) || usedElsewhere) {
            const prev = oldMembers[id]?.graphPersonId;
            if (prev) nextMembers[id] = { ...m, graphPersonId: prev };
            else { const { graphPersonId: _drop, ...rest } = m; nextMembers[id] = rest; }
          }
        }
      }

      // Profile of a person with an account belongs to them (F2-01 matrix):
      // only the account itself, a granted guardian consent, or the guardian
      // of an early-access account may change it directly.
      const linkedNodes = Object.entries(nextMembers).filter(
        ([id, m]) => m?.linkedUserId && m.linkedUserId !== userId && oldMembers[id]?.linkedUserId === m.linkedUserId
          && protectedFieldsChanged(oldMembers[id], m),
      );
      if (linkedNodes.length) {
        const ids = [...new Set(linkedNodes.map(([, m]) => m.linkedUserId as string))];
        const accounts = new Map(
          (await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, status: true, createdById: true } })).map((u) => [u.id, u]),
        );
        const granted = new Set(
          (await this.prisma.guardianConsent.findMany({
            where: { treeId: tree.id, requesterId: userId, status: 'GRANTED', targetUserId: { in: ids } },
            select: { nodeId: true, targetUserId: true },
          })).map((c) => `${c.nodeId}:${c.targetUserId}`),
        );
        for (const [id, m] of linkedNodes) {
          const account = accounts.get(m.linkedUserId);
          const verdict = decidePermission({ userId, roles: [] }, 'person.edit', {
            personId: id,
            accountUserId: m.linkedUserId,
            accountStatus: account?.status ?? null,
            accountCreatedById: account?.createdById ?? null,
            vitalStatus: m.alive === false ? 'DECEASED' : 'LIVING',
            mergedIntoId: null,
            stewards: [],
            actorHasConsent: granted.has(`${id}:${m.linkedUserId}`),
            inActorFamily: true,
          });
          if (account && verdict.decision !== 'DIRECT') {
            nextMembers[id] = revertProtectedFields(oldMembers[id], m);
            protectedNodes.push(id);
          }
        }
      }
    }

    const data = {
      ...(config !== undefined && { layoutConfig: config as any }),
      ...(nextMembers !== undefined && { layoutMembers: nextMembers as any }),
    };
    const written = await this.prisma.familyTree.updateMany({ where: { id: tree.id, updatedAt: tree.updatedAt }, data });
    if (written.count !== 1) {
      throw new ConflictException('Silsilah sedang diubah di tempat lain. Muat ulang lalu coba lagi.');
    }
    const updated = await this.prisma.familyTree.findUniqueOrThrow({ where: { id: tree.id } });
    const identity = await this.familyNodes.ensureIdentity(updated);
    this.graphSync.syncTreeInBackground(tree.id);

    await this.links.applyLinkChanges(tree.id, userId, (config as any)?.mainFamilyName || tree.name, {
      linkRequests,
      cancelledRequests,
      unlinked,
    });

    return {
      treeId: updated.id,
      slug: identity.slug,
      owner: identity.owner,
      config: updated.layoutConfig ?? null,
      members: updated.layoutMembers ?? null,
      updatedAt: updated.updatedAt,
      linkRequests: linkRequests.map((r) => ({ nodeId: r.nodeId, targetUserId: r.userId })),
      protectedNodes,
    };
  }

  // ─── MEMBERS ────────────────────────────────────────────────

  async getMembers(treeId: string, userId?: string) {
    await this.access.ensureTreeAccess(treeId, userId);

    return this.prisma.familyMember.findMany({
      where: { treeId },
      include: {
        parent: { select: { id: true, name: true } },
        spouse: { select: { id: true, name: true } },
        children: {
          select: { id: true, name: true, gender: true, childOrder: true },
          orderBy: { childOrder: 'asc' },
        },
        user: { select: { id: true, name: true, avatar: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async addMember(treeId: string, userId: string, dto: CreateMemberDto, roles?: string[]) {
    await this.access.ensureTreeOwner(treeId, userId, roles);

    // Validate parentId belongs to the same tree
    if (dto.parentId) {
      const parent = await this.prisma.familyMember.findFirst({
        where: { id: dto.parentId, treeId },
      });
      if (!parent) throw new BadRequestException('Parent tidak ditemukan di pohon ini');
    }

    // Validate spouseId belongs to the same tree
    if (dto.spouseId) {
      const spouse = await this.prisma.familyMember.findFirst({
        where: { id: dto.spouseId, treeId },
      });
      if (!spouse) throw new BadRequestException('Spouse tidak ditemukan di pohon ini');
    }

    const member = await this.prisma.familyMember.create({
      data: {
        treeId,
        name: dto.name,
        gender: dto.gender,
        birthDate: dto.birthDate ? new Date(dto.birthDate) : null,
        birthPlace: dto.birthPlace,
        deathDate: dto.deathDate ? new Date(dto.deathDate) : null,
        photo: dto.photo,
        phone: dto.phone,
        email: dto.email,
        isWhatsapp: dto.isWhatsapp ?? false,
        familyRole: dto.familyRole,
        childOrder: dto.childOrder,
        parentId: dto.parentId || null,
        spouseId: dto.spouseId || null,
        userId: dto.userId || null,
      },
      include: {
        parent: { select: { id: true, name: true } },
        spouse: { select: { id: true, name: true } },
      },
    });

    // If linking spouse, update the reverse relation
    if (dto.spouseId) {
      await this.prisma.familyMember.update({
        where: { id: dto.spouseId },
        data: { spouseId: member.id },
      });
    }

    this.graphSync.syncTreeInBackground(treeId);
    return member;
  }

  async getMember(treeId: string, memberId: string) {
    const member = await this.prisma.familyMember.findFirst({
      where: { id: memberId, treeId },
      include: {
        parent: { select: { id: true, name: true, gender: true } },
        spouse: { select: { id: true, name: true, gender: true } },
        children: {
          select: { id: true, name: true, gender: true, childOrder: true, birthDate: true },
          orderBy: { childOrder: 'asc' },
        },
        user: { select: { id: true, name: true, avatar: true } },
      },
    });
    if (!member) throw new NotFoundException('Anggota tidak ditemukan');
    return member;
  }

  async updateMember(treeId: string, memberId: string, userId: string, dto: UpdateMemberDto, roles?: string[]) {
    await this.access.ensureTreeOwner(treeId, userId, roles);

    const member = await this.prisma.familyMember.findFirst({
      where: { id: memberId, treeId },
    });
    if (!member) throw new NotFoundException('Anggota tidak ditemukan');

    // If the member is linked to an active user account, require consent
    // (super-user can edit freely only for non-active/unlinked members)
    if (member.userId && member.userId !== userId) {
      const linkedUser = await this.prisma.user.findUnique({
        where: { id: member.userId },
        select: { status: true },
      });
      if (linkedUser && linkedUser.status === 'ACTIVE') {
        // Check if consent has been granted
        const consent = await this.prisma.guardianConsent.findFirst({
          where: {
            treeId,
            nodeId: memberId,
            requesterId: userId,
            targetUserId: member.userId,
            status: 'GRANTED',
          },
        });
        if (!consent) {
          throw new ForbiddenException(
            'Anggota ini telah memiliki akun aktif. Anda perlu meminta izin terlebih dahulu untuk mengedit profil/silsilahnya.',
          );
        }
      }
    }

    // Validate parentId
    if (dto.parentId !== undefined && dto.parentId) {
      if (dto.parentId === memberId) throw new BadRequestException('Anggota tidak bisa menjadi parent sendiri');
      const parent = await this.prisma.familyMember.findFirst({ where: { id: dto.parentId, treeId } });
      if (!parent) throw new BadRequestException('Parent tidak ditemukan di pohon ini');
    }

    // Validate spouseId
    if (dto.spouseId !== undefined && dto.spouseId) {
      if (dto.spouseId === memberId) throw new BadRequestException('Anggota tidak bisa menjadi spouse sendiri');
      const spouse = await this.prisma.familyMember.findFirst({ where: { id: dto.spouseId, treeId } });
      if (!spouse) throw new BadRequestException('Spouse tidak ditemukan di pohon ini');
    }

    const oldSpouseId = member.spouseId;
    const newSpouseId = dto.spouseId !== undefined ? dto.spouseId : member.spouseId;

    const updated = await this.prisma.familyMember.update({
      where: { id: memberId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.gender !== undefined && { gender: dto.gender }),
        ...(dto.birthDate !== undefined && { birthDate: dto.birthDate ? new Date(dto.birthDate) : null }),
        ...(dto.birthPlace !== undefined && { birthPlace: dto.birthPlace }),
        ...(dto.deathDate !== undefined && { deathDate: dto.deathDate ? new Date(dto.deathDate) : null }),
        ...(dto.photo !== undefined && { photo: dto.photo }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.isWhatsapp !== undefined && { isWhatsapp: dto.isWhatsapp }),
        ...(dto.familyRole !== undefined && { familyRole: dto.familyRole }),
        ...(dto.childOrder !== undefined && { childOrder: dto.childOrder }),
        ...(dto.parentId !== undefined && { parentId: dto.parentId || null }),
        ...(dto.spouseId !== undefined && { spouseId: dto.spouseId || null }),
        ...(dto.userId !== undefined && { userId: dto.userId || null }),
      },
      include: {
        parent: { select: { id: true, name: true } },
        spouse: { select: { id: true, name: true } },
      },
    });

    // Handle bidirectional spouse linking
    if (dto.spouseId !== undefined && dto.spouseId !== oldSpouseId) {
      // Unlink old spouse
      if (oldSpouseId) {
        const oldSpouse = await this.prisma.familyMember.findUnique({ where: { id: oldSpouseId } });
        if (oldSpouse && oldSpouse.spouseId === memberId) {
          await this.prisma.familyMember.update({
            where: { id: oldSpouseId },
            data: { spouseId: null },
          });
        }
      }
      // Link new spouse
      if (newSpouseId) {
        await this.prisma.familyMember.update({
          where: { id: newSpouseId },
          data: { spouseId: memberId },
        });
      }
    }

    this.graphSync.syncTreeInBackground(treeId);
    return updated;
  }

  async removeMember(treeId: string, memberId: string, userId: string, roles?: string[]) {
    await this.access.ensureTreeOwner(treeId, userId, roles);

    const member = await this.prisma.familyMember.findFirst({
      where: { id: memberId, treeId },
      include: { children: { select: { id: true } } },
    });
    if (!member) throw new NotFoundException('Anggota tidak ditemukan');

    // Prevent deleting members with children — must reassign first
    if (member.children.length > 0) {
      throw new BadRequestException(
        'Tidak bisa menghapus anggota yang memiliki anak. Pindahkan anak ke parent lain terlebih dahulu.',
      );
    }

    // Unlink spouse if any
    if (member.spouseId) {
      const spouse = await this.prisma.familyMember.findUnique({ where: { id: member.spouseId } });
      if (spouse && spouse.spouseId === memberId) {
        await this.prisma.familyMember.update({
          where: { id: member.spouseId },
          data: { spouseId: null },
        });
      }
    }

    await this.prisma.familyMember.delete({ where: { id: memberId } });
    this.graphSync.syncTreeInBackground(treeId);
    return { message: 'Anggota berhasil dihapus' };
  }

  // ─── CARD STYLE ─────────────────────────────────────────────

  async updateCardStyle(treeId: string, userId: string, dto: UpdateCardStyleDto, roles?: string[]) {
    await this.access.ensureTreeOwner(treeId, userId, roles);

    return this.prisma.cardStyle.upsert({
      where: { treeId },
      create: { treeId, ...dto },
      update: dto,
    });
  }

  // ─── FAMILY GRAPH / TRAVERSAL ───────────────────────────────

  async getFamilyGraph(treeId: string, userId?: string) {
    await this.access.ensureTreeAccess(treeId, userId);

    const members = await this.prisma.familyMember.findMany({
      where: { treeId },
      select: {
        id: true,
        name: true,
        gender: true,
        birthDate: true,
        deathDate: true,
        photo: true,
        familyRole: true,
        childOrder: true,
        parentId: true,
        spouseId: true,
        isCreator: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    // Build nodes and edges for tree visualization
    const nodes = members.map((m: any) => ({
      id: m.id,
      name: m.name,
      gender: m.gender,
      birthDate: m.birthDate,
      deathDate: m.deathDate,
      photo: m.photo,
      familyRole: m.familyRole,
      childOrder: m.childOrder,
      isCreator: m.isCreator,
    }));

    const edges: Array<{ source: string; target: string; type: 'parent' | 'spouse' }> = [];

    for (const m of members) {
      if (m.parentId) {
        edges.push({ source: m.parentId, target: m.id, type: 'parent' });
      }
      if (m.spouseId && m.id < m.spouseId) {
        // Only add once per spouse pair (alphabetical ID order)
        edges.push({ source: m.id, target: m.spouseId, type: 'spouse' });
      }
    }

    return { nodes, edges };
  }

  async getAncestors(treeId: string, memberId: string, maxDepth = 10) {
    const ancestors: any[] = [];
    let currentId: string | null = memberId;
    let depth = 0;

    while (currentId && depth < maxDepth) {
      const member: {
        id: string; name: string; gender: string | null;
        birthDate: Date | null; deathDate: Date | null;
        photo: string | null; familyRole: string | null;
        parentId: string | null; spouseId: string | null;
        spouse: { id: string; name: string; gender: string | null } | null;
      } | null = await this.prisma.familyMember.findFirst({
        where: { id: currentId, treeId },
        select: {
          id: true, name: true, gender: true, birthDate: true, deathDate: true,
          photo: true, familyRole: true, parentId: true, spouseId: true,
          spouse: { select: { id: true, name: true, gender: true } },
        },
      });
      if (!member) break;
      if (depth > 0) ancestors.push({ ...member, depth });
      currentId = member.parentId;
      depth++;
    }

    return ancestors;
  }

  async getDescendants(treeId: string, memberId: string, maxDepth = 10) {
    const result: any[] = [];

    const traverse = async (id: string, depth: number) => {
      if (depth > maxDepth) return;

      const children = await this.prisma.familyMember.findMany({
        where: { treeId, parentId: id },
        select: {
          id: true, name: true, gender: true, birthDate: true, deathDate: true,
          photo: true, familyRole: true, childOrder: true, spouseId: true,
          spouse: { select: { id: true, name: true, gender: true } },
        },
        orderBy: { childOrder: 'asc' },
      });

      for (const child of children) {
        result.push({ ...child, depth });
        await traverse(child.id, depth + 1);
      }
    };

    await traverse(memberId, 1);
    return result;
  }

  async getStatistics(treeId: string, userId?: string) {
    await this.access.ensureTreeAccess(treeId, userId);

    const members = await this.prisma.familyMember.findMany({
      where: { treeId },
      select: { gender: true, birthDate: true, deathDate: true },
    });

    const total = members.length;
    const male = members.filter((m: any) => m.gender === 'male').length;
    const female = members.filter((m: any) => m.gender === 'female').length;
    const living = members.filter((m: any) => !m.deathDate).length;
    const deceased = members.filter((m: any) => m.deathDate).length;

    // Count generations (depth of tree)
    const allMembers = await this.prisma.familyMember.findMany({
      where: { treeId },
      select: { id: true, parentId: true },
    });
    const parentMap = new Map(allMembers.map((m: { id: string; parentId: string | null }) => [m.id, m.parentId]));

    let maxGeneration = 0;
    for (const m of allMembers) {
      let depth = 0;
      let pid: string | null | undefined = m.id;

      while (pid && depth < 100) {
        depth++;
        pid = parentMap.get(pid) as string | null | undefined;
      }
      maxGeneration = Math.max(maxGeneration, depth);
    }

    return {
      totalMembers: total,
      male,
      female,
      unknownGender: total - male - female,
      living,
      deceased,
      generations: maxGeneration + 1,
    };
  }

  // ─── SUPER USER: EARLY ACCESS & NODE LIST ───────────────────

  /**
   * Super User creates an email+password early access account for a FamilyMember (table-based).
   * The new user gets EARLY_ACCESS status (can login without verification to fill profile).
   */
  async createEarlyAccess(
    treeId: string,
    memberId: string,
    userId: string,
    roles: string[],
    email: string,
    password: string,
    phone?: string,
  ) {
    if (!roles?.includes('super_user')) {
      throw new ForbiddenException('Hanya super_user yang dapat membuat early access');
    }

    // The role alone is not enough: only the owner of THIS tree may create accounts for its members.
    const tree = await this.access.ensureTreeOwner(treeId, userId, roles);

    const member = await this.prisma.familyMember.findFirst({
      where: { id: memberId, treeId },
    });
    if (!member) throw new NotFoundException('Anggota tidak ditemukan');

    if (member.userId) {
      throw new BadRequestException('Anggota ini sudah memiliki akun terhubung');
    }

    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new ConflictException('Email sudah terdaftar');
    }

    if (phone) {
      const existingPhone = await this.prisma.user.findUnique({ where: { phone } });
      if (existingPhone) {
        throw new ConflictException('Nomor telepon sudah terdaftar');
      }
    }

    const passwordHash = await bcrypt.hash(password, 12);

    // A username is what makes /id/{username} resolvable, so every
    // early-access member gets one up front.
    const username = await this.access.uniqueUsername(member.name);

    const newUser = await this.prisma.user.create({
      data: {
        email,
        name: member.name,
        username,
        passwordHash,
        phone: phone || null,
        status: 'EARLY_ACCESS',
        createdById: tree.userId,
      },
    });

    // Assign default 'user' role
    const userRole = await this.prisma.role.findUnique({ where: { name: 'user' } });
    if (userRole) {
      await this.prisma.userRole.create({
        data: { userId: newUser.id, roleId: userRole.id },
      });
    }

    // Link member to the new user
    await this.prisma.familyMember.update({
      where: { id: memberId },
      data: {
        userId: newUser.id,
        email,
        phone: phone || member.phone,
      },
    });
    this.graphSync.syncTreeInBackground(treeId);

    return {
      message: 'Early access berhasil dibuat',
      publicProfileUrl: `/id/${newUser.username}`,
      user: { id: newUser.id, email: newUser.email, name: newUser.name, username: newUser.username, status: newUser.status },
    };
  }

  /**
   * Super User creates an email+password early access account for a layout node.
   * Works with config-driven layout node IDs (e.g. 'parent-0', 'child-1').
   * The new user gets EARLY_ACCESS status (can login without verification to fill profile).
   */
  async createEarlyAccessForNode(
    userId: string,
    roles: string[],
    nodeId: string,
    email: string,
    password: string,
    phone?: string,
  ) {
    if (!roles?.includes('super_user')) {
      throw new ForbiddenException('Hanya super_user yang dapat membuat early access');
    }

    const tree = await this.access.findDefaultTree(userId);
    if (!tree || tree.userId !== userId) {
      throw new ForbiddenException('Hanya pemilik silsilah yang dapat membuat early access');
    }

    const members = (tree.layoutMembers as Record<string, any>) ?? {};
    const member = members[nodeId];
    if (!member) throw new NotFoundException('Node tidak ditemukan dalam silsilah');

    if (member.linkedUserId || member.claimedByUserId) {
      throw new BadRequestException('Node ini sudah memiliki akun terhubung');
    }
    if (member.pendingLinkUserId) {
      throw new BadRequestException('Node ini sedang menunggu konfirmasi dari akun yang ditautkan');
    }

    if (nodeId === 'self') {
      throw new BadRequestException('Tidak bisa membuat early access untuk diri sendiri');
    }

    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new ConflictException('Email sudah terdaftar');
    }

    if (phone) {
      const existingPhone = await this.prisma.user.findUnique({ where: { phone } });
      if (existingPhone) {
        throw new ConflictException('Nomor telepon sudah terdaftar');
      }
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const memberName = member.name || nodeId;

    // A username is what makes /id/{username} resolvable, so every
    // early-access member gets one up front.
    const username = await this.access.uniqueUsername(memberName);

    const newUser = await this.prisma.user.create({
      data: {
        email,
        name: memberName,
        username,
        passwordHash,
        phone: phone || null,
        status: 'EARLY_ACCESS',
        createdById: userId,
      },
    });

    // Assign default 'user' role
    const userRole = await this.prisma.role.findUnique({ where: { name: 'user' } });
    if (userRole) {
      await this.prisma.userRole.create({
        data: { userId: newUser.id, roleId: userRole.id },
      });
    }

    // Link layout member to the new user. `earlyAccess` + `username` are what
    // the public pages and the super_user login button key off.
    await this.access.updateLayoutAtomically(tree.id, (_t, layout) => ({
      ...layout,
      [nodeId]: {
        ...layout[nodeId],
        linkedUserId: newUser.id,
        earlyAccess: true,
        username,
        email,
        phone: phone || layout[nodeId]?.phone || null,
      },
    }));

    return {
      message: 'Early access berhasil dibuat',
      nodeId,
      publicProfileUrl: `/id/${username}`,
      user: { id: newUser.id, email: newUser.email, name: newUser.name, username, status: newUser.status },
    };
  }

  /**
   * Super User gets a list of all nodes (family members) across trees they own,
   * with full info: name, email, phone, account status.
   */
  async getSuperUserNodes(userId: string, roles: string[]) {
    if (!roles?.includes('super_user')) {
      throw new ForbiddenException('Hanya super_user yang dapat mengakses daftar ini');
    }

    const trees = await this.prisma.familyTree.findMany({
      where: { userId },
      select: { id: true, name: true, slug: true, layoutMembers: true },
    });

    const treeIds = trees.map((t) => t.id);

    const members = await this.prisma.familyMember.findMany({
      where: { treeId: { in: treeIds } },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        accountStatus: true,
        gender: true,
        familyRole: true,
        isCreator: true,
        tree: { select: { id: true, name: true, slug: true } },
        user: { select: { id: true, email: true, status: true, lastLoginAt: true } },
      },
      orderBy: [{ treeId: 'asc' }, { createdAt: 'asc' }],
    });

    const dbRows = members.map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email || m.user?.email || null,
      phone: m.phone || null,
      gender: m.gender,
      familyRole: m.familyRole,
      isCreator: m.isCreator,
      accountStatus: m.accountStatus || (m.user ? m.user.status : 'NONE'),
      treeName: m.tree.name,
      treeSlug: m.tree.slug,
      hasAccount: !!m.user,
      lastLoginAt: m.user?.lastLoginAt || null,
      source: 'record' as 'record' | 'canvas',
      nodeId: null as string | null,
    }));

    // ─── Circles drawn on the explorer canvas (layoutMembers JSON) ───
    // Every circle the super_user creates/edits in /tree is persisted here, so
    // surface them in the same list even before a FamilyMember row exists.
    const GROUP_LABEL: Record<string, string> = {
      self: 'Diri Sendiri', spouse: 'Pasangan', parent: 'Orang Tua',
      grandparent: 'Kakek/Nenek', ancestor: 'Leluhur', kakak: 'Kakak',
      adik: 'Adik', child: 'Anak', uncle: 'Paman/Bibi',
    };
    const linkedUserIds = new Set<string>();
    const layoutRows: typeof dbRows = [];
    for (const t of trees) {
      const layout = (t.layoutMembers as Record<string, any>) ?? {};
      for (const [nodeId, raw] of Object.entries(layout)) {
        const m = raw as any;
        if (!m || typeof m !== 'object' || !m.name) continue;
        if (m.linkedUserId) linkedUserIds.add(m.linkedUserId);
        layoutRows.push({
          id: `${t.id}:${nodeId}`,
          name: m.name,
          email: m.email || null,
          phone: m.phone || null,
          gender: m.gender === 'L' ? 'male' : m.gender === 'P' ? 'female' : null,
          familyRole: m.role || GROUP_LABEL[m.group] || null,
          isCreator: nodeId === 'self',
          accountStatus: m.linkedUserId ? 'LINKED' : 'NONE',
          treeName: t.name,
          treeSlug: t.slug,
          hasAccount: !!m.linkedUserId,
          lastLoginAt: null,
          source: 'canvas',
          nodeId,
        });
      }
    }

    // Enrich linked circles with their real account status / last login.
    if (linkedUserIds.size) {
      const users = await this.prisma.user.findMany({
        where: { id: { in: [...linkedUserIds] } },
        select: { id: true, email: true, status: true, lastLoginAt: true },
      });
      const byId = new Map(users.map((u) => [u.id, u]));
      for (const t of trees) {
        const layout = (t.layoutMembers as Record<string, any>) ?? {};
        for (const [nodeId, raw] of Object.entries(layout)) {
          const u = (raw as any)?.linkedUserId ? byId.get((raw as any).linkedUserId) : undefined;
          if (!u) continue;
          const row = layoutRows.find((r) => r.id === `${t.id}:${nodeId}`);
          if (row) {
            row.email = row.email || u.email;
            row.accountStatus = u.status;
            row.lastLoginAt = u.lastLoginAt;
          }
        }
      }
    }

    // De-duplicate: a canvas circle whose name already exists as a DB record
    // for the same tree is the same person.
    const seen = new Set(dbRows.map((r) => `${r.treeName}|${r.name.toLowerCase()}`));
    const canvasRows = layoutRows.filter((r) => !seen.has(`${r.treeName}|${r.name.toLowerCase()}`));
    const allRows = [...dbRows, ...canvasRows];

    return {
      trees: trees.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        memberCount: allRows.filter((m) => m.treeName === t.name).length,
        activeCount: allRows.filter((m) => m.treeName === t.name && m.accountStatus === 'ACTIVE').length,
      })),
      members: allRows,
    };
  }
}
