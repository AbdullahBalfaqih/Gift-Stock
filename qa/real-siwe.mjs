import { SiweMessage } from 'siwe';
import { Wallet } from 'ethers';

const BASE = process.env.BASE_URL || 'https://gift-stock-kappa.vercel.app';
const w = Wallet.createRandom();

const nres = await fetch(BASE + '/api/auth/nonce');
const { nonce } = await nres.json();
console.log('nonce', nres.status, !!nonce, 'addr', w.address);

const msg = new SiweMessage({
  domain: 'gift-stock-kappa.vercel.app',
  address: w.address,
  statement: 'Sign in to StockGifts. Non-custodial stock gifting on Base Sepolia.',
  uri: BASE,
  version: '1',
  chainId: 84532,
  nonce,
  issuedAt: new Date().toISOString(),
});
const message = msg.prepareMessage();
const signature = await w.signMessage(message);
const vres = await fetch(BASE + '/api/auth/verify', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ message, signature }),
});
const vbody = await vres.text();
console.log('verify', vres.status, vbody.slice(0, 160));
const cookie = vres.headers.getSetCookie?.().map((c) => c.split(';')[0]).join('; ') || vres.headers.get('set-cookie');
console.log('cookie set:', !!cookie);

const me = await fetch(BASE + '/api/auth/me', { headers: { cookie } });
console.log('me', me.status, (await me.text()).slice(0, 160));
const gifts = await fetch(BASE + '/api/gifts', { headers: { cookie } });
console.log('gifts', gifts.status, (await gifts.text()).slice(0, 160));
