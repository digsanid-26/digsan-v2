import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Put, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GenealogyService } from './genealogy.service';
import { GraphSyncService } from './graph-sync.service';
import { MergeService } from './merge.service';
import { PermissionService } from './permission.service';
import { ProposalService } from './proposal.service';
import { RelationService } from './relation.service';
import { HistoryService } from './history.service';
import { DisputeService } from './dispute.service';
import { FamilyUnitService } from './family-unit.service';
import { GraphWriteService } from './graph-write.service';
import { InviteService } from './invite.service';
import { EvidenceService } from './evidence.service';
import { BurialService } from './burial.service';
import { BurialQrService } from './burial-qr.service';
import { MemorialMessageService } from './memorial-message.service';
import { CemeteryAreaService } from './cemetery-area.service';
import { CemeteryPlotService } from './cemetery-plot.service';
import { ZiarahService } from './ziarah.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'fs';
import { extname, join } from 'path';

class ResolveDisputeDto {
  @IsInt()
  @Min(0)
  versionIndex!: number;
}

class ProposeChangeDto {
  /** displayName, sex, vitalStatus, photo, birthDate, deathDate, birthPlace */
  @IsObject()
  changes!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

class MergeDecisionDto {
  @IsBoolean()
  approve!: boolean;
}

class BurialProposalDecisionDto {
  @IsBoolean()
  approve!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;
}

class PrivacyDto {
  @IsIn(['PUBLIC', 'FAMILY', 'PRIVATE'])
  privacy!: 'PUBLIC' | 'FAMILY' | 'PRIVATE';
}

class EvidenceDto {
  @IsIn(['PERSON', 'PARENTAGE', 'UNION', 'DISPUTE'])
  targetType!: string;

  @IsString()
  targetId!: string;

  @IsIn(['DOCUMENT', 'PHOTO', 'ORAL', 'DNA_SUMMARY', 'OTHER'])
  kind!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  fileUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @IsOptional()
  @IsIn(['PRIVATE', 'FAMILY', 'PUBLIC'])
  visibility?: string;
}

class PersonNameDto {
  @IsIn(['BIRTH', 'MARRIED', 'NICKNAME', 'RELIGIOUS', 'TITLE', 'CLAN', 'ALIAS'])
  kind!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  value!: string;
}

class AddStewardDto {
  @IsString()
  userId!: string;
}

const PARENTAGE_KINDS = ['BIOLOGICAL', 'ADOPTIVE', 'STEP', 'FOSTER', 'GUARDIAN', 'DONOR', 'SURROGATE'] as const;
const UNION_STATUSES = ['ONGOING', 'DIVORCED', 'WIDOWED', 'ANNULLED', 'SEPARATED', 'UNKNOWN'] as const;

/** F3-08 — add a relative (new person or one already in my family) to someone in my graph. */
class InviteDto {
  @ValidateIf((o) => !o.phone)
  @IsEmail()
  email?: string;

  @ValidateIf((o) => !o.email)
  @IsString() @MaxLength(30)
  phone?: string;

  @IsOptional() @IsString() @MaxLength(500)
  message?: string;
}

class EarlyAccessDto {
  @IsEmail()
  email!: string;

  @IsString() @MinLength(8) @MaxLength(100)
  password!: string;

  @IsOptional() @IsString() @MaxLength(30)
  phone?: string;
}

class AddRelativeDto {
  @IsIn(['parent', 'child', 'partner', 'sibling'])
  as!: 'parent' | 'child' | 'partner' | 'sibling';

  @IsString()
  of!: string;

  @IsOptional() @IsString()
  personId?: string;

  @IsOptional() @IsString() @MaxLength(60)
  username?: string;

  /** displayName, sex, vitalStatus, photo, birthDate, deathDate, birthPlace */
  @IsOptional() @IsObject()
  person?: Record<string, unknown>;

  @IsOptional() @IsIn(PARENTAGE_KINDS)
  kind?: (typeof PARENTAGE_KINDS)[number];

  @IsOptional() @IsString()
  otherParentId?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(4) @IsString({ each: true })
  sharedParentIds?: string[];

  @IsOptional() @IsIn(['ONGOING', 'DIVORCED', 'WIDOWED', 'UNKNOWN'])
  unionStatus?: 'ONGOING' | 'DIVORCED' | 'WIDOWED' | 'UNKNOWN';

  @IsOptional() @IsInt() @Min(0)
  birthOrder?: number;
}

class RelationDetailsDto {
  @IsOptional() @IsIn(PARENTAGE_KINDS)
  kind?: (typeof PARENTAGE_KINDS)[number];

  @IsOptional() @IsIn(['CONFIRMED', 'PROBABLE', 'ASSUMED', 'DISPUTED', 'UNKNOWN'])
  certainty?: 'CONFIRMED' | 'PROBABLE' | 'ASSUMED' | 'DISPUTED' | 'UNKNOWN';

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0)
  birthOrder?: number | null;

  @IsOptional() @IsIn(UNION_STATUSES)
  status?: (typeof UNION_STATUSES)[number];

  @IsOptional() @IsIn(['MARRIAGE_CIVIL', 'MARRIAGE_RELIGIOUS', 'MARRIAGE_SIRI', 'CUSTOMARY', 'PARTNERSHIP', 'UNKNOWN'])
  unionKind?: 'MARRIAGE_CIVIL' | 'MARRIAGE_RELIGIOUS' | 'MARRIAGE_SIRI' | 'CUSTOMARY' | 'PARTNERSHIP' | 'UNKNOWN';

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString()
  startDate?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString()
  endDate?: string | null;
}

