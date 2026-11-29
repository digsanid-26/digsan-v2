import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { GamificationService } from '../gamification/gamification.service';
import { isHouseholdNode, type LayoutMembers } from './tree-layout.util';
import { TreeAccessService } from './tree-access.service';
import { FamilyNodeService } from './family-node.service';

/** Linking accounts to tree circles: NodeLinkRequest flow and attaching a confirmed account. */
@Injectable()
export class LinkService {
  private readonly logger = new Logger(LinkService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationService,
    private gamification: GamificationService,
    private access: TreeAccessService,
    private familyNodes: FamilyNodeService,
  ) {}

  /** Persist side effects of link changes made in a layout save. */
  async applyLinkChanges(
    treeId: string,
    ownerId: string,
    familyName: string,
    changes: {
      linkRequests: { nodeId: string; userId: string }[];
      cancelledRequests: { nodeId: string; userId: string }[];
      unlinked: { nodeId: string; userId: string }[];
    },
  ) {
    for (const r of changes.cancelledRequests) {
      await this.prisma.nodeLinkRequest.updateMany({
        where: { treeId, nodeId: r.nodeId, targetUserId: r.userId, status: 'PENDING' },
        data: { status: 'CANCELLED', respondedAt: new Date() },
      });
    }

    // Removing a person from the tree also removes them from this household,
    // and gives them their own family page back (F2-08).
    if (changes.unlinked.length) {
      const anchorSlug = (await this.prisma.familyTree.findUnique({ where: { id: treeId }, select: { slug: true } }))?.slug ?? null;
      for (const u of changes.unlinked) {
        const left = await this.prisma.familyNodeMember.deleteMany({ where: { treeId, userId: u.userId, isHead: false } });
        if (left.count) await this.familyNodes.restoreOwnPage(u.userId, anchorSlug).catch((err) => this.logger.error(`restore page for ${u.userId} failed: ${err}`));
      }
    }

    if (!changes.linkRequests.length) return;
    const owner = await this.prisma.user.findUnique({ where: { id: ownerId }, select: { name: true } });
    for (const r of changes.linkRequests) {
      await this.prisma.nodeLinkRequest.updateMany({
        where: { treeId, nodeId: r.nodeId, status: 'PENDING', targetUserId: { not: r.userId } },
        data: { status: 'CANCELLED', respondedAt: new Date() },
      });
      const already = await this.prisma.nodeLinkRequest.findFirst({
        where: { treeId, nodeId: r.nodeId, targetUserId: r.userId, status: 'PENDING' },
      });
      const request = already ?? await this.prisma.nodeLinkRequest.create({
        data: { treeId, nodeId: r.nodeId, requesterId: ownerId, targetUserId: r.userId },
      });
      if (already) continue;

      this.notifications.create({
        userId: r.userId,
        type: 'MEMBER_ADDED' as any,
        title: 'Konfirmasi Hubungan Keluarga',
        message: `${owner?.name || 'Seseorang'} mengidentifikasi Anda sebagai anggota keluarga dalam silsilah "${familyName}". Hubungan baru tersambung setelah Anda menyetujuinya.`,
        data: { treeId, nodeId: r.nodeId, linkRequestId: request.id, action: 'link_request' },
      }).catch((err) => this.logger.error(`Failed to send link request notification: ${err.message}`));
      this.notifications.sendPushSafe(
        r.userId,
        'Konfirmasi Keluarga',
        `${owner?.name || 'Seseorang'} mengidentifikasi Anda sebagai anggota keluarganya`,
      ).catch(() => {});
    }
  }

  // ─── LINK REQUESTS (target confirms "this circle is me") ───

