import {
  Controller, Get, Post, Put, Delete, Patch,
  Param, Body, Query, UseGuards, Req, ForbiddenException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { JwtService } from '@nestjs/jwt';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TreeService } from './tree.service';
import { PublicPageService } from './public-page.service';
import { FamilyNodeService } from './family-node.service';
import { LinkService } from './link.service';
import { ConsentService } from './consent.service';
import { ClaimService } from './claim.service';
import { InvitationService } from './invitation.service';
import { FamilyUnitService } from '../genealogy/family-unit.service';
import { CreateTreeDto } from './dto/create-tree.dto';
import { UpdateTreeDto } from './dto/update-tree.dto';
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { UpdateCardStyleDto } from './dto/card-style.dto';
import { InviteMemberDto } from './dto/invite-member.dto';
import { SaveLayoutDto } from './dto/save-layout.dto';
import { SaveFamilyNodeSliceDto } from './dto/family-node-slice.dto';
import { SetSlugDto } from './dto/set-slug.dto';
import { RequestConsentDto, RespondConsentDto } from './dto/consent.dto';
import { ClaimNodeDto } from './dto/claim-node.dto';
import { CreateEarlyAccessDto } from './dto/early-access.dto';
import { RespondLinkRequestDto } from './dto/link-request.dto';

const requireAdmin = (roles?: string[]) => {
  if (!roles?.some((r) => ['admin', 'super_admin'].includes(r))) throw new ForbiddenException('Akses ditolak');
};

// ─── AUTHENTICATED TREE ENDPOINTS ─────────────────────────────

@ApiTags('Family Tree')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('trees')
export class TreeController {
  constructor(
    private readonly treeService: TreeService,
    private readonly publicPages: PublicPageService,
    private readonly familyNodes: FamilyNodeService,
    private readonly links: LinkService,
    private readonly consents: ConsentService,
    private readonly claims: ClaimService,
    private readonly invitations: InvitationService,
  ) {}

