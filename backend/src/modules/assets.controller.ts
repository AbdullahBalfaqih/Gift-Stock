import { Controller, Get, Post, Param, Query, Body } from '@nestjs/common';
import { AssetsService } from './assets.service';
import { Public, CurrentUser, Roles, type SessionUser } from '../common/auth';

@Controller()
export class AssetsController {
  constructor(private assets: AssetsService) {}

  @Public() @Get('providers')
  providers() { return this.assets.providers(); }

  @Public() @Get('assets')
  list(@Query('provider') provider?: string, @Query('giftable') giftable?: string, @Query('chainId') chainId?: string, @Query('search') search?: string) {
    return this.assets.list({ provider, giftable: giftable === undefined ? undefined : giftable === 'true', chainId: chainId ? Number(chainId) : undefined, search });
  }

  @Public() @Get('assets/:id')
  get(@Param('id') id: string) { return this.assets.get(id); }

  @Public() @Get('assets/:id/quote')
  quote(@Param('id') id: string) { return this.assets.quote(id); }

  @Public() @Get('assets/:id/balance/:address')
  balance(@Param('id') id: string, @Param('address') address: string) { return this.assets.balance(id, address); }

  @Post('assets/:id/faucet')
  faucet(@Param('id') id: string, @CurrentUser() user: SessionUser, @Body() body: { address?: string; amountUnits?: string }) {
    return this.assets.faucet(id, user, body);
  }

  @Roles('platform_admin') @Post('admin/catalog/sync')
  sync(@CurrentUser() user: SessionUser) { return this.assets.syncCatalog(user.id); }

  @Roles('platform_admin') @Post('admin/assets/register-test')
  registerTest(@CurrentUser() user: SessionUser, @Body() body: { address: string; chainId: number }) {
    return this.assets.registerTestAsset(user.id, body.address, body.chainId);
  }
}