  async getIncomingLinkRequests(userId: string) {
    const requests = await this.prisma.nodeLinkRequest.findMany({
      where: { targetUserId: userId, status: 'PENDING' },
      include: { tree: { select: { id: true, name: true, slug: true, userId: true, layoutMembers: true, layoutConfig: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const requesterIds = [...new Set(requests.map((r) => r.requesterId))];
    const requesters = new Map(
      (await this.prisma.user.findMany({ where: { id: { in: requesterIds } }, select: { id: true, name: true, avatar: true } }))
        .map((u) => [u.id, u]),
    );
    return requests.map((r) => {
      const node = ((r.tree.layoutMembers as LayoutMembers) ?? {})[r.nodeId] ?? {};
      return {
        id: r.id,
        treeId: r.treeId,
        treeName: (r.tree.layoutConfig as any)?.mainFamilyName || r.tree.name,
        nodeId: r.nodeId,
        nodeName: node.name ?? r.nodeId,
        nodeRole: node.role ?? null,
        requester: requesters.get(r.requesterId) ?? null,
        createdAt: r.createdAt,
      };
    });
  }

  /** The target account approves or rejects being linked to a circle. */
  async respondLinkRequest(userId: string, requestId: string, approve: boolean) {
    const request = await this.prisma.nodeLinkRequest.findUnique({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Permintaan tidak ditemukan');
    if (request.targetUserId !== userId) throw new ForbiddenException('Hanya orang yang ditautkan yang dapat merespons');
    if (request.status !== 'PENDING') throw new BadRequestException('Permintaan ini sudah direspons');

    let stale = false;
    const updated = await this.access.updateLayoutAtomically(request.treeId, (_tree, layout) => {
      const node = layout[request.nodeId];
      if (!node || node.pendingLinkUserId !== userId) {
        stale = true;
        return layout;
      }
      const next = { ...node };
      delete next.pendingLinkUserId;
      if (approve) {
        const elsewhere = Object.entries(layout).find(
          ([id, m]) => id !== request.nodeId && (m?.linkedUserId === userId || m?.claimedByUserId === userId),
        );
        if (elsewhere) {
          throw new ConflictException(`Anda sudah terhubung di lingkaran lain pada silsilah ini ("${elsewhere[0]}")`);
        }
        next.linkedUserId = userId;
        next.verified = true;
      }
      return { ...layout, [request.nodeId]: next };
    });

    if (stale) {
      await this.prisma.nodeLinkRequest.update({ where: { id: requestId }, data: { status: 'CANCELLED', respondedAt: new Date() } });
      throw new BadRequestException('Permintaan ini sudah tidak berlaku (lingkaran telah diubah pemilik silsilah)');
    }

    await this.prisma.nodeLinkRequest.update({
      where: { id: requestId },
      data: { status: approve ? 'APPROVED' : 'REJECTED', respondedAt: new Date() },
    });

    const responder = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    this.notifications.create({
      userId: request.requesterId,
      type: 'MEMBER_ADDED' as any,
      title: approve ? 'Hubungan Keluarga Dikonfirmasi' : 'Hubungan Keluarga Ditolak',
      message: `${responder?.name || 'Pengguna'} ${approve ? 'mengonfirmasi' : 'menolak'} sebagai anggota keluarga pada lingkaran "${request.nodeId}".`,
      data: { treeId: request.treeId, nodeId: request.nodeId, linkRequestId: requestId, approved: approve },
    }).catch(() => {});

    if (!approve) return { id: requestId, status: 'REJECTED' };

    const attached = await this.attachLinkedUser(updated, request.nodeId, { firstLink: true });
    return { id: requestId, status: 'APPROVED', ...attached };
  }

  // ─── SYNC LINKED USER INFO ──────────────────────────────────

  /** Re-sync avatar and info from an already linked (approved) account into the member node. */
  async syncLinkedUser(userId: string, nodeId: string) {
    const tree = await this.access.findDefaultTree(userId);
    if (!tree || tree.userId !== userId) {
      throw new ForbiddenException('Hanya pemilik pohon yang dapat menyinkronkan');
    }

    const member = ((tree.layoutMembers as LayoutMembers) ?? {})[nodeId];
    if (!member) throw new NotFoundException('Anggota tidak ditemukan');
    if (!member.linkedUserId) {
      throw new BadRequestException(
        member.pendingLinkUserId
          ? 'Menunggu persetujuan dari pemilik akun sebelum dapat disinkronkan'
          : 'Anggota ini belum terhubung dengan user manapun',
      );
    }

    return this.attachLinkedUser(tree, nodeId, { firstLink: false });
  }

  /**
   * Copy the linked account's profile into its circle and, ONLY for household
   * circles (spouse/children), attach the account to this Family Node.
   *
   * Parents, siblings, uncles … are linked for identity only: they keep their
   * own household page and slug. This is what prevents two siblings who add
   * each other from being merged into one household (and retiring a page).
   */
  async attachLinkedUser(
    tree: { id: string; userId: string },
    nodeId: string,
    opts: { firstLink: boolean },
  ) {
    const linkedUserId = ((await this.prisma.familyTree.findUniqueOrThrow({ where: { id: tree.id } })).layoutMembers as LayoutMembers)?.[nodeId]?.linkedUserId;
    const linkedUser = linkedUserId
      ? await this.prisma.user.findUnique({
        where: { id: linkedUserId },
        select: { id: true, name: true, avatar: true, email: true, phone: true },
      })
      : null;
    if (!linkedUser) throw new NotFoundException('User terhubung tidak ditemukan');

    const updated = await this.access.updateLayoutAtomically(tree.id, (_t, layout) => {
      const member = layout[nodeId] ?? {};
      return {
        ...layout,
        [nodeId]: {
          ...member,
          name: linkedUser.name || member.name,
          photo: linkedUser.avatar || member.photo || null,
          email: linkedUser.email || member.email || '',
          phone: linkedUser.phone || member.phone || '',
          verified: true,
        },
      };
    });
    const identity = await this.familyNodes.ensureIdentity(updated);
    const layout = (updated.layoutMembers as LayoutMembers) ?? {};

    let joinedFamilyNode = false;
    let linkedTreeSlug: string | null = null;
    if (isHouseholdNode(nodeId, layout)) {
      try {
        joinedFamilyNode = await this.familyNodes.joinFamilyNode(
          tree.id,
          linkedUser.id,
          nodeId,
          nodeId.startsWith('spouse') ? 'spouse' : nodeId.startsWith('child') ? 'child' : 'member',
        );

        // Keep the legacy marker in sync for code paths not yet migrated —
        // but never on the anchor itself and never pointing a tree at itself.
        const linkedTree = await this.prisma.familyTree.findFirst({
          where: { userId: linkedUser.id },
          orderBy: { createdAt: 'asc' },
        });
        if (joinedFamilyNode && identity.slug && linkedTree && linkedTree.id !== tree.id && linkedTree.slug !== identity.slug) {
          const linkedConfig = (linkedTree.layoutConfig as any) ?? {};
          await this.prisma.familyTree.update({
            where: { id: linkedTree.id },
            data: { layoutConfig: { ...linkedConfig, sharedFamilySlug: identity.slug } as any },
          });
          linkedTreeSlug = identity.slug;
        }
      } catch (err) {
        this.logger.error(`Failed to attach linked user ${linkedUser.id} to family node ${tree.id}: ${err}`);
      }
    }

    if (opts.firstLink) {
      this.gamification.awardNetworkAddPoints(tree.userId, linkedUser.id).catch((err) => {
        this.logger.error(`Failed to award network_add points: ${err}`);
      });
    }

    return {
      treeId: updated.id,
      slug: identity.slug,
      nodeId,
      member: layout[nodeId],
      joinedFamilyNode,
      synced: {
        name: linkedUser.name,
        avatar: linkedUser.avatar,
        email: linkedUser.email,
        phone: linkedUser.phone,
        linkedTreeSlug,
      },
    };
  }
}
