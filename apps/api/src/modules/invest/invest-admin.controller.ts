import { Body, Controller, Delete, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { InvestService } from './invest.service';

@ApiTags('Admin/Invest')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'super_admin')
@Controller('admin/invest')
export class InvestAdminController {
  constructor(private readonly invest: InvestService) {}

  @Get('pages') listPages() { return this.invest.listPages(); }

  @Post('pages')
  createPage(@CurrentUser('id') adminId: string, @Body() body: { slug: string; title: string; copyFrom?: string }) {
    return this.invest.createPage(adminId, body);
  }

  @Get('pages/:id') getPage(@Param('id') id: string) { return this.invest.getPage(id); }

  @Patch('pages/:id')
  updatePage(@Param('id') id: string, @Body() body: { title?: string; status?: string }) {
    return this.invest.updatePage(id, body);
  }

  @Delete('pages/:id') deletePage(@Param('id') id: string) { return this.invest.deletePage(id); }

  @Put('pages/:id/sections')
  putSections(@Param('id') id: string, @Body() body: { sections: { type: string; sortOrder: number; hidden?: boolean; config: object }[] }) {
    return this.invest.putSections(id, body.sections ?? []);
  }

  @Put('pages/:id/variables')
  putVariables(@Param('id') id: string, @Body() body: { variables: { key: string; kind: string; value: string }[] }) {
    return this.invest.putVariables(id, body.variables ?? []);
  }

  @Get('pages/:id/render')
  @ApiOperation({ summary: 'Preview exactly what an investor sees' })
  render(@Param('id') id: string) { return this.invest.renderForAdmin(id); }

  @Get('pages/:id/access') listAccess(@Param('id') id: string) { return this.invest.listAccess(id); }

  @Post('pages/:id/access')
  @ApiOperation({ summary: 'Grant access — existing account by email, or create one (initial password returned once)' })
  grantAccess(@Param('id') id: string, @Body() body: { email: string; name?: string; password?: string }) {
    return this.invest.grantAccess(id, body);
  }

  @Delete('access/:accessId') revokeAccess(@Param('accessId') accessId: string) { return this.invest.revokeAccess(accessId); }
}
