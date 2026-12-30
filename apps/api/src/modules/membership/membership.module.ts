import { Module } from '@nestjs/common';
import { MembershipController, AdminMembershipController } from './membership.controller';
import { MembershipService } from './membership.service';
import { MembershipScheduler } from './membership.scheduler';
import { AgentService } from './agent.service';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [NotificationModule],
  controllers: [MembershipController, AdminMembershipController],
  providers: [MembershipService, MembershipScheduler, AgentService],
  exports: [MembershipService, AgentService],
})
export class MembershipModule {}
