import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CmsService } from './cms.service';

/** CMS-06 — public, uncached-by-auth homepage content. Never requires login. */
@ApiTags('Public/CMS')
@Controller('public/cms')
export class CmsPublicController {
  constructor(private readonly cms: CmsService) {}

  @Get('home')
  @ApiOperation({ summary: 'Homepage bundle: active slides, resolved counters, testimonials, latest news, nearest events' })
  home() {
    return this.cms.homeBundle();
  }

  @Get('articles')
  articles(@Query('type') type?: string, @Query('page') page?: string) {
    return this.cms.publicArticles(type, Math.max(1, Number(page) || 1));
  }

  @Get('events')
  events(@Query('when') when?: 'upcoming' | 'past', @Query('page') page?: string) {
    return this.cms.publicEvents(when, Math.max(1, Number(page) || 1));
  }

  @Get('articles/:slug')
  article(@Param('slug') slug: string) {
    return this.cms.publicArticle(slug);
  }
}
