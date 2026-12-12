import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './common/auth';
import { RateLimitGuard } from './common/redis';
import { AuthController } from './modules/auth.controller';
import { AssetsController } from './modules/assets.controller';
import { PortfolioController } from './modules/portfolio.controller';
import { PortfolioService } from './modules/portfolio.service';
import { GiftsController } from './modules/gifts.controller';
import { ClubsController } from './modules/clubs.controller';
import { CampaignsController } from './modules/campaigns.controller';
import { HealthController, NotificationsController, AuditController, AdminController } from './modules/platform.controller';
import { AssetsService } from './modules/assets.service';
import { EligibilityService } from './modules/eligibility.service';
import { TransfersService } from './modules/transfers.service';
import { IndexerService } from './modules/indexer.service';
import { GiftsService } from './modules/gifts.service';
import { ClubsService } from './modules/clubs.service';
import { CampaignsService } from './modules/campaigns.service';
import { JobsService } from './modules/jobs.service';
import { AdminService } from './modules/admin.service';

@Module({
  controllers: [HealthController, AuthController, AssetsController, PortfolioController, GiftsController, ClubsController, CampaignsController, NotificationsController, AuditController, AdminController],
  providers: [
    AssetsService, EligibilityService, IndexerService, TransfersService, GiftsService, ClubsService, CampaignsService, JobsService, AdminService, PortfolioService,
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
