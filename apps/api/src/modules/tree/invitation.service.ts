import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/database/prisma.service';
import { EmailService } from '../notification/email.service';
import { NotificationService } from '../notification/notification.service';
import { WhatsappService } from '../notification/whatsapp.service';
import { InviteMemberDto } from './dto/invite-member.dto';
import { GraphSyncService } from '../genealogy/graph-sync.service';
import { buildConnectedLayout, isLayoutEmpty, type LayoutMembers } from './tree-layout.util';
import { TreeAccessService } from './tree-access.service';
import { PublicPageService } from './public-page.service';
import { FamilyNodeService } from './family-node.service';
import { LinkService } from './link.service';

/** Invitations, family connection requests, hub connections and onboarding search. */
@Injectable()
export class InvitationService {
  private readonly logger = new Logger(InvitationService.name);

  constructor(
    private prisma: PrismaService,
    private email: EmailService,
    private config: ConfigService,
    private notifications: NotificationService,
    private whatsapp: WhatsappService,
    private graphSync: GraphSyncService,
    private access: TreeAccessService,
    private publicPages: PublicPageService,
    private familyNodes: FamilyNodeService,
    private links: LinkService,
  ) {}

  // ─── INVITATIONS ────────────────────────────────────────────

  /**
   * Send an email invitation for a node in the current user's default tree.
   * Works with the config-driven layout (no explicit treeId needed).
   */
  async inviteByEmail(userId: string, dto: InviteMemberDto) {
    if (!dto.email) throw new BadRequestException('Email harus diisi');
    const tree = await this.access.getOrCreateDefaultTree(userId);
    return this.createInvitation(tree.id, userId, dto);
  }

  async createInvitation(treeId: string, userId: string, dto: InviteMemberDto, roles?: string[]) {
    await this.access.ensureTreeOwner(treeId, userId, roles);

    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Email atau nomor telepon harus diisi');
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 days

    const invitation = await this.prisma.treeInvitation.create({
      data: {
        treeId,
        email: dto.email,
        phone: dto.phone,
        nodeId: dto.nodeId,
        message: dto.message,
        token,
        expiresAt,
      },
    });

    // Auto-generate a public link token so the invitee can view the family page
    const tree = await this.prisma.familyTree.findUnique({ where: { id: treeId }, select: { slug: true } });
    let publicLinkToken: string | null = null;
    if (tree?.slug) {
      const plt = await this.publicPages.generatePublicLinkToken(userId, tree.slug);
      publicLinkToken = plt.token;
    }

    // Fire the email (best-effort — EmailService logs when SMTP is unset).
    if (dto.email) {
      try {
        const [treeRow, inviter] = await Promise.all([
          this.prisma.familyTree.findUnique({ where: { id: treeId }, select: { name: true } }),
          this.prisma.user.findUnique({ where: { id: userId }, select: { name: true, avatar: true } }),
        ]);
        const webUrl = this.config.get('WEB_URL', 'http://localhost:3000');
        const acceptUrl = `${webUrl}/invite/${token}`;
        await this.email.sendTreeInvitationEmail(
          dto.email,
          inviter?.name || 'Seseorang',
          treeRow?.name || 'Keluarga',
          acceptUrl,
          dto.message,
          inviter?.avatar || null,
          webUrl,
        );
      } catch (err) {
        this.logger.error(`Failed to send invitation email: ${err}`);
      }
    }

    // Fire WhatsApp invitation (best-effort — WhatsappService logs when FONNTE_API_KEY is unset).
    if (dto.phone) {
      try {
        const [treeRow, inviter] = await Promise.all([
          this.prisma.familyTree.findUnique({ where: { id: treeId }, select: { name: true } }),
          this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
        ]);
        const webUrl = this.config.get('WEB_URL', 'http://localhost:3000');
        const acceptUrl = `${webUrl}/invite/${token}`;
        this.whatsapp
          .sendTreeInvitation(dto.phone, inviter?.name || 'Seseorang', treeRow?.name || 'Keluarga', acceptUrl, dto.message)
          .catch((err) => this.logger.error(`Failed to send WA invitation: ${err}`));
      } catch (err) {
        this.logger.error(`Failed to prepare WA invitation: ${err}`);
      }
    }

    // Create in-app notification if the invitee has an account (by email or phone)
    let invitee: { id: string } | null = null;
    if (dto.email) {
      invitee = await this.prisma.user.findFirst({ where: { email: { equals: dto.email, mode: 'insensitive' } } });
    }
    if (!invitee && dto.phone) {
      invitee = await this.prisma.user.findFirst({ where: { phone: dto.phone } });
    }
    if (invitee) {
      const tree = await this.prisma.familyTree.findUnique({ where: { id: treeId }, select: { name: true } });
      const inviter = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
      this.notifications.create({
        userId: invitee.id,
        type: 'TREE_INVITATION' as any,
        title: 'Undangan Silsilah Keluarga',
        message: `${inviter?.name || 'Seseorang'} mengundang Anda ke silsilah "${tree?.name || 'Keluarga'}".`,
        data: { invitationId: invitation.id, token, treeId },
      }).catch(() => {});
      this.notifications.sendPushSafe(invitee.id, 'Undangan Silsilah', `${inviter?.name || 'Seseorang'} mengundang Anda ke silsilah keluarga`).catch(() => {});
    }

    return { ...invitation, publicLinkToken };
  }