class PositionsDto {
  @IsObject()
  positions!: Record<string, { x: number; y: number }>;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString()
  baseUpdatedAt?: string | null;
}

const relationKind = (kind: string): 'PARENTAGE' | 'UNION' => {
  const k = kind.toUpperCase();
  if (k !== 'PARENTAGE' && k !== 'UNION') throw new BadRequestException('Jenis hubungan tidak dikenal');
  return k;
};

const requireAdmin = (roles?: string[]) => {
  if (!roles?.some((r) => ['admin', 'super_admin'].includes(r))) throw new ForbiddenException('Akses ditolak');
};

@ApiTags('Genealogy Graph')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('genealogy')
export class GenealogyController {
  constructor(
    private readonly genealogy: GenealogyService,
    private readonly sync: GraphSyncService,
    private readonly merge: MergeService,
    private readonly permissions: PermissionService,
    private readonly proposals: ProposalService,
    private readonly relations: RelationService,
    private readonly history: HistoryService,
    private readonly disputes: DisputeService,
    private readonly units: FamilyUnitService,
    private readonly writes: GraphWriteService,
    private readonly invites: InviteService,
    private readonly evidence: EvidenceService,
    private readonly burials: BurialService,
    private readonly burialQr: BurialQrService,
    private readonly memorialMessages: MemorialMessageService,
    private readonly cemeteryAreas: CemeteryAreaService,
    private readonly cemeteryPlots: CemeteryPlotService,
    private readonly ziarah: ZiarahService,
  ) {}

  // ─── F3-08 — writing the graph directly ─────────────────────

  @Get('me/export-gedcom')
  @ApiOperation({ summary: 'F4-05 — export my family scope as GEDCOM 5.5.1 (JSON-wrapped; the client saves the .ged file)' })
  async exportGedcom(@CurrentUser('id') userId: string) {
    await this.writes.ensureEgoPerson(userId);
    return { gedcom: await this.genealogy.exportGedcom(userId), filename: 'silsilah.ged' };
  }

  @Get('me/editor')
  @ApiOperation({ summary: 'My family graph for editing: relation ids, edit rights per person, what I assert, my positions (F3-08)' })
  async editor(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined) {
    return this.writes.editor({ userId, roles: roles ?? [] });
  }

  @Post('me/relatives')
  @ApiOperation({ summary: 'Add a parent / child / partner / sibling to someone in my family (new person or existing one) (F3-08)' })
  async addRelative(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Body() dto: AddRelativeDto) {
    return this.writes.addRelative({ userId, roles: roles ?? [] }, dto);
  }

  @Patch('relations/:kind/:id/details')
  @ApiOperation({ summary: 'Change a relation: parentage kind/certainty/birth order, union status/kind/dates (F3-08)' })
  async updateRelation(
    @CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined,
    @Param('kind') kind: string, @Param('id') id: string, @Body() dto: RelationDetailsDto,
  ) {
    return this.writes.updateRelation({ userId, roles: roles ?? [] }, relationKind(kind), id, dto);
  }

  @Delete('relations/:kind/:id')
  @ApiOperation({ summary: 'Remove a relation from my family: withdraws my assertion (and rejects it when it involves me) (F3-08)' })
  async retractRelation(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('kind') kind: string, @Param('id') id: string) {
    return this.writes.retractRelation({ userId, roles: roles ?? [] }, relationKind(kind), id);
  }

  @Delete('persons/:personId')
  @ApiOperation({ summary: 'Delete a person only I record (no account, no other stewards or trees) (F3-08)' })
  async deletePerson(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string) {
    return this.writes.deletePerson({ userId, roles: roles ?? [] }, personId);
  }

  @Post('persons/:personId/invite')
  @ApiOperation({ summary: 'Graph-native invite: ask someone by email/phone to claim this person (F3-08)' })
  async createInvite(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string, @Body() dto: InviteDto) {
    return this.invites.create({ userId, roles: roles ?? [] }, personId, dto);
  }

  @Get('invites')
  @ApiOperation({ summary: 'Open person invites addressed to my account' })
  async myInvites(@CurrentUser('id') userId: string) {
    return this.invites.listForUser(userId);
  }

  @Get('invites/:token')
  @ApiOperation({ summary: 'Peek at a person invite before accepting' })
  async peekInvite(@Param('token') token: string) {
    return this.invites.peek(token);
  }

  @Post('invites/:token/accept')
  @ApiOperation({ summary: 'Accept a person invite — links my account through the merge flow' })
  async acceptInvite(@CurrentUser('id') userId: string, @Param('token') token: string) {
    return this.invites.accept(token, userId);
  }

  @Delete('invites/:token')
  @ApiOperation({ summary: 'Cancel an invite I sent' })
  async cancelInvite(@CurrentUser('id') userId: string, @Param('token') token: string) {
    return this.invites.cancel(token, userId);
  }

  @Post('persons/:personId/claim')
  @ApiOperation({ summary: 'Graph-native claim: "this person is me" — merge proposal approved by the target person stewards' })
  async claimPerson(@CurrentUser('id') userId: string, @Param('personId') personId: string) {
    return this.merge.claimPerson(userId, personId);
  }

