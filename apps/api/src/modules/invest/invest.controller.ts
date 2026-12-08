import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { InvestService } from './invest.service';

/** INV-04 — investor endpoints. Login required; 404 (never 403) without access. */
@ApiTags('Invest')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('invest')
export class InvestController {
  constructor(private readonly invest: InvestService) {}

  @Get('pages')
  myPages(@CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined) {
    return this.invest.myPages(userId, roles ?? []);
  }

  @Get(':slug')
  page(@Param('slug') slug: string, @CurrentUser('id') userId: string, @CurrentUser('roles') roles: string[] | undefined) {
    return this.invest.pageForInvestor(slug, userId, roles ?? []);
  }
}
