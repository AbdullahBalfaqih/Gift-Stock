import Redis from 'ioredis';
import { Injectable, CanActivate, ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { config } from './config';
import { one, q } from './db';

export const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: null, lazyConnect: true, enableOfflineQueue: false });
redis.on('error', () => { });
redis.connect().catch(() => { });

@Injectable()
export class RateLimitGuard implements CanActivate {
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    if (req.method === 'GET') return true;
    try {
      const ip = req.headers['x-forwarded-for']?.split(',')[0] ?? req.ip ?? 'unknown';
      const key = `rl:${ip}:${Math.floor(Date.now() / 60000)}`;
      const n = await redis.incr(key);
      if (n === 1) await redis.expire(key, 60);
      if (n > 120) throw new HttpException('Rate limit exceeded (120 writes/min)', HttpStatus.TOO_MANY_REQUESTS);
    } catch (e: any) {
      if (e instanceof HttpException) throw e;
      // Allow through if Redis is disconnected  كاش المتصف ح

    }
    return true;
  }
}

export async function checkIdempotency(key: string | undefined, userId: string | null): Promise<any | null> {
  if (!key) return null;
  const row = await one<any>('SELECT response FROM idempotency_keys WHERE key=$1', [key]);
  return row?.response ?? null;
}

export async function saveIdempotency(key: string | undefined, userId: string | null, response: any) {
  if (!key) return;
  await q('INSERT INTO idempotency_keys(key, user_id, response) VALUES($1,$2,$3) ON CONFLICT (key) DO NOTHING', [key, userId, JSON.stringify(response)]);
}