  @Post('persons/:personId/early-access')
  @ApiOperation({ summary: 'Create login credentials (early access) for a person without an account; the creator becomes its guardian (F3-08)' })
  async createEarlyAccess(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string, @Body() dto: EarlyAccessDto) {
    return this.writes.createEarlyAccess({ userId, roles: roles ?? [] }, personId, dto);
  }

  @Post('persons/:personId/names')
  @ApiOperation({ summary: 'Add a recorded name variant (alias/nickname/married name) — used by search and duplicate detection (F5-10)' })
  async addName(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string, @Body() dto: PersonNameDto) {
    return this.writes.addName({ userId, roles: roles ?? [] }, personId, dto.kind, dto.value);
  }

  @Delete('persons/:personId/names/:nameId')
  @ApiOperation({ summary: 'Remove a recorded name variant (F5-10)' })
  async removeName(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string, @Param('nameId') nameId: string) {
    return this.writes.removeName({ userId, roles: roles ?? [] }, personId, nameId);
  }

  @Post('evidence')
  @ApiOperation({ summary: 'Attach evidence (document/photo/oral note) to a person, relation, or dispute — sensitive kinds default PRIVATE (F5-09)' })
  async addEvidence(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Body() dto: EvidenceDto) {
    return this.evidence.add({ userId, roles: roles ?? [] }, dto);
  }

