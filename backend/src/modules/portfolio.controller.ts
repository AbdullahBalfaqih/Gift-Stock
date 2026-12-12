import { Controller, Get, Post } from '@nestjs/common';
import { PortfolioService } from './portfolio.service';
import { CurrentUser, type SessionUser } from '../common/auth';

@Controller('me')
export class PortfolioController {
  constructor(private portfolio: PortfolioService) {}

  /** Live sync from the chain, then return the caller's real per-wallet portfolio. */
  @Get('portfolio')
  get(@CurrentUser() user: SessionUser) {
    return this.portfolio.sync(user);
  }

  @Post('sync')
  sync(@CurrentUser() user: SessionUser) {
    return this.portfolio.sync(user);
  }

  /** Cached read (no chain calls). */
  @Get('portfolio/cached')
  cached(@CurrentUser() user: SessionUser) {
    return this.portfolio.get(user);
  }
}
