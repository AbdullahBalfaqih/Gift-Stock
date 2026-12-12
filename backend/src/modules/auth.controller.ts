import { Controller, Get, Post, Body, Req, Res, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { SiweMessage, generateNonce } from 'siwe';
import { q, one } from '../common/db';
import { config } from '../common/config';
import { signSession, readSession, SESSION_COOKIE, Public, CurrentUser, type SessionUser } from '../common/auth';
import { audit } from '../common/audit';

/** Hosts (without port) derived from WEB_URL, e.g. a custom production domain. */
function configuredHosts(): string[] {
  const hosts: string[] = [];
  try { hosts.push(new URL(config.webUrl).host.toLowerCase()); } catch { /* ignore */ }
  return [...hosts, ...config.allowedDomains];
}

function domainAllowed(domain: string) {
  const d = domain.toLowerCase();
  const host = d.split(':')[0];
  if (configuredHosts().includes(d) || configuredHosts().includes(host)) return true;
  if (host === 'localhost' || host === '127.0.0.1') return true;
  // Deployed front-ends: Vercel production alias + deployment previews, preview iframes.
  if (d.endsWith('.vercel.app') || d.endsWith('.e2b.app')) return true;
  return false;
}

@Controller('auth')
export class AuthController {
  @Public() @Get('nonce')
  async nonce() {
    const nonce = generateNonce();
    await q('INSERT INTO auth_nonces(nonce, expires_at) VALUES($1, now() + interval \'10 minutes\') ON CONFLICT DO NOTHING', [nonce]);
    return { nonce };
  }

  @Public() @Post('verify')
  async verify(@Body() body: { message: string; signature: string }, @Res({ passthrough: true }) res: any) {
    const { message, signature } = body ?? {};
    if (!message || !signature) throw new BadRequestException('message and signature required');
    let siwe: SiweMessage;
    try { siwe = new SiweMessage(message); } catch { throw new BadRequestException('Invalid SIWE message'); }
    if (!domainAllowed(siwe.domain)) throw new UnauthorizedException('Domain not allowed');
    const nonceRow = await one<any>('SELECT * FROM auth_nonces WHERE nonce=$1', [siwe.nonce]);
    if (!nonceRow || nonceRow.used_at || new Date(nonceRow.expires_at) < new Date()) throw new UnauthorizedException('Nonce invalid or expired');
    const result = await siwe.verify({ signature, domain: siwe.domain, nonce: siwe.nonce }).catch((e) => ({ success: false, error: e }));
    if (!(result as any).success) throw new UnauthorizedException('Signature verification failed');
    await q('UPDATE auth_nonces SET used_at=now(), address=$2 WHERE nonce=$1', [siwe.nonce, siwe.address]);

    const address = siwe.address.toLowerCase();
    let wallet = await one<any>('SELECT * FROM wallets WHERE lower(address)=lower($1)', [siwe.address]);
    let user: any;
    if (wallet) {
      user = await one<any>('SELECT * FROM users WHERE id=$1', [wallet.user_id]);
    } else {
      const role = config.adminAddresses.includes(address) ? 'platform_admin' : 'user';
      const users = await q<any>('INSERT INTO users(role) VALUES($1) RETURNING *', [role]);
      user = users[0];
      await q('INSERT INTO wallets(user_id, address, chain_id) VALUES($1,$2,$3)', [user.id, siwe.address, siwe.chainId]);
    }
    if (config.adminAddresses.includes(address) && user.role !== 'platform_admin') {
      await q("UPDATE users SET role='platform_admin' WHERE id=$1", [user.id]);
      user.role = 'platform_admin';
    }
    const token = await signSession({ id: user.id, address: siwe.address, role: user.role, displayName: user.display_name });
    // Preview iframes (*.e2b.app) are cross-site: cookies need SameSite=None + Secure there.
    // Same-site deployments (e.g. *.vercel.app behind rewrites) get Lax, Secure over https.
    const crossSite = siwe.domain.endsWith('.e2b.app');
    const overHttps = (siwe.uri ?? '').startsWith('https://');
    res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: crossSite ? 'none' : 'lax', secure: crossSite || overHttps, maxAge: 7 * 86400e3, path: '/' });
    await audit(user.id, siwe.address, 'auth_login', 'users', user.id, { chainId: siwe.chainId });
    return { user: { id: user.id, address: siwe.address, role: user.role, displayName: user.display_name } };
  }

  @Public() @Get('me')
  async me(@Req() req: any) {
    const user = await readSession(req);
    return { user };
  }

  @Post('logout')
  async logout(@Res({ passthrough: true }) res: any) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Post('profile')
  async profile(@CurrentUser() user: SessionUser, @Body() body: { displayName?: string; email?: string }) {
    await q('UPDATE users SET display_name=COALESCE($2, display_name), email=COALESCE($3, email) WHERE id=$1', [user.id, body.displayName ?? null, body.email ?? null]);
    return { ok: true };
  }
}