  // ─── TREE CRUD ──────────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'Get all trees for current user' })
  async findAll(@CurrentUser('id') userId: string) {
    return this.treeService.findAll(userId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new family tree (auto-adds creator as first member)' })
  async create(@CurrentUser('id') userId: string, @Body() dto: CreateTreeDto) {
    return this.treeService.create(userId, dto);
  }

  // ─── EXPLORER LAYOUT (cross-device sync) ────────────────────
  // NOTE: must be declared before ':id' routes so 'layout' is not
  // captured as a tree id parameter.

  @Get('layout')
  @ApiOperation({ summary: 'Get the config-driven explorer layout for the current user' })
  async getLayout(@CurrentUser('id') userId: string) {
    return this.treeService.getLayout(userId);
  }

  @Put('layout')
  @ApiOperation({ summary: 'Save the config-driven explorer layout for the current user' })
  async saveLayout(@CurrentUser('id') userId: string, @Body() dto: SaveLayoutDto) {
    return this.treeService.saveLayout(userId, dto.config, dto.members, dto.baseUpdatedAt);
  }

  @Get('link-requests/incoming')
  @ApiOperation({ summary: 'Pending requests asking the current user to confirm they are a circle in someone\'s tree' })
  async getIncomingLinkRequests(@CurrentUser('id') userId: string) {
    return this.links.getIncomingLinkRequests(userId);
  }

  @Patch('link-requests/:requestId')
  @ApiOperation({ summary: 'Approve or reject being linked to a circle (target account only)' })
  async respondLinkRequest(
    @Param('requestId') requestId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: RespondLinkRequestDto,
  ) {
    return this.links.respondLinkRequest(userId, requestId, dto.approve);
  }

  @Post('sync-linked-user/:nodeId')
  @ApiOperation({ summary: 'Sync avatar and info from linked user account into member node' })
  async syncLinkedUser(@CurrentUser('id') userId: string, @Param('nodeId') nodeId: string) {
    return this.links.syncLinkedUser(userId, nodeId);
  }

  @Post('recover-slugs')
  @ApiOperation({ summary: 'Recover slugs for trees that had them wiped (admin only)' })
  async recoverSlugs(@CurrentUser('roles') roles?: string[]) {
    requireAdmin(roles);
    return this.familyNodes.recoverSlugs();
  }

  @Post('backfill-family-nodes')
  @ApiOperation({ summary: 'Derive FamilyNodeMember rows from existing links so each household shares one slug (admin only)' })
  async backfillFamilyNodes(@CurrentUser('roles') roles?: string[]) {
    requireAdmin(roles);
    return this.familyNodes.backfillFamilyNodeMembers();
  }

  @Post('repair-family-links')
  @ApiOperation({ summary: 'Repair links/memberships damaged by the old linking rules (admin only; dry-run unless ?apply=true)' })
  @ApiQuery({ name: 'apply', required: false, type: Boolean })
  async repairFamilyLinks(@CurrentUser('roles') roles?: string[], @Query('apply') apply?: string) {
    requireAdmin(roles);
    return this.familyNodes.repairFamilyLinks(apply === 'true');
  }

  // ─── FAMILY NODE (shared household page) ────────────────────

  @Put('family-node/slice')
  @ApiOperation({ summary: 'Write back the caller\'s own slice of the shared Family Node layout' })
  async saveFamilyNodeSlice(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] = [],
    @Body() dto: SaveFamilyNodeSliceDto,
  ) {
    return this.familyNodes.saveFamilyNodeSlice(userId, dto.members, roles);
  }

  @Delete('family-node/membership')
  @ApiOperation({ summary: 'Leave the current Family Node (the caller gets their own family page again)' })
  async leaveFamilyNode(@CurrentUser('id') userId: string) {
    const res = await this.familyNodes.leaveFamilyNode(userId);
    return { message: 'Anda telah keluar dari Family Node', ...res };
  }

  @Get('me/links')
  @ApiOperation({ summary: "Circles in other people's trees tied to my account (F2-08)" })
  async myLinks(@CurrentUser('id') userId: string) {
    return this.familyNodes.myLinks(userId);
  }

  @Delete('me/links/:treeId/:nodeId')
  @ApiOperation({ summary: 'Release my account from a circle in someone else\'s tree ("ini bukan saya lagi")' })
  async releaseMyLink(@CurrentUser('id') userId: string, @Param('treeId') treeId: string, @Param('nodeId') nodeId: string) {
    return this.familyNodes.releaseMyLink(userId, treeId, nodeId);
  }

  @Put('slug')
  @ApiOperation({ summary: 'Manually create or update the family slug' })
  async setSlug(@CurrentUser('id') userId: string, @Body() dto: SetSlugDto) {
    return this.treeService.setSlug(userId, dto.slug);
  }

  // ─── GUARDIANSHIP CONSENT ───────────────────────────────────
  // NOTE: declared before ':id' routes so 'consents' is not captured as a
  // tree id parameter.

  @Get('consents')
  @ApiOperation({ summary: 'List consent requests created by the current user (with statuses)' })
  async getTreeConsents(@CurrentUser('id') userId: string) {
    return this.consents.getTreeConsents(userId);
  }

  @Post('consents')
  @ApiOperation({ summary: 'Request permission to manage a living member\'s sub-tree' })
  async requestConsent(@CurrentUser('id') userId: string, @Body() dto: RequestConsentDto) {
    return this.consents.requestConsent(userId, dto);
  }

  @Get('consents/incoming')
  @ApiOperation({ summary: 'List pending consent requests addressed to the current user' })
  async getIncomingConsents(@CurrentUser('id') userId: string) {
    return this.consents.getIncomingConsents(userId);
  }

  @Patch('consents/:consentId')
  @ApiOperation({ summary: 'Grant or reject a consent request (target only)' })
  async respondConsent(
    @Param('consentId') consentId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: RespondConsentDto,
  ) {
    return this.consents.respondConsent(userId, consentId, dto.grant);
  }

  @Delete('consents/:consentId')
  @ApiOperation({ summary: 'Revoke/cancel a consent (target or requester)' })
  async revokeConsent(@Param('consentId') consentId: string, @CurrentUser('id') userId: string) {
    return this.consents.revokeConsent(userId, consentId);
  }

  @Post('invite')
  @ApiOperation({ summary: 'Send an email invitation for a node in the default tree' })
  async inviteByEmail(@CurrentUser('id') userId: string, @Body() dto: InviteMemberDto) {
    return this.invitations.inviteByEmail(userId, dto);
  }

  @Post('connect-request')
  @ApiOperation({ summary: 'Onboarding: request family connection with a found user' })
  async requestFamilyConnection(
    @CurrentUser('id') userId: string,
    @Body() body: { targetUserId: string; relationship: string; note?: string },
  ) {
    return this.invitations.requestFamilyConnection(userId, body.targetUserId, body.relationship, body.note);
  }

  @Post('claim')
  @ApiOperation({ summary: 'Claim an unclaimed node on a public family tree ("Apakah ini Anda?")' })
  async claimNode(@CurrentUser('id') userId: string, @Body() dto: ClaimNodeDto) {
    return this.claims.claimNode(userId, dto.slug, dto.nodeId);
  }

  @Post('public-link')
  @ApiOperation({ summary: 'Generate a time-limited token for a public family/profile page link' })
  async generatePublicLink(
    @CurrentUser('id') userId: string,
    @Body() body: { slug: string; username?: string },
  ) {
    return this.publicPages.generatePublicLinkToken(userId, body.slug, body.username);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search users and families by name (min 3 chars)' })
  @ApiQuery({ name: 'q', required: true, type: String })
  async search(@CurrentUser('id') userId: string, @Query('q') q: string) {
    return this.invitations.searchUsersAndFamilies(q, userId);
  }

  @Get('invitations/pending')
  @ApiOperation({ summary: 'Get pending invitations for the current user' })
  async getPendingInvitations(@CurrentUser('id') userId: string) {
    return this.invitations.getPendingInvitations(userId);
  }

  // ─── SUPER USER ENDPOINTS ───────────────────────────────────

  @Get('super-user/nodes')
  @ApiOperation({ summary: 'Get all nodes created by super_user (with full member info)' })
  async getSuperUserNodes(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[]) {
    return this.treeService.getSuperUserNodes(userId, roles);
  }

  @Get('super-user/claims')
  @ApiOperation({ summary: 'Get all node claims on trees owned by the current user' })
  async getPendingClaims(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[]) {
    return this.claims.getPendingClaims(userId, roles);
  }

  @Patch('super-user/claims/:claimId')
  @ApiOperation({ summary: 'Approve or reject a node claim (tree owner only)' })
  async respondToClaim(
    @Param('claimId') claimId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
    @Body() body: { approve: boolean },
  ) {
    return this.claims.respondToClaim(claimId, userId, roles, body.approve);
  }

  @Get('claims/me')
  @ApiOperation({ summary: 'Get current user\'s own claims with statuses' })
  async getMyClaims(@CurrentUser('id') userId: string) {
    return this.claims.getMyClaims(userId);
  }

  @Get('family-node/:id')
  @ApiOperation({ summary: 'Get Family Node profile data (for edit page)' })
  async getFamilyNode(@Param('id') id: string, @CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[]) {
    return this.familyNodes.getFamilyNode(id, userId, roles);
  }

  @Post('early-access/:nodeId')
  @ApiOperation({ summary: 'Super User creates email+password early access for a layout node' })
  async createEarlyAccessForNode(
    @Param('nodeId') nodeId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
    @Body() dto: CreateEarlyAccessDto,
  ) {
    return this.treeService.createEarlyAccessForNode(userId, roles, nodeId, dto.email, dto.password, dto.phone);
  }

  @Post(':id/members/:memberId/early-access')
  @ApiOperation({ summary: 'Super User creates email+password account for a family member node' })
  async createEarlyAccess(
    @Param('id') treeId: string,
    @Param('memberId') memberId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
    @Body() dto: CreateEarlyAccessDto,
  ) {
    return this.treeService.createEarlyAccess(treeId, memberId, userId, roles, dto.email, dto.password, dto.phone);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a family tree by ID (with members)' })
  async findOne(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.treeService.findOne(id, userId);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a family tree' })
  async update(@Param('id') id: string, @CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[], @Body() dto: UpdateTreeDto) {
    return this.treeService.update(id, userId, dto, roles);
  }

  @Put(':id/slug')
  @ApiOperation({ summary: 'Set slug on a specific family tree (Family Node page)' })
  async setSlugForTree(@Param('id') id: string, @CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[], @Body() dto: SetSlugDto) {
    return this.treeService.setSlugForTree(id, userId, dto.slug, roles);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a family tree and all its members' })
  async remove(@Param('id') id: string, @CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[]) {
    return this.treeService.remove(id, userId, roles);
  }

  // ─── MEMBERS ────────────────────────────────────────────────

  @Get(':id/members')
  @ApiOperation({ summary: 'Get all members of a tree' })
  async getMembers(@Param('id') treeId: string, @CurrentUser('id') userId: string) {
    return this.treeService.getMembers(treeId, userId);
  }

  @Post(':id/members')
  @ApiOperation({ summary: 'Add a member to a tree' })
  async addMember(
    @Param('id') treeId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
    @Body() dto: CreateMemberDto,
  ) {
    return this.treeService.addMember(treeId, userId, dto, roles);
  }

  @Get(':id/members/:memberId')
  @ApiOperation({ summary: 'Get a specific member' })
  async getMember(@Param('id') treeId: string, @Param('memberId') memberId: string) {
    return this.treeService.getMember(treeId, memberId);
  }

  @Put(':id/members/:memberId')
  @ApiOperation({ summary: 'Update a member' })
  async updateMember(
    @Param('id') treeId: string,
    @Param('memberId') memberId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
    @Body() dto: UpdateMemberDto,
  ) {
    return this.treeService.updateMember(treeId, memberId, userId, dto, roles);
  }

  @Delete(':id/members/:memberId')
  @ApiOperation({ summary: 'Remove a member (must have no children)' })
  async removeMember(
    @Param('id') treeId: string,
    @Param('memberId') memberId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
  ) {
    return this.treeService.removeMember(treeId, memberId, userId, roles);
  }

  // ─── CARD STYLE ─────────────────────────────────────────────

  @Put(':id/card-style')
  @ApiOperation({ summary: 'Update tree card style (create or update)' })
  async updateCardStyle(
    @Param('id') treeId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
    @Body() dto: UpdateCardStyleDto,
  ) {
    return this.treeService.updateCardStyle(treeId, userId, dto, roles);
  }

  // ─── INVITATIONS ────────────────────────────────────────────

  @Get(':id/invitations')
  @ApiOperation({ summary: 'Get all invitations for a tree' })
  async getInvitations(@Param('id') treeId: string, @CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[]) {
    return this.invitations.getInvitations(treeId, userId, roles);
  }

  @Post(':id/invitations')
  @ApiOperation({ summary: 'Invite someone to join a tree via email or phone' })
  async createInvitation(
    @Param('id') treeId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
    @Body() dto: InviteMemberDto,
  ) {
    return this.invitations.createInvitation(treeId, userId, dto, roles);
  }

  @Delete(':id/invitations/:invitationId')
  @ApiOperation({ summary: 'Cancel a pending invitation' })
  async cancelInvitation(
    @Param('id') treeId: string,
    @Param('invitationId') invitationId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
  ) {
    return this.invitations.cancelInvitation(treeId, invitationId, userId, roles);
  }

  @Post('invitations/:token/accept')
  @ApiOperation({ summary: 'Accept a tree invitation' })
  async acceptInvitation(@Param('token') token: string, @CurrentUser('id') userId: string) {
    return this.invitations.acceptInvitation(token, userId);
  }

  // ─── HUB CONNECTIONS ────────────────────────────────────────

  @Get(':id/connections')
  @ApiOperation({ summary: 'Get hub connections for a tree' })
  async getHubConnections(@Param('id') treeId: string) {
    return this.invitations.getHubConnections(treeId);
  }

  @Post(':id/connections')
  @ApiOperation({ summary: 'Request a hub connection to another tree' })
  async requestHubConnection(
    @Param('id') sourceTreeId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[],
    @Body() body: { targetTreeId: string; type: 'MARRIAGE' | 'SIBLING' | 'PARENT_CHILD' | 'EXTENDED' },
  ) {
    return this.invitations.requestHubConnection(sourceTreeId, body.targetTreeId, userId, body.type, roles);
  }

  @Patch('connections/:connectionId')
  @ApiOperation({ summary: 'Accept or reject a hub connection request' })
  async respondHubConnection(
    @Param('connectionId') connectionId: string,
    @CurrentUser('id') userId: string,
    @Body() body: { accept: boolean },
  ) {
    return this.invitations.respondHubConnection(connectionId, userId, body.accept);
  }

  // ─── GRAPH & TRAVERSAL ─────────────────────────────────────

  @Get(':id/graph')
  @ApiOperation({ summary: 'Get family graph (nodes + edges) for visualization' })
  async getFamilyGraph(@Param('id') treeId: string, @CurrentUser('id') userId: string) {
    return this.treeService.getFamilyGraph(treeId, userId);
  }

  @Get(':id/members/:memberId/ancestors')
  @ApiOperation({ summary: 'Get ancestors of a member' })
  @ApiQuery({ name: 'maxDepth', required: false, type: Number })
  async getAncestors(
    @Param('id') treeId: string,
    @Param('memberId') memberId: string,
    @Query('maxDepth') maxDepth?: string,
  ) {
    return this.treeService.getAncestors(treeId, memberId, maxDepth ? parseInt(maxDepth) : 10);
  }

  @Get(':id/members/:memberId/descendants')
  @ApiOperation({ summary: 'Get descendants of a member' })
  @ApiQuery({ name: 'maxDepth', required: false, type: Number })
  async getDescendants(
    @Param('id') treeId: string,
    @Param('memberId') memberId: string,
    @Query('maxDepth') maxDepth?: string,
  ) {
    return this.treeService.getDescendants(treeId, memberId, maxDepth ? parseInt(maxDepth) : 10);
  }

  @Get(':id/statistics')
  @ApiOperation({ summary: 'Get tree statistics (total, gender, generations, etc.)' })
  async getStatistics(@Param('id') treeId: string, @CurrentUser('id') userId: string) {
    return this.treeService.getStatistics(treeId, userId);
  }
}

// ─── PUBLIC TREE ENDPOINTS ────────────────────────────────────

@ApiTags('Public Family Trees')
@Controller('public/trees')
export class PublicTreeController {
  constructor(
    private readonly treeService: TreeService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Browse public family trees' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async findPublicTrees(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.treeService.findPublicTrees(
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'View a public family tree' })
  async findOne(@Param('id') id: string) {
    return this.treeService.findOne(id);
  }

  @Get(':id/graph')
  @ApiOperation({ summary: 'Get public family graph for visualization' })
  async getFamilyGraph(@Param('id') treeId: string) {
    return this.treeService.getFamilyGraph(treeId);
  }

  @Get(':id/statistics')
  @ApiOperation({ summary: 'Get public tree statistics' })
  async getStatistics(@Param('id') treeId: string) {
    return this.treeService.getStatistics(treeId);
  }
}

// ─── PUBLIC FAMILY / PROFILE PAGES (by slug) ──────────────────

@ApiTags('Public Family Pages')
@Controller('public/family')
export class PublicFamilyController {
  constructor(
    private readonly jwtService: JwtService,
    private readonly units: FamilyUnitService,
    private readonly publicPages: PublicPageService,
  ) {}

  /** Extract userId from Bearer token if present and valid. */
  private extractUserId(req: any): string | null {
    const authHeader = req.headers?.authorization;
    if (!authHeader?.startsWith('Bearer ')) return null;
    try {
      const payload = this.jwtService.verify(authHeader.slice(7));
      return payload?.sub || payload?.userId || null;
    } catch {
      return null;
    }
  }

  @Get('profile/:username')
  @ApiOperation({ summary: 'Get a personal profile page by username only (token or auth required)' })
  async getProfileByUsername(
    @Param('username') username: string,
    @Query('t') token: string | undefined,
    @Req() req: any,
  ) {
    const userId = this.extractUserId(req);
    if (userId) {
      // Logged-in users can view any profile; family sees more (F2-09)
      return this.publicPages.getPublicProfileByUsername(username, { viewerId: userId });
    }
    if (token) {
      // Token validation still checks slug+username, but we don't have slug here.
      // The token's slug is used only for validation, not for resolution.
      await this.publicPages.validatePublicLinkTokenByUsername(token, username);
      return this.publicPages.getPublicProfileByUsername(username);
    }
    throw new ForbiddenException('Akses memerlukan token link yang valid atau login.');
  }

  // Declared before ':slug/:username' so "view" is not taken as a slug.
  @Get('view/:slug')
  @ApiOperation({ summary: 'Graph view of a family page (F3-03): logged-in members, or a valid link token (never family)' })
  @ApiQuery({ name: 'up', required: false, type: Number })
  @ApiQuery({ name: 'down', required: false, type: Number })
  @ApiQuery({ name: 'mode', required: false, enum: ['nasab', 'hukum', 'sosial'] })
  async getFamilyView(
    @Param('slug') slug: string,
    @Query('t') token: string | undefined,
    @Query('up') up: string | undefined,
    @Query('down') down: string | undefined,
    @Query('mode') mode: string | undefined,
    @Req() req: any,
  ) {
    const userId = this.extractUserId(req);
    if (!userId) {
      if (!token) throw new ForbiddenException('Akses memerlukan token link yang valid atau login terlebih dahulu.');
      await this.publicPages.validatePublicLinkToken(token, slug);
    }
    const view = await this.units.view(slug, userId, up ? Number(up) : 3, down ? Number(down) : 2, mode);
    // A share link opens one page: no ways out to other families' pages.
    return userId ? view : { ...view, persons: view.persons.map((p) => ({ ...p, unitSlug: null })) };
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Get a family page by slug (any logged-in member, or a valid link token)' })
  async getFamily(
    @Param('slug') slug: string,
    @Query('t') token: string | undefined,
    @Req() req: any,
  ) {
    // Any logged-in member may browse any family page. What they actually see
    // depends on whether they are family of it (F2-09: contacts, private people).
    const userId = this.extractUserId(req);
    if (userId) return this.publicPages.getPublicFamily(slug, { viewerId: userId });
    // Anonymous visitors need a valid share link and are never treated as family.
    if (token) {
      await this.publicPages.validatePublicLinkToken(token, slug);
      return this.publicPages.getPublicFamily(slug);
    }

    throw new ForbiddenException('Akses memerlukan token link yang valid atau login terlebih dahulu.');
  }

  @Get(':slug/:username')
  @ApiOperation({ summary: 'Get a personal profile page by family slug + username (any logged-in member, or a valid link token)' })
  async getProfile(
    @Param('slug') slug: string,
    @Param('username') username: string,
    @Query('t') token: string | undefined,
    @Req() req: any,
  ) {
    const userId = this.extractUserId(req);
    if (userId) return this.publicPages.getPublicProfile(slug, username, { viewerId: userId });
    if (token) {
      await this.publicPages.validatePublicLinkToken(token, slug, username);
      return this.publicPages.getPublicProfile(slug, username);
    }

    throw new ForbiddenException('Akses memerlukan token link yang valid atau login terlebih dahulu.');
  }
}
