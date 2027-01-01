import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { BurialPublicController, GenealogyController } from './genealogy.controller';
import { GenealogyService } from './genealogy.service';
import { GraphRepository } from './graph.repository';
import { GraphSyncService } from './graph-sync.service';
import { FamilyUnitService } from './family-unit.service';
import { MergeService } from './merge.service';
import { PermissionService } from './permission.service';
import { ProposalService } from './proposal.service';
import { RelationService } from './relation.service';
import { HistoryService } from './history.service';
import { DisputeService } from './dispute.service';
import { GraphWriteService } from './graph-write.service';
import { InviteService } from './invite.service';
import { EvidenceService } from './evidence.service';
import { BurialService } from './burial.service';
import { BurialHaulScheduler } from './burial-haul.scheduler';
import { BurialQrService } from './burial-qr.service';
import { MemorialMessageService } from './memorial-message.service';
import { CemeteryAreaService } from './cemetery-area.service';
import { CemeteryPlotService } from './cemetery-plot.service';
import { ZiarahService } from './ziarah.service';
import { MembershipModule } from '../membership/membership.module';

@Module({
  imports: [NotificationModule, MembershipModule],
  controllers: [GenealogyController, BurialPublicController],
  providers: [GraphRepository, GenealogyService, PermissionService, DisputeService, ProposalService, RelationService, HistoryService, MergeService, FamilyUnitService, GraphSyncService, GraphWriteService, InviteService, EvidenceService, BurialService, BurialQrService,
    MemorialMessageService, BurialHaulScheduler, CemeteryAreaService, CemeteryPlotService, ZiarahService],
  exports: [BurialService, CemeteryAreaService, CemeteryPlotService, ZiarahService, GraphSyncService, FamilyUnitService, GraphRepository, MergeService, GenealogyService, PermissionService, ProposalService, RelationService],
})
export class GenealogyModule {}
