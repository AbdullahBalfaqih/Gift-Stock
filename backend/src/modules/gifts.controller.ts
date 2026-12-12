import { Controller, Get, Post, Param, Body, Req, Headers, Query } from '@nestjs/common';
import { GiftsService } from './gifts.service';
import { Public, CurrentUser, type SessionUser } from '../common/auth';
import { checkIdempotency, saveIdempotency } from '../common/redis';

@Controller('gifts')
export class GiftsController {
  constructor(private gifts: GiftsService) {}

  @Get()
  list(@CurrentUser() user: SessionUser) { return this.gifts.list(user); }

  @Post()
  async create(@CurrentUser() user: SessionUser, @Body() body: any, @Headers('idempotency-key') key?: string) {
    const cached = await checkIdempotency(key, user.id);
    if (cached) return cached;
    const result = await this.gifts.create(user, body);
    await saveIdempotency(key, user.id, result);
    return result;
  }

  @Get(':id')
  get(@Param('id') id: string, @CurrentUser() user: SessionUser) { return this.gifts.get(id, user); }

  @Post(':id/fund')
  fund(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { txHash: string }) { return this.gifts.submitFund(user, id, body.txHash); }

  @Post(':id/send/prepare')
  sendPrepare(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { recipient: string }) { return this.gifts.sendPrepare(user, id, body.recipient); }

  @Post(':id/send')
  send(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: { txHash: string }) { return this.gifts.submitSend(user, id, body.txHash); }

  @Public() @Get('claim/:publicId')
  claimInfo(@Param('publicId') publicId: string, @Query('secret') secret?: string, @Query('claimer') claimer?: string) { return this.gifts.claimInfo(publicId, secret, claimer); }

  @Public() @Post(':id/claim')
  claim(@Param('id') id: string, @Body() body: { txHash: string; claimer: string }) { return this.gifts.submitClaim(id, body.txHash, body.claimer); }

  @Post(':id/:action/prepare')
  actionPrepare(@CurrentUser() user: SessionUser, @Param('id') id: string, @Param('action') action: string) {
    if (!['cancel', 'expire', 'refund'].includes(action)) throw new Error('Unknown action');
    return this.gifts.actionPrepare(user, id, action as any);
  }

  @Public() @Post(':id/:action')
  action(@CurrentUser() user: SessionUser, @Param('id') id: string, @Param('action') action: string, @Body() body: { txHash: string }) {
    if (!['cancel', 'expire', 'refund'].includes(action)) throw new Error('Unknown action');
    return this.gifts.submitAction(user, id, action, body.txHash);
  }
}
