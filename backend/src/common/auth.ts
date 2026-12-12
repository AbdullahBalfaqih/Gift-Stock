import { Injectable, CanActivate, ExecutionContext, UnauthorizedException, ForbiddenException, SetMetadata, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SignJWT, jwtVerify } from 'jose';
import { config } from './config';
import { one } from './db';

const secret = new TextEncoder().encode(config.jwtSecret);
export const SESSION_COOKIE = 'sg_session';

export interface SessionUser { id: string; address: string; role: string; displayName: string | null }

export async function signSession(u: SessionUser): Promise<string> {
  return new SignJWT({ address: u.address, role: u.role, name: u.displayName })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(u.id)
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(secret);
}

export async function readSession(req: any): Promise<SessionUser | null> {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret);
    const u = await one<any>('SELECT id, role, display_name FROM users WHERE id=$1', [payload.sub]);
    if (!u) return null;
    return { id: u.id, address: payload.address as string, role: u.role, displayName: u.display_name };
  } catch { return null; }
}

export const Roles = (...roles: string[]) => SetMetadata('roles', roles);
export const CurrentUser = createParamDecorator(async (_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest().user;
});

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const user = await readSession(req);
    const roles = this.reflector.getAllAndOverride<string[]>('roles', [ctx.getHandler(), ctx.getClass()]);
    const isPublic = this.reflector.getAllAndOverride<boolean>('public', [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) { req.user = user; return true; }
    if (!user) throw new UnauthorizedException('Sign in with your wallet first');
    if (roles && roles.length && !roles.includes(user.role)) throw new ForbiddenException('Insufficient role');
    req.user = user;
    return true;
  }
}

export const Public = () => SetMetadata('public', true);
