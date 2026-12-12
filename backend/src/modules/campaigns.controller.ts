import { Controller, Get, Post, Param, Body } from '@nestjs/common';
import { CampaignsService } from './campaigns.service';
import { CurrentUser, type SessionUser } from '../common/auth';

@Controller()
export class CampaignsController {
  constructor(private campaigns: CampaignsService) {}

  @Get('organizations')
  orgs(@CurrentUser() user: SessionUser) { return this.campaigns.myOrgs(user); }

  @Post('organizations')
  createOrg(@CurrentUser() user: SessionUser, @Body() body: { name: string }) { return this.campaigns.createOrg(user, body.name); }

  @Get('campaigns')
  list(@CurrentUser() user: SessionUser) { return this.campaigns.list(user); }

  @Post('campaigns/create/prepare')
  createPrepare(@CurrentUser() user: SessionUser, @Body() body: any) { return this.campaigns.createPrepare(user, body); }

  @Post('campaigns/create')
  create(@CurrentUser() user: SessionUser, @Body() body: any) { return this.campaigns.submitCreate(user, body); }

  @Get('campaigns/:id')
  get(@CurrentUser() user: SessionUser, @Param('id') id: string) { return this.campaigns.get(user, id); }

  @Post('campaigns/:id/recipients')
  recipients(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { recipients: { address?: string; email?: string }[] }) { return this.campaigns.addRecipients(user, id, body.recipients); }

  @Post('campaigns/:id/dispatch/prepare')
  dispatchPrepare(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { recipientId: string }) { return this.campaigns.dispatchPrepare(user, id, body.recipientId); }

  @Post('campaigns/:id/dispatch')
  dispatch(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { recipientId: string; txHash: string }) { return this.campaigns.submitDispatch(user, id, body.recipientId, body.txHash); }

  @Post('campaigns/:id/close/prepare')
  closePrepare(@CurrentUser() user: SessionUser, @Param('id') id: string) { return this.campaigns.closePrepare(user, id); }

  @Post('campaigns/:id/close')
  close(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { txHash: string }) { return this.campaigns.submitClose(user, id, body.txHash); }
}
