import { Controller, Get, Post, Param, Body, Query } from '@nestjs/common';
import { q, one } from '../common/db';
import { Public, CurrentUser, Roles, type SessionUser } from '../common/auth';
import { verifyAuditChain } from '../common/audit';
import { AdminService } from './admin.service';
import { JobsService } from './jobs.service';
import { IndexerService } from './indexer.service';
import { config, PROVIDER_DISCLOSURE } from '../common/config';

@Controller()
export class HealthController {
  @Public() @Get('health')
  health() {
    return {
      ok: true, service: 'stockgifts-api', settlementChainId: config.settlementChainId, catalogChainId: config.catalogChainId,
      disclosure: PROVIDER_DISCLOSURE, time: new Date().toISOString(),
    };
  }
}

@Controller('notifications')
export class NotificationsController {
  @Get()
  async list(@CurrentUser() user: SessionUser) {
    return q('SELECT * FROM notifications WHERE user_id=$1 OR lower(address)=lower($2) ORDER BY created_at DESC LIMIT 100', [user.id, user.address]);
  }
  @Post(':id/read')
  async read(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    await q('UPDATE notifications SET read_at=now() WHERE id=$1 AND (user_id=$2 OR lower(address)=lower($3))', [id, user.id, user.address]);
    return { ok: true };
  }
}

@Controller('audit')
export class AuditController {
  @Roles('platform_admin') @Get()
  list(@Query('limit') limit?: string) { return q('SELECT * FROM audit_logs ORDER BY id DESC LIMIT $1', [Math.min(500, Number(limit ?? 100))]); }

  @Roles('platform_admin') @Get('verify')
  verify() { return verifyAuditChain(); }
}

@Controller('admin')
export class AdminController {
  constructor(private admin: AdminService, private jobs: JobsService, private indexer: IndexerService) {}

  @Roles('platform_admin') @Get('stats')
  stats() { return this.admin.stats(); }

  @Roles('platform_admin') @Get('deployments')
  deployments() { return this.admin.deployments(); }

  @Roles('platform_admin') @Post('deploy/prepare')
  deployPrepare(@CurrentUser() user: SessionUser, @Body() body: any) { return this.admin.deployPrepare(user, body); }

  @Roles('platform_admin') @Post('deployments')
  register(@CurrentUser() user: SessionUser, @Body() body: any) { return this.admin.registerDeployment(user, body); }

  @Roles('platform_admin') @Post('mint/prepare')
  mintPrepare(@CurrentUser() user: SessionUser, @Body() body: any) { return this.admin.mintPrepare(user, body); }

  @Roles('platform_admin') @Get('indexer')
  indexerState() { return this.admin.indexerState(); }

  @Roles('platform_admin') @Post('indexer/sync')
  async sync() { return this.indexer.tick(); }

  @Roles('platform_admin') @Get('events')
  events(@Query('limit') limit?: string) { return this.admin.events(Number(limit ?? 100)); }

  @Roles('platform_admin') @Get('jobs')
  jobsStats() { return this.jobs.stats(); }

  @Roles('platform_admin') @Post('jobs/:name/run')
  runJob(@Param('name') name: string) { return this.jobs.runNow(name); }

  @Roles('platform_admin') @Get('users')
  users() { return q('SELECT u.id, u.role, u.display_name, u.created_at, w.address FROM users u LEFT JOIN wallets w ON w.user_id=u.id ORDER BY u.created_at DESC LIMIT 200'); }
}