  @Post('evidence/upload')
  @ApiOperation({ summary: 'Upload an evidence file (image/pdf, max 8MB); use the returned url in POST /evidence (F5-09)' })
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: join(process.cwd(), 'public', 'uploads', 'evidence'),
      filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${extname(file.originalname)}`),
    }),
    limits: { fileSize: 8 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ok = file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf';
      cb(ok ? null : new BadRequestException('Hanya gambar atau PDF') as never, ok);
    },
  }))
  uploadEvidence(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Berkas tidak diterima');
    return { url: `/api/uploads/evidence/${file.filename}` };
  }

  @Get('evidence/:targetType/:targetId')
  @ApiOperation({ summary: 'Evidence on a target, filtered to what the viewer may see (F5-09)' })
  async listEvidence(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('targetType') targetType: string, @Param('targetId') targetId: string) {
    return this.evidence.list({ userId, roles: roles ?? [] }, targetType, targetId);
  }

  @Delete('evidence/:id')
  @ApiOperation({ summary: 'Remove evidence — uploader, or DIRECT authority over the target person (F5-09)' })
  async removeEvidence(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('id') id: string) {
    return this.evidence.remove({ userId, roles: roles ?? [] }, id);
  }

  @Put('me/positions')
  @ApiOperation({ summary: 'Save my editor circle positions; 409 when baseUpdatedAt is stale (F3-08)' })
  async savePositions(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Body() dto: PositionsDto) {
    return this.writes.savePositions({ userId, roles: roles ?? [] }, dto.positions, dto.baseUpdatedAt);
  }

  @Get('disputes')
  @ApiOperation({ summary: 'Open data disputes I am part of or may settle (F2-07)' })
  async listDisputes(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined) {
    return this.disputes.listFor({ userId, roles: roles ?? [] });
  }

  @Patch('disputes/:id')
  @ApiOperation({ summary: 'Settle a dispute by picking a version (closest relative, conceding party, or admin)' })
  async resolveDispute(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('id') id: string,
    @Body() dto: ResolveDisputeDto,
  ) {
    return this.proposals.resolveDispute({ userId, roles: roles ?? [] }, id, dto.versionIndex);
  }

  @Get('persons/:personId/history')
  @ApiOperation({ summary: "A person's audit trail: edits, proposals, merges, stewards, privacy, relation decisions (F2-10)" })
  async personHistory(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string) {
    return this.history.forPerson({ userId, roles: roles ?? [] }, personId);
  }

  @Get('relations/pending')
  @ApiOperation({ summary: 'Relationships others drew that involve me and wait for my confirmation (F2-03)' })
  async pendingRelations(@CurrentUser('id') userId: string) {
    return this.relations.listPending(userId);
  }

  @Patch('relations/:kind/:id')
  @ApiOperation({ summary: 'Confirm or reject a relationship that involves me (kind: parentage | union)' })
  async decideRelation(
    @CurrentUser('id') userId: string,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() dto: MergeDecisionDto,
  ) {
    return this.relations.decide(userId, relationKind(kind), id, dto.approve);
  }

  @Post('persons/:personId/proposals')
  @ApiOperation({ summary: 'Change a person: applied at once with DIRECT authority, otherwise sent as a proposal (F2-02)' })
  async propose(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('personId') personId: string,
    @Body() dto: ProposeChangeDto,
  ) {
    return this.proposals.submit({ userId, roles: roles ?? [] }, personId, dto.changes, dto.note);
  }

  @Patch('persons/:personId/privacy')
  @ApiOperation({ summary: 'Set who may see a person outside the family: PUBLIC | FAMILY | PRIVATE (F2-09)' })
  async setPrivacy(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('personId') personId: string,
    @Body() dto: PrivacyDto,
  ) {
    return this.proposals.setPrivacy({ userId, roles: roles ?? [] }, personId, dto.privacy);
  }

  @Get('proposals')
  @ApiOperation({ summary: 'Change proposals waiting for my decision (incoming) or sent by me (outgoing)' })
  @ApiQuery({ name: 'box', required: false, enum: ['incoming', 'outgoing'] })
  async listProposals(@CurrentUser('id') userId: string, @Query('box') box?: string) {
    return this.proposals.list(userId, box === 'outgoing' ? 'outgoing' : 'incoming');
  }

  @Patch('proposals/:id')
  @ApiOperation({ summary: 'Approve or reject a change proposal (approvers of the person only)' })
  async decideProposal(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('id') id: string,
    @Body() dto: MergeDecisionDto,
  ) {
    return this.proposals.decide({ userId, roles: roles ?? [] }, id, dto.approve);
  }

  @Delete('proposals/:id')
  @ApiOperation({ summary: 'Withdraw my pending proposal' })
  async withdrawProposal(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.proposals.withdraw(userId, id);
  }

  // ─── PS-03 — persemayaman ────────────────────────────────────

  @Get('persons/:personId/burial')
  @ApiOperation({ summary: 'Burial data of a deceased person for the editor, with my permissions (PS-03)' })
  async getBurial(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string) {
    return this.burials.getForEditor({ userId, roles: roles ?? [] }, personId);
  }

  @Put('persons/:personId/burial')
  @ApiOperation({ summary: 'Create/update burial data: DIRECT applies with CAS on version, PROPOSAL queues a proposal (PS-03)' })
  async putBurial(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('personId') personId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.burials.upsert({ userId, roles: roles ?? [] }, personId, dto as never);
  }

  @Get('burial-proposals')
  @ApiOperation({ summary: 'Burial change proposals waiting for my decision (incoming) or sent by me (outgoing) (PS-03)' })
  @ApiQuery({ name: 'box', required: false, enum: ['incoming', 'outgoing'] })
  async burialProposals(@CurrentUser('id') userId: string, @Query('box') box?: string) {
    return this.burials.proposals({ userId, roles: [] }, box === 'outgoing' ? 'outgoing' : 'incoming');
  }

  @Patch('burial-proposals/:id')
  @ApiOperation({ summary: 'Approve or reject a burial proposal (DIRECT parties of the deceased only) (PS-03)' })
  async decideBurialProposal(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('id') id: string,
    @Body() dto: BurialProposalDecisionDto,
  ) {
    return this.burials.decideProposal({ userId, roles: roles ?? [] }, id, dto.approve, dto.note);
  }

  // ─── PS-18a/b/c — area persemayaman & kurasi ───

  @Post('cemetery-areas')
  @ApiOperation({ summary: 'Propose a cemetery area (tier AGEN+ or admin/pengurus) (PS-18b)' })
  async proposeCemeteryArea(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Body() dto: { name: string; village?: string; district?: string; latitude?: number; longitude?: number; boundary?: [number, number][] },
  ) {
    return this.cemeteryAreas.propose({ userId, roles: roles ?? [] }, dto);
  }

  @Get('cemetery-areas')
  @ApiOperation({ summary: 'List cemetery areas — public sees VERIFIED only, proposer sees own, reviewer sees all (PS-18b)' })
  async listCemeteryAreas(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined) {
    return this.cemeteryAreas.list({ userId, roles: roles ?? [] });
  }

  @Get('cemetery-areas/:id')
  @ApiOperation({ summary: 'Cemetery area detail with gallery; clarifications only for proposer/reviewer (PS-18b/c)' })
  async cemeteryAreaDetail(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('id') id: string) {
    return this.cemeteryAreas.detail({ userId, roles: roles ?? [] }, id);
  }

  @Post('cemetery-areas/:id/clarifications')
  @ApiOperation({ summary: 'Add a clarification message (proposer or reviewer); first reviewer note moves area to IN_REVIEW (PS-18b)' })
  async clarifyCemeteryArea(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('id') id: string,
    @Body() body: { body?: string },
  ) {
    return this.cemeteryAreas.clarify({ userId, roles: roles ?? [] }, id, body?.body ?? '');
  }

  @Patch('cemetery-areas/:id/review')
  @ApiOperation({ summary: 'Reviewer decision: approve (VERIFIED) or reject with mandatory reason (PS-18b)' })
  async reviewCemeteryArea(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('id') id: string,
    @Body() body: { approve?: boolean; note?: string },
  ) {
    return this.cemeteryAreas.review({ userId, roles: roles ?? [] }, id, body?.approve === true, body?.note);
  }

  @Post('cemetery-areas/:id/photos')
  @ApiOperation({ summary: 'Upload field/drone documentation photo (max 10MB) — EXIF/GPS stripped, larger resolution kept for blueprint detail (PS-18c)' })
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ok = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
      cb(ok ? null : new BadRequestException('Hanya gambar JPEG/PNG/WebP') as never, ok);
    },
  }))
  async uploadCemeteryAreaPhoto(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { caption?: string },
  ) {
    if (!file) throw new BadRequestException('Berkas tidak diterima');
    // Re-encode: EXIF (GPS drone/kamera) hilang — hanya piksel yang tersimpan.
    // 3200px (lebih besar dari foto makam) karena blueprint butuh detail kijing.
    const buf = await sharp(file.buffer).rotate().resize(3200, 3200, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()
      .catch(() => null);
    if (!buf) throw new BadRequestException('Berkas bukan gambar yang sah');
    const dir = join(process.cwd(), 'public', 'uploads', 'cemetery-areas');
    mkdirSync(dir, { recursive: true });
    const name = `${Date.now()}-${Math.round(Math.random() * 1e9)}.jpg`;
    writeFileSync(join(dir, name), buf);
    return this.cemeteryAreas.addPhoto({ userId, roles: roles ?? [] }, id, `/api/uploads/cemetery-areas/${name}`, body?.caption);
  }

  @Patch('cemetery-areas/:id/blueprint')
  @ApiOperation({ summary: 'Designate one aerial photo as the blueprint; reads dimensions from disk, resets prior georeferencing (PS-18d)' })
  async setBlueprint(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('id') id: string,
    @Body() body: { photoId?: string },
  ) {
    if (!body?.photoId) throw new BadRequestException('photoId wajib');
    return this.cemeteryAreas.setBlueprint({ userId, roles: roles ?? [] }, id, body.photoId);
  }

  @Put('cemetery-areas/:id/control-points')
  @ApiOperation({ summary: 'Set control points (min 2, ideally 3+) and compute the similarity transform — residuals returned honestly for the reviewer (PS-18d)' })
  async setControlPoints(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('id') id: string,
    @Body() body: { points?: { px: number; py: number; lat: number; lng: number }[] },
  ) {
    return this.cemeteryAreas.setControlPoints({ userId, roles: roles ?? [] }, id, body?.points ?? []);
  }

  // ─── PS-18f/g/h — plot kijing ───

  @Post('cemetery-areas/:id/plots')
  @ApiOperation({ summary: 'Draw a grave plot polygon on the blueprint (curator only) (PS-18f)' })
  async createPlot(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('id') id: string,
    @Body() dto: { polygon: [number, number][]; label?: string },
  ) {
    return this.cemeteryPlots.create({ userId, roles: roles ?? [] }, id, dto);
  }

  @Get('cemetery-areas/:id/plots')
  @ApiOperation({ summary: 'List plots with earth coordinates computed from the current georeferencing (PS-18f)' })
  async listPlots(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('id') id: string) {
    return this.cemeteryPlots.list({ userId, roles: roles ?? [] }, id);
  }

  @Patch('cemetery-plots/:plotId')
  @ApiOperation({ summary: 'Edit a plot polygon/label (curator only) (PS-18f)' })
  async updatePlot(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('plotId') plotId: string,
    @Body() dto: { polygon?: [number, number][]; label?: string | null },
  ) {
    return this.cemeteryPlots.update({ userId, roles: roles ?? [] }, plotId, dto);
  }

  @Delete('cemetery-plots/:plotId')
  @ApiOperation({ summary: 'Delete a plot — burial links detach automatically, no burial data lost (PS-18f)' })
  async removePlot(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('plotId') plotId: string) {
    return this.cemeteryPlots.remove({ userId, roles: roles ?? [] }, plotId);
  }

  @Post('cemetery-plots/:plotId/identifications')
  @ApiOperation({ summary: 'Propose the identity of an unidentified plot — never settles directly, needs second-party confirmation (PS-18h)' })
  async proposeIdentification(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('plotId') plotId: string,
    @Body() body: { burialId?: string; note?: string },
  ) {
    if (!body?.burialId) throw new BadRequestException('burialId wajib');
    return this.cemeteryPlots.proposeIdentification({ userId, roles: roles ?? [] }, plotId, body.burialId, body.note);
  }

  @Patch('plot-identifications/:identId')
  @ApiOperation({ summary: 'Confirm (second party only) or reject (reviewer only) a plot identification; conflict never overwrites (PS-18h)' })
  async decideIdentification(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('identId') identId: string,
    @Body() body: { confirm?: boolean },
  ) {
    return this.cemeteryPlots.decideIdentification({ userId, roles: roles ?? [] }, identId, body?.confirm === true);
  }

  @Delete('cemetery-plots/:plotId/burials/:burialId')
  @ApiOperation({ summary: 'Detach a burial from a plot (curator); plot returns to UNIDENTIFIED when empty (PS-18g)' })
  async unlinkBurial(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('plotId') plotId: string,
    @Param('burialId') burialId: string,
  ) {
    return this.cemeteryPlots.unlinkBurial({ userId, roles: roles ?? [] }, plotId, burialId);
  }

  // ─── PS-18i/k — peta makam keluarga & rute ziarah ───

  @Get('me/family-graves')
  @ApiOperation({ summary: 'All graves of relatives in scope, grouped per cemetery area, with precise plot positions where blueprinted. PRIVATE locations never leave (PS-18i)' })
  async familyGraves(@CurrentUser('id') userId: string) {
    return this.ziarah.familyGraves(userId);
  }

  @Get('me/pilgrimage-plans')
  @ApiOperation({ summary: 'List my pilgrimage route plans (PS-18k)' })
  async listPlans(@CurrentUser('id') userId: string) {
    return this.ziarah.listPlans(userId);
  }

  @Post('me/pilgrimage-plans')
  @ApiOperation({ summary: 'Create a pilgrimage route plan — stops must be graves within your kinship scope (PS-18k)' })
  async createPlan(@CurrentUser('id') userId: string, @Body() dto: { name: string; stops: { burialId: string; note?: string }[] }) {
    return this.ziarah.createPlan(userId, dto);
  }

  @Patch('me/pilgrimage-plans/:planId')
  @ApiOperation({ summary: 'Rename/reorder a pilgrimage plan (PS-18k)' })
  async updatePlan(@CurrentUser('id') userId: string, @Param('planId') planId: string, @Body() dto: { name?: string; stops?: { burialId: string; note?: string }[] }) {
    return this.ziarah.updatePlan(userId, planId, dto);
  }

  @Delete('me/pilgrimage-plans/:planId')
  @ApiOperation({ summary: 'Delete a pilgrimage plan (PS-18k)' })
  async deletePlan(@CurrentUser('id') userId: string, @Param('planId') planId: string) {
    return this.ziarah.deletePlan(userId, planId);
  }

  @Post('me/pilgrimage-plans/:planId/share')
  @ApiOperation({ summary: 'Enable/disable shareable link — token revocable any time (PS-18k)' })
  async sharePlan(@CurrentUser('id') userId: string, @Param('planId') planId: string, @Body() body: { enable?: boolean }) {
    return this.ziarah.sharePlan(userId, planId, body?.enable !== false);
  }

  @Get('pilgrimage-plans/shared/:token')
  @ApiOperation({ summary: 'Read-only view of a shared pilgrimage plan — reveals nothing beyond what the owner may see (PS-18k)' })
  async getSharedPlan(@Param('token') token: string) {
    return this.ziarah.getShared(token);
  }

  @Post('pilgrimage-plans/shared/:token/copy')
  @ApiOperation({ summary: 'Copy a shared plan into your own account — out-of-scope stops honestly dropped (PS-18k)' })
  async copySharedPlan(@CurrentUser('id') userId: string, @Param('token') token: string) {
    return this.ziarah.copyShared(userId, token);
  }

  @Patch('cemetery-area-photos/:photoId')
  @ApiOperation({ summary: 'Mark/unmark a photo as blueprint candidate (PS-18c)' })
  async markBlueprintCandidate(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('photoId') photoId: string,
    @Body() body: { candidate?: boolean },
  ) {
    return this.cemeteryAreas.markBlueprintCandidate({ userId, roles: roles ?? [] }, photoId, body?.candidate === true);
  }

  @Delete('cemetery-area-photos/:photoId')
  @ApiOperation({ summary: 'Remove a cemetery area photo (proposer or reviewer) (PS-18c)' })
  async removeCemeteryAreaPhoto(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('photoId') photoId: string) {
    return this.cemeteryAreas.removePhoto({ userId, roles: roles ?? [] }, photoId);
  }

  @Post('persons/:personId/burial/photos')
  @ApiOperation({ summary: 'Upload a burial photo (image max 5MB) — EXIF/GPS stripped by sharp re-encode, max 10 per grave (PS-05)' })
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ok = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
      cb(ok ? null : new BadRequestException('Hanya gambar JPEG/PNG/WebP') as never, ok);
    },
  }))
  async uploadBurialPhoto(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('personId') personId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { kind?: string; caption?: string },
  ) {
    if (!file) throw new BadRequestException('Berkas tidak diterima');
    // Re-encode: EXIF (GPS kamera, perangkat) hilang — hanya piksel yang tersimpan.
    // Sisi maksimal 1600px supaya tulisan nisan tetap terbaca tanpa membengkakkan berkas.
    const buf = await sharp(file.buffer).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()
      .catch(() => null);
    if (!buf) throw new BadRequestException('Berkas bukan gambar yang sah');
    const dir = join(process.cwd(), 'public', 'uploads', 'burials');
    mkdirSync(dir, { recursive: true });
    const name = `${Date.now()}-${Math.round(Math.random() * 1e9)}.jpg`;
    writeFileSync(join(dir, name), buf);
    return this.burials.addPhoto({ userId, roles: roles ?? [] }, personId, `/api/uploads/burials/${name}`, body?.kind ?? 'GRAVE', body?.caption);
  }

  @Patch('burial-photos/:photoId')
  @ApiOperation({ summary: 'Edit a burial photo: caption, kind, order, primary (DIRECT parties only) (PS-05)' })
  async updateBurialPhoto(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('photoId') photoId: string,
    @Body() body: { caption?: string | null; kind?: string; sortOrder?: number; isPrimary?: boolean },
  ) {
    return this.burials.updatePhoto({ userId, roles: roles ?? [] }, photoId, body ?? {});
  }

  @Delete('burial-photos/:photoId')
  @ApiOperation({ summary: 'Remove a burial photo; the oldest remaining one becomes primary (DIRECT parties only) (PS-05)' })
  async removeBurialPhoto(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('photoId') photoId: string) {
    return this.burials.removePhoto({ userId, roles: roles ?? [] }, photoId);
  }

  @Get('persons/:personId/permissions')
  @ApiOperation({ summary: 'What I may do with a person: DIRECT / PROPOSAL / DENY per action, plus its stewards (F2-01)' })
  async personPermissions(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string) {
    return this.permissions.summary({ userId, roles: roles ?? [] }, personId);
  }

  @Post('persons/:personId/stewards')
  @ApiOperation({ summary: 'Appoint a family member as co-steward (wali bersama) of a person without account' })
  async addSteward(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('personId') personId: string,
    @Body() dto: AddStewardDto,
  ) {
    return this.permissions.addCoSteward({ userId, roles: roles ?? [] }, personId, dto.userId);
  }

  @Delete('persons/:personId/stewards/:stewardUserId')
  @ApiOperation({ summary: 'Remove a co-steward (primary manager), or step down yourself' })
  async removeSteward(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('personId') personId: string,
    @Param('stewardUserId') stewardUserId: string,
  ) {
    return this.permissions.removeCoSteward({ userId, roles: roles ?? [] }, personId, stewardUserId);
  }

  @Get('merge-candidates')
  @ApiOperation({ summary: 'Likely duplicates the current user is asked to approve (as steward of either person)' })
  async mergeCandidates(@CurrentUser('id') userId: string) {
    return this.merge.listForUser(userId);
  }

  @Patch('merge-candidates/:id')
  @ApiOperation({ summary: 'Approve ("same person") or reject a merge; merges once every steward approved' })
  async decideMerge(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: MergeDecisionDto) {
    return this.merge.decide(userId, id, dto.approve);
  }

  @Get('merges')
  @ApiOperation({ summary: 'Recent merges (90 days) of people I decide for — candidates for "batalkan" (F2-06)' })
  async recentMerges(@CurrentUser('id') userId: string) {
    return this.merge.listMerged(userId);
  }

  @Post('merge-candidates/:id/unmerge')
  @ApiOperation({ summary: 'Undo a merge: the merged person returns and its trees are re-synced (F2-06)' })
  async unmerge(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('id') id: string) {
    const res = await this.merge.unmerge({ userId, roles: roles ?? [] }, id);
    for (const treeId of res.trees) await this.sync.syncTree(treeId);
    return res;
  }

  @Post('admin/detect-duplicates')
  @ApiOperation({ summary: 'Run duplicate detection over the whole graph (admin)' })
  async detect(@CurrentUser('roles') roles?: string[]) {
    requireAdmin(roles);
    return this.merge.detect();
  }

  @Get('units/:slug/view')
  @ApiOperation({ summary: 'Graph view of a family page (FamilyUnit): partners, relatives, relation labels, the own page of each person (F3-02)' })
  @ApiQuery({ name: 'up', required: false, type: Number })
  @ApiQuery({ name: 'down', required: false, type: Number })
  @ApiQuery({ name: 'mode', required: false, enum: ['nasab', 'hukum', 'sosial'] })
  async unitView(
    @CurrentUser('id') userId: string,
    @Param('slug') slug: string,
    @Query('up') up?: string,
    @Query('down') down?: string,
    @Query('mode') mode?: string,
  ) {
    return this.units.view(slug, userId, up ? Number(up) : 3, down ? Number(down) : 2, mode);
  }

  @Get('me/view')
  @ApiOperation({ summary: 'Family view around the current user from the canonical graph' })
  @ApiQuery({ name: 'up', required: false, type: Number })
  @ApiQuery({ name: 'down', required: false, type: Number })
  @ApiQuery({ name: 'mode', required: false, enum: ['nasab', 'hukum', 'sosial'] })
  async myView(
    @CurrentUser('id') userId: string,
    @Query('up') up?: string,
    @Query('down') down?: string,
    @Query('mode') mode?: string,
  ) {
    return this.genealogy.myView(userId, up ? Number(up) : 3, down ? Number(down) : 2, mode);
  }

  @Get('me/stewardships')
  @ApiOperation({ summary: 'People I manage (no account) with their stewards, and family accounts I could appoint as co-steward' })
  async stewardships(@CurrentUser('id') userId: string) {
    return this.genealogy.stewardships(userId);
  }

  @Get('me/suggest')
  @ApiOperation({ summary: 'People already in my family that match a name and/or the slot being filled (search before create)' })
  @ApiQuery({ name: 'q', required: false, type: String })
  @ApiQuery({ name: 'nodeId', required: false, type: String })
  async suggest(@CurrentUser('id') userId: string, @Query('q') q?: string, @Query('nodeId') nodeId?: string) {
    return this.genealogy.suggest(userId, q, nodeId);
  }

  @Get('me/relation/:personId')
  @ApiOperation({ summary: 'How a person is related to the current user (kinship label)' })
  async relation(@CurrentUser('id') userId: string, @Param('personId') personId: string, @Query('mode') mode?: string) {
    return this.genealogy.relationToMe(userId, personId, mode);
  }

  @Get('admin/metrics')
  @ApiOperation({ summary: 'F4-06 — reconciliation metrics snapshot (admin): open merges, stale proposals, disputes, invariants' })
  async metrics(@CurrentUser('roles') roles?: string[]) {
    requireAdmin(roles);
    return this.genealogy.reconciliationMetrics();
  }

  @Get('admin/check')
  @ApiOperation({ summary: 'Graph invariant check (admin)' })
  async check(@CurrentUser('roles') roles?: string[]) {
    requireAdmin(roles);
    return this.genealogy.check();
  }

  // ─── PS-07/08 — kode & unduhan QR ───────────────────────────

  @Post('persons/:personId/burial/code')
  @ApiOperation({ summary: 'Activate or regenerate the burial QR code — the old code retires forever (PS-07)' })
  async regenerateBurialCode(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string) {
    return this.burials.regenerateCode({ userId, roles: roles ?? [] }, personId);
  }

  @Delete('persons/:personId/burial/code')
  @ApiOperation({ summary: 'Deactivate the burial QR (lost/stolen plaque) — the code never comes back (PS-07)' })
  async deactivateBurialCode(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string) {
    return this.burials.deactivateCode({ userId, roles: roles ?? [] }, personId);
  }

  @Post('persons/:personId/burial/qr-installed')
  @ApiOperation({ summary: 'Record that the physical QR plaque is installed at the grave (PS-08)' })
  async markBurialQrInstalled(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined, @Param('personId') personId: string) {
    return this.burials.markQrInstalled({ userId, roles: roles ?? [] }, personId);
  }

  @Get('persons/:personId/burial/qr')
  @ApiOperation({ summary: 'Download the QR print file: format=svg|png|pdf, size=3|5|7 (cm, pdf only) (PS-08). Hanya pihak burial.qr DIRECT.' })
  async downloadBurialQr(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('personId') personId: string,
    @Query('format') format = 'svg',
    @Query('size') size = '5',
    @Res() res: any,
  ) {
    const out = await this.burialQr.render({ userId, roles: roles ?? [] }, personId, format, Number(size) || 5);
    // Menulis langsung ke response — interceptor global tidak boleh membungkus berkas.
    res.setHeader('content-type', out.mime);
    res.setHeader('content-disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  }

    @Get('memorial-messages')
  @ApiOperation({ summary: 'Inbox moderasi buku kenangan: pesan PENDING pada makam yang Anda kelola/kerabat terdekatnya (PS-19)' })
  async memorialInbox(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined) {
    return this.memorialMessages.inbox({ userId, roles: roles ?? [] });
  }

  @Patch('memorial-messages/:id')
  @ApiOperation({ summary: 'Setujui/tolak pesan buku kenangan — hanya lingkaran terdekat almarhum/ah, ditegakkan server (PS-19)' })
  async decideMemorialMessage(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Param('id') id: string,
    @Body() dto: { approve?: boolean },
  ) {
    if (typeof dto?.approve !== 'boolean') throw new BadRequestException('approve wajib boolean');
    return this.memorialMessages.decide({ userId, roles: roles ?? [] }, id, dto.approve);
  }

  @Post('burials/qr-batch')
  @ApiOperation({ summary: 'Mass QR label print: many graves in one A4 PDF grid, size=3|5|7 cm (PS-21). All-or-nothing — one failing permission rejects the batch honestly.' })
  async downloadBurialQrBatch(
    @CurrentUser('id') userId: string,
    @CurrentUser('roles') roles: string[] | undefined,
    @Body() body: { personIds?: string[]; sizeCm?: number },
    @Res() res: any,
  ) {
    const out = await this.burialQr.renderBatch({ userId, roles: roles ?? [] }, body?.personIds ?? [], Number(body?.sizeCm) || 5);
    res.setHeader('content-type', out.mime);
    res.setHeader('content-disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  }

  @Post('admin/burial-haul-scan')
  @ApiOperation({ summary: 'Picu pemindaian pengingat haul secara manual (admin) — idempoten (PS-17)' })
  async burialHaulScan(@CurrentUser('roles') roles?: string[]) {
    requireAdmin(roles);
    return this.burials.scanHaulReminders();
  }

@Post('admin/backfill')
  @ApiOperation({ summary: 'Project all legacy trees into the graph (admin). Dry-run unless ?apply=true' })
  @ApiQuery({ name: 'apply', required: false, type: Boolean })
  async backfill(@CurrentUser('roles') roles?: string[], @Query('apply') apply?: string) {
    requireAdmin(roles);
    return this.sync.backfill({ dryRun: apply !== 'true' });
  }
}


// ─── PUBLIC BURIAL ENDPOINT (PS-09) ─────────────────────────────
// Halaman persemayaman publik yang dibuka lewat pindaian QR — TANPA login.
// GET publik tidak menulis apa pun; lokasi KELUARGA/PRIVAT tidak pernah bocor
// ke sini (penyaringan di BurialService.publicView).

@ApiTags('Public Burial')
@Controller('public/burial')
export class BurialPublicController {
  constructor(
    private readonly burials: BurialService,
    private readonly memorialMessages: MemorialMessageService,
  ) {}

  @Get(':code')
  @ApiOperation({ summary: 'Data halaman persemayaman publik untuk satu kode QR — tanpa login, tanpa penulisan apa pun' })
  publicView(@Param('code') code: string) {
    return this.burials.publicMemorial(code);
  }

  @Post(':code/report')
  @ApiOperation({ summary: 'Laporkan QR salah tempel — diteruskan ke pengelola, QR tidak langsung nonaktif (PS-09)' })
  reportMisplaced(@Param('code') code: string, @Body() body?: { note?: string }, @CurrentUser('id') userId?: string) {
    return this.burials.reportMisplaced(code, body?.note, userId ?? null);
  }

  @Post(':code/messages')
  @ApiOperation({ summary: 'Kirim doa/kenangan ke buku tamu persemayaman — tanpa akun, tampil HANYA setelah keluarga menyetujui (PS-19)' })
  submitMessage(@Param('code') code: string, @Body() body?: { authorName?: string; body?: string }) {
    return this.memorialMessages.submit(code, body ?? {});
  }

  @Get(':code/messages')
  @ApiOperation({ summary: 'Buku kenangan publik — HANYA pesan yang sudah disetujui keluarga, tidak ada jalur lain (PS-19)' })
  listMessages(@Param('code') code: string) {
    return this.memorialMessages.listApproved(code);
  }
}
