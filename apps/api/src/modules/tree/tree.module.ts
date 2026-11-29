import { Module } from '@nestjs/common';
import { TreeController, PublicTreeController, PublicFamilyController } from './tree.controller';
import { TreeService } from './tree.service';
import { TreeAccessService } from './tree-access.service';
import { PublicPageService } from './public-page.service';
import { FamilyNodeService } from './family-node.service';
import { LinkService } from './link.service';
import { ConsentService } from './consent.service';
import { ClaimService } from './claim.service';
import { InvitationService } from './invitation.service';
import { NotificationModule } from '../notification/notification.module';
import { AuthModule } from '../auth/auth.module';
import { GamificationModule } from '../gamification/gamification.module';
import { GenealogyModule } from '../genealogy/genealogy.module';

@Module({
  imports: [NotificationModule, AuthModule, GamificationModule, GenealogyModule],
  controllers: [TreeController, PublicTreeController, PublicFamilyController],
  providers: [TreeService, TreeAccessService, PublicPageService, FamilyNodeService, LinkService, ConsentService, ClaimService, InvitationService],
  exports: [TreeService],
})
export class TreeModule {}