  /**
   * Onboarding flow: user found a family member via search and wants to connect.
   * Creates an invitation with the relationship info and notifies the target user.
   * The target user can accept/reject the connection from their notifications.
   */
  async requestFamilyConnection(
    userId: string,
    targetUserId: string,
    relationship: string,
    note?: string,
  ) {
    const tree = await this.access.getOrCreateDefaultTree(userId);
    const requester = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true, avatar: true } });
    const target = await this.prisma.user.findUnique({ where: { id: targetUserId }, select: { id: true, name: true, email: true, phone: true } });

    if (!target) throw new NotFoundException('Pengguna tidak ditemukan');
    if (targetUserId === userId) throw new BadRequestException('Tidak bisa menghubungkan ke diri sendiri');

    // Check for existing pending invitation to this user for this tree
    const existing = await this.prisma.treeInvitation.findFirst({
      where: { treeId: tree.id, email: target.email ?? undefined, status: 'PENDING' },
    });
    if (existing) throw new BadRequestException('Permintaan koneksi sudah dikirim sebelumnya');

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30); // 30 days for connection requests

    const invitation = await this.prisma.treeInvitation.create({
      data: {
        treeId: tree.id,
        email: target.email,
        phone: target.phone,
        nodeId: relationship, // Store relationship type here for connection requests
        message: note || `Saya adalah ${relationship} Anda. Yuk verifikasi koneksi keluarga kita.`,
        token,
        expiresAt,
      },
    });

    // Notify the target user. `relationship` is the requester's own role
    // ("Anda adalah apa bagi X?"), so the label is used as-is.
    const RELATIONSHIP_LABELS: Record<string, string> = {
      'anak': 'anak',
      'pasangan': 'pasangan (suami/istri)',
      'ayah': 'ayah',
      'ibu': 'ibu',
      'orangtua': 'orang tua',
      'saudara': 'saudara (kakak/adik)',
      'kakek-nenek': 'kakek/nenek',
      'cucu': 'cucu',
      'paman-bibi': 'paman/bibi',
      'keponakan': 'keponakan',
    };
    const relLabel = RELATIONSHIP_LABELS[relationship] || relationship;

    this.notifications.create({
      userId: target.id,
      type: 'TREE_INVITATION' as any,
      title: 'Permintaan Koneksi Keluarga',
      message: `${requester?.name || 'Seseorang'} mengklaim sebagai ${relLabel} Anda. Periksa dan konfirmasi koneksi ini.`,
      data: { invitationId: invitation.id, token, treeId: tree.id, relationship },
    }).catch(() => {});
    this.notifications.sendPushSafe(
      target.id,
      'Permintaan Koneksi Keluarga',
      `${requester?.name || 'Seseorang'} mengklaim sebagai ${relLabel} Anda`,
    ).catch(() => {});

    return { message: 'Permintaan koneksi dikirim. Anda dapat melanjutkan sambil menunggu konfirmasi.', invitationId: invitation.id };
  }

  async getInvitations(treeId: string, userId: string, roles?: string[]) {
    await this.access.ensureTreeOwner(treeId, userId, roles);

    return this.prisma.treeInvitation.findMany({
      where: { treeId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async acceptInvitation(token: string, userId: string) {
    const invitation = await this.prisma.treeInvitation.findUnique({
      where: { token },
      include: { tree: true },
    });

    if (!invitation) throw new NotFoundException('Undangan tidak ditemukan');
    if (invitation.status !== 'PENDING') throw new BadRequestException('Undangan sudah digunakan');
    if (invitation.expiresAt < new Date()) throw new BadRequestException('Undangan sudah kadaluarsa');

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    // Check if user is already a member
    const existing = await this.prisma.familyMember.findFirst({
      where: { treeId: invitation.treeId, userId },
    });
    if (existing) throw new BadRequestException('Anda sudah menjadi anggota pohon ini');

    // Create member + accept invitation in transaction
    const [member] = await this.prisma.$transaction([
      this.prisma.familyMember.create({
        data: {
          treeId: invitation.treeId,
          userId,
          name: user.name,
          email: user.email,
          phone: user.phone,
        },
      }),
      this.prisma.treeInvitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED' },
      }),
    ]);

    // Return tree info so frontend can redirect to the correct tree
    const tree = invitation.tree;
    const identity = await this.familyNodes.ensureIdentity(tree);
    this.graphSync.syncTreeInBackground(tree.id);

    // Notify tree owner that invitation was accepted
    this.notifications.create({
      userId: tree.userId,
      type: 'MEMBER_ADDED' as any,
      title: 'Anggota Baru Bergabung',
      message: `${user.name} telah menerima undangan dan bergabung ke silsilah "${tree.name}".`,
      data: { treeId: tree.id, memberId: member.id, userId },
    }).catch(() => {});
    this.notifications.sendPushSafe(tree.userId, 'Anggota Baru', `${user.name} bergabung ke silsilah Anda`).catch(() => {});

    // An invitation for a specific circle: accepting it IS the target's consent,
    // so link the accepter to that circle (if it is still free).
    const invitedNode = invitation.nodeId
      ? ((tree.layoutMembers as LayoutMembers) ?? {})[invitation.nodeId]
      : undefined;
    if (invitation.nodeId && invitedNode && invitation.nodeId !== 'self') {
      try {
        let linked = false;
        const updated = await this.access.updateLayoutAtomically(tree.id, (_t, layout) => {
          const node = layout[invitation.nodeId!];
          const taken = node?.linkedUserId || node?.claimedByUserId;
          const elsewhere = Object.entries(layout).some(
            ([id, m]) => id !== invitation.nodeId && (m?.linkedUserId === userId || m?.claimedByUserId === userId),
          );
          if (!node || (taken && taken !== userId) || elsewhere || userId === tree.userId) return layout;
          linked = true;
          const next: Record<string, any> = { ...node, linkedUserId: userId, verified: true };
          delete next.pendingLinkUserId;
          return { ...layout, [invitation.nodeId!]: next };
        });
        if (linked) await this.links.attachLinkedUser(updated, invitation.nodeId, { firstLink: true });
      } catch (err) {
        this.logger.error(`Failed to link accepter ${userId} to node ${invitation.nodeId}: ${err}`);
      }
      return { message: 'Undangan diterima', member, treeId: tree.id, slug: identity.slug };
    }

    // Connection request: `nodeId` holds the requester's relationship instead.
    const relationship = invitation.nodeId;
    if (relationship && relationship !== 'self') {
      try {
        await this.syncConnectedTree(userId, tree, relationship);
        this.logger.log(`Synced tree for user ${userId} as "${relationship}" of tree ${tree.id}`);
      } catch (err) {
        this.logger.error(`Failed to sync connected tree: ${err}`);
      }
    }

    return { message: 'Undangan diterima', member, treeId: tree.id, slug: identity.slug };
  }

  /**
   * Seed the accepter's tree from an accepted connection request.
   *
   * `relationship` is the INVITER's role towards the accepter (the request form
   * asks "Anda adalah apa bagi X?"). The accepter's tree is only seeded when it
   * is still empty — an existing tree is never overwritten; the accepter is
   * notified to add the inviter themselves instead. Third-party account links
   * are never copied, and the accepter only joins the inviter's household when
   * they are the inviter's spouse or (unmarried) child.
   */
  private async syncConnectedTree(
    accepterId: string,
    inviterTree: { id: string; userId: string; name: string; layoutConfig: any; layoutMembers: any },
    relationship: string,
  ) {
    const accepter = await this.prisma.user.findUnique({
      where: { id: accepterId },
      select: { id: true, name: true, avatar: true },
    });
    if (!accepter) return;

    const existing = await this.prisma.familyTree.findFirst({ where: { userId: accepterId }, orderBy: { createdAt: 'asc' } });
    const inviterName = ((inviterTree.layoutMembers as LayoutMembers) ?? {}).self?.name || 'Pengundang';

    if (existing && !isLayoutEmpty(existing.layoutConfig, existing.layoutMembers)) {
      this.notifications.create({
        userId: accepterId,
        type: 'SYSTEM' as any,
        title: 'Tambahkan ke silsilah Anda',
        message: `Koneksi dengan ${inviterName} diterima. Silsilah Anda sudah berisi data, jadi tidak diubah otomatis — tambahkan ${inviterName} ke lingkaran yang sesuai di /tree.`,
        data: { kind: 'CONNECTION_ACCEPTED', inviterTreeId: inviterTree.id, relationship },
      }).catch(() => {});
      this.logger.log(`Connection accepted by ${accepterId}: existing tree ${existing.id} left untouched`);
      return;
    }

    const built = buildConnectedLayout({
      relationship,
      inviterUserId: inviterTree.userId,
      inviterConfig: (inviterTree.layoutConfig as Record<string, any>) ?? {},
      inviterMembers: (inviterTree.layoutMembers as LayoutMembers) ?? {},
      accepter,
    });
    if (!built) {
      this.logger.log(`Connection "${relationship}" accepted by ${accepterId}: placement left to the user`);
      return;
    }

    const accepterTree = existing ?? (await this.access.getOrCreateOwnedTree(accepterId));
    await this.prisma.familyTree.update({
      where: { id: accepterTree.id },
      data: {
        layoutConfig: { ...((accepterTree.layoutConfig as any) ?? {}), ...built.config, sharedFamilySlug: null } as any,
        layoutMembers: built.members as any,
      },
    });
    this.graphSync.syncTreeInBackground(accepterTree.id);

    if (built.joinsInviterHousehold) {
      await this.familyNodes.joinFamilyNode(
        inviterTree.id,
        accepterId,
        built.inviterSideNodeId ?? 'self',
        relationship === 'pasangan' ? 'spouse' : 'child',
      ).catch((err) => this.logger.error(`Failed to join family node: ${err}`));
    }
  }

  async cancelInvitation(treeId: string, invitationId: string, userId: string, roles?: string[]) {
    await this.access.ensureTreeOwner(treeId, userId, roles);

    const invitation = await this.prisma.treeInvitation.findFirst({
      where: { id: invitationId, treeId },
    });
    if (!invitation) throw new NotFoundException('Undangan tidak ditemukan');
    if (invitation.status !== 'PENDING') throw new BadRequestException('Hanya undangan pending yang bisa dibatalkan');

    return this.prisma.treeInvitation.update({
      where: { id: invitationId },
      data: { status: 'CANCELLED' },
    });
  }

  // ─── HUB CONNECTIONS ────────────────────────────────────────

  async requestHubConnection(
    sourceTreeId: string,
    targetTreeId: string,
    userId: string,
    type: 'MARRIAGE' | 'SIBLING' | 'PARENT_CHILD' | 'EXTENDED',
    roles?: string[],
  ) {
    await this.access.ensureTreeOwner(sourceTreeId, userId, roles);

    if (sourceTreeId === targetTreeId) {
      throw new BadRequestException('Tidak bisa menghubungkan pohon ke dirinya sendiri');
    }

    const targetTree = await this.prisma.familyTree.findUnique({ where: { id: targetTreeId } });
    if (!targetTree) throw new NotFoundException('Pohon target tidak ditemukan');

    const existing = await this.prisma.familyHubConnection.findFirst({
      where: {
        OR: [
          { sourceTreeId, targetTreeId },
          { sourceTreeId: targetTreeId, targetTreeId: sourceTreeId },
        ],
      },
    });
    if (existing) throw new BadRequestException('Koneksi sudah ada');

    return this.prisma.familyHubConnection.create({
      data: { sourceTreeId, targetTreeId, type },
    });
  }

  async getHubConnections(treeId: string) {
    return this.prisma.familyHubConnection.findMany({
      where: {
        OR: [{ sourceTreeId: treeId }, { targetTreeId: treeId }],
      },
      include: {
        sourceTree: { select: { id: true, name: true, userId: true } },
        targetTree: { select: { id: true, name: true, userId: true } },
      },
    });
  }

  async respondHubConnection(connectionId: string, userId: string, accept: boolean) {
    const connection = await this.prisma.familyHubConnection.findUnique({
      where: { id: connectionId },
      include: { targetTree: true },
    });
    if (!connection) throw new NotFoundException('Koneksi tidak ditemukan');
    if (connection.targetTree.userId !== userId) throw new ForbiddenException('Hanya pemilik pohon target yang bisa merespons');
    if (connection.status !== 'PENDING') throw new BadRequestException('Koneksi sudah direspons');

    return this.prisma.familyHubConnection.update({
      where: { id: connectionId },
      data: { status: accept ? 'ACCEPTED' : 'REJECTED' },
    });
  }

  // ─── ONBOARDING SEARCH & PENDING INVITATIONS ──────────────────

  async searchUsersAndFamilies(query: string, currentUserId: string) {
    const q = query.trim();
    if (q.length < 3) return { users: [], families: [] };

    const users = await this.prisma.user.findMany({
      where: {
        id: { not: currentUserId },
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { username: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        name: true,
        username: true,
        avatar: true,
        email: true,
      },
      take: 10,
    });

    return {
      users: users.map((u) => ({ ...u, type: 'user' as const })),
      families: [],
    };
  }

  async getPendingInvitations(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    const invitations = await this.prisma.treeInvitation.findMany({
      where: {
        status: 'PENDING',
        email: { equals: user.email, mode: 'insensitive' },
        expiresAt: { gt: new Date() },
      },
      include: {
        tree: {
          select: {
            id: true,
            name: true,
            slug: true,
            user: { select: { id: true, name: true, avatar: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return invitations.map((inv) => ({
      id: inv.id,
      token: inv.token,
      message: inv.message,
      createdAt: inv.createdAt,
      tree: inv.tree,
    }));
  }
}
