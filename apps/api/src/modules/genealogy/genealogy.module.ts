import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { GenealogyController } from './genealogy.controller';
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

@Module({
  imports: [NotificationModule],
  controllers: [GenealogyController],
  providers: [GraphRepository, GenealogyService, PermissionService, DisputeService, ProposalService, RelationService, HistoryService, MergeService, FamilyUnitService, GraphSyncService, GraphWriteService, InviteService, EvidenceService, BurialService],
  exports: [BurialService, GraphSyncService, FamilyUnitService, GraphRepository, MergeService, GenealogyService, PermissionService, ProposalService, RelationService],
})
export class GenealogyModule {}
