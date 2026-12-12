import { Controller, Get, Post, Param, Body, Query } from '@nestjs/common';
import { ClubsService } from './clubs.service';
import { Public, CurrentUser, type SessionUser } from '../common/auth';

@Controller('clubs')
export class ClubsController {
  constructor(private clubs: ClubsService) {}

  @Public() @Get()
  list() { return this.clubs.list(); }

  @Public() @Get(':id')
  get(@Param('id') id: string) { return this.clubs.get(id); }

  @Post('create/prepare')
  createPrepare(@CurrentUser() user: SessionUser, @Body() body: any) { return this.clubs.createPrepare(user, body); }

  @Post('create')
  create(@CurrentUser() user: SessionUser, @Body() body: any) { return this.clubs.submitCreate(user, body); }

  @Public() @Get(':id/membership/:address')
  membership(@Param('id') id: string, @Param('address') address: string) { return this.clubs.membershipStatus(id, address); }

  @Post(':id/tiers/prepare')
  tierPrepare(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: any) { return this.clubs.tierPrepare(user, id, body); }

  @Post(':id/tiers')
  tier(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { txHash: string }) { return this.clubs.submitTier(user, id, body.txHash); }

  @Post(':id/benefits/prepare')
  benefitPrepare(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: any) { return this.clubs.benefitPrepare(user, id, body); }

  @Post(':id/benefits')
  benefit(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { txHash: string }) { return this.clubs.submitBenefit(user, id, body.txHash); }

  @Post(':id/activate/prepare')
  activatePrepare(@CurrentUser() user: SessionUser, @Param('id') id: string) { return this.clubs.activatePrepare(user, id); }

  @Post(':id/activate')
  activate(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { txHash: string }) { return this.clubs.submitActivate(user, id, body.txHash); }

  @Post(':id/revoke/prepare')
  revokePrepare(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { member: string }) { return this.clubs.revokePrepare(user, id, body.member); }

  @Post(':id/revoke')
  revoke(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { txHash: string }) { return this.clubs.submitRevoke(user, id, body.txHash); }
}
