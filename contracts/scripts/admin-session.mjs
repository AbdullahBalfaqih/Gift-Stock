// Sign in to the local API as the deployer (SIWE) and run an admin action.
//   node contracts/scripts/admin-session.mjs catalog-sync
//   node contracts/scripts/admin-session.mjs stats
import fs from 'node:fs';
import path from 'node:path';
import { privateKeyToAccount } from 'viem/accounts';
import { SiweMessage } from 'siwe';

const API = process.env.API_URL ?? 'http://127.0.0.1:4000/api';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const { key } = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'contracts', '.deployer.json'), 'utf8'));
const account = privateKeyToAccount(key);

let cookie = '';
async function req(method, p, body) {
  const res = await fetch(API + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = res.headers.getSetCookie?.() ?? [];
  if (sc.length) cookie = sc.map(c => c.split(';')[0]).join('; ');
  const t = await res.text();
  let j; try { j = JSON.parse(t); } catch { j = t; }
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${typeof j === 'string' ? j.slice(0, 300) : JSON.stringify(j).slice(0, 300)}`);
  return j;
}

const { nonce } = await req('GET', '/auth/nonce');
const url = new URL(ORIGIN);
const msg = new SiweMessage({
  domain: url.host, address: account.address,
  statement: 'Sign in to StockGifts. Non-custodial stock gifting on Base Sepolia.',
  uri: ORIGIN, version: '1', chainId: 84532, nonce, issuedAt: new Date().toISOString(),
});
const message = msg.prepareMessage();
const signature = await account.signMessage({ message });
const me = await req('POST', '/auth/verify', { message, signature });
console.log('signed in as', me.user.address, 'role', me.user.role);

const action = process.argv[2] ?? 'stats';
if (action === 'catalog-sync') {
  const r = await req('POST', '/admin/catalog/sync');
  console.log('catalog sync:', JSON.stringify(r));
} else if (action === 'stats') {
  console.log(JSON.stringify(await req('GET', '/admin/stats'), null, 1));
} else if (action === 'deployments') {
  console.log(JSON.stringify(await req('GET', '/admin/deployments'), null, 1));
} else if (action === 'indexer-sync') {
  console.log(JSON.stringify(await req('POST', '/admin/indexer/sync')));
} else if (action === 'audit-verify') {
  console.log(JSON.stringify(await req('GET', '/audit/verify')));
} else {
  console.log('unknown action');
}
