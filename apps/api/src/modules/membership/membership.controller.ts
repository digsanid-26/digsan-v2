import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { MembershipService } from './membership.service';
import { AgentService } from './agent.service';
import { Capability } from './entitlements.util';

@ApiTags('Membership')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('membership')
export class MembershipController {
  constructor(
    private readonly membership: MembershipService,
    private readonly agents: AgentService,
  ) {}

  @Get('tiers')
  @ApiOperation({ summary: 'Daftar tier keanggotaan beserta manfaatnya' })
  tiers() {
    return this.membership.listTiers();
  }

  @Get('me')
  @ApiOperation({ summary: 'Status keanggotaan saya: tier, status, kapabilitas' })
  me(@CurrentUser('id') userId: string) {
    return this.membership.status(userId);
  }

  @Get('me/events')
  @ApiOperation({ summary: 'Riwayat perubahan tier saya' })
  events(@CurrentUser('id') userId: string) {
    return this.membership.eventsOf(userId);
  }

  @Get('me/can/:capability')
  @ApiOperation({ summary: 'Cek satu kapabilitas (mis. cemetery.proposeArea)' })
  canOne(@CurrentUser('id') userId: string, @Param('capability') capability: string) {
    return this.membership
      .canDo(userId, capability as Capability)
      .then((ok) => ({ capability, allowed: ok }));
  }

  // ── Agen (MB-06) ──────────────────────────────────────────────────────

  @Get('agent/status')
  @ApiOperation({ summary: 'Status pengajuan Agen saya: langkah yang sudah/belum' })
  agentStatus(@CurrentUser('id') userId: string) {
    return this.agents.status(userId);
  }

  @Post('agent/ethics')
  @ApiOperation({ summary: 'Setuju kode etik Agen (langkah 1)' })
  agreeEthics(@CurrentUser('id') userId: string) {
    return this.agents.agreeEthics(userId);
  }

  @Post('agent/onboarding')
  @ApiOperation({ summary: 'Tandai modul onboarding selesai (langkah 2)' })
  completeOnboarding(@CurrentUser('id') userId: string) {
    return this.agents.completeOnboarding(userId);
  }

  // ── Referal (MB-07) ───────────────────────────────────────────────────

  @Get('referral')
  @ApiOperation({ summary: 'Kode & tautan referal saya beserta statistik' })
  myReferral(@CurrentUser('id') userId: string) {
    return this.agents.myReferral(userId);
  }

}

@ApiTags('Admin Membership')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/membership')
export class AdminMembershipController {
  constructor(
    private readonly membership: MembershipService,
    private readonly agents: AgentService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Daftar membership (filter tier/status)' })
  list(@Query('tierKey') tierKey?: string, @Query('status') status?: string) {
    return this.membership.adminList({ tierKey, status });
  }

  @Post(':userId/tier')
  @ApiOperation({ summary: 'Tetapkan tier seorang user (teraudit)' })
  setTier(
    @CurrentUser('id') adminId: string,
    @Param('userId') userId: string,
    @Body() body: { tierKey?: string; note?: string },
  ) {
    return this.membership.adminSetTier(adminId, userId, body.tierKey ?? '', body.note);
  }

  @Post(':userId/revoke')
  @ApiOperation({ summary: 'Cabut tier seorang user kembali ke GENERAL (teraudit)' })
  revoke(
    @CurrentUser('id') adminId: string,
    @Param('userId') userId: string,
    @Body() body?: { note?: string },
  ) {
    return this.membership.adminRevoke(adminId, userId, body?.note);
  }

  @Post('scan')
  @ApiOperation({ summary: 'Picu pemindaian siklus hidup manual (uji/operasional)' })
  async scan() {
    const lifecycle = await this.membership.scanLifecycle();
    const reminders = await this.membership.scanExpiryReminders();
    const qualifications = await this.agents.scanQualifications();
    return { ...lifecycle, ...reminders, ...qualifications };
  }
}
