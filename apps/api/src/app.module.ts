import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { validate } from './common/config/env.validation';
import { DatabaseModule } from './common/database/database.module';
import { RedisModule } from './common/redis/redis.module';
import { AuthModule } from './modules/auth/auth.module';
import { UserModule } from './modules/user/user.module';
import { TreeModule } from './modules/tree/tree.module';
import { JobModule } from './modules/job/job.module';
import { NotificationModule } from './modules/notification/notification.module';
import { AdminModule } from './modules/admin/admin.module';
import { AiModule } from './modules/ai/ai.module';
import { CmsModule } from './modules/cms/cms.module';
import { InvestModule } from './modules/invest/invest.module';
import { GamificationModule } from './modules/gamification/gamification.module';
import { ChatModule } from './modules/chat/chat.module';
import { AdvertisingModule } from './modules/advertising/advertising.module';
import { GenealogyModule } from './modules/genealogy/genealogy.module';
import { HealthController } from './health.controller';
import { MobileConfigController } from './modules/mobile-config/mobile-config.controller';
import { MarketModule } from './modules/market/market.module';
import { IbadahModule } from './modules/ibadah/ibadah.module';
import { ActivityModule } from './modules/activity/activity.module';
import { VerificationModule } from './modules/verification/verification.module';
import { MembershipModule } from './modules/membership/membership.module';
import { CoopModule } from './modules/coop/coop.module';

@Module({
  imports: [
    IbadahModule,
    ActivityModule,
    VerificationModule,
    MembershipModule,
    CoopModule,
    MarketModule,
    // Config
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '../../.env',
      validate,
    }),

    // Rate limiting
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),

    // Database
    DatabaseModule,

    // Redis (session + blacklist)
    RedisModule,

    // Feature modules
    AuthModule,
    UserModule,
    TreeModule,
    JobModule,
    NotificationModule,
    AdminModule,
    AiModule,
    CmsModule,
    InvestModule,
    GamificationModule,
    ChatModule,
    AdvertisingModule,
    GenealogyModule,
  ],
  controllers: [HealthController, MobileConfigController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
