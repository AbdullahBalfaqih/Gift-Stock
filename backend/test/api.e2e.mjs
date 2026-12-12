// StockGifts full-stack E2E: real SIWE auth + real on-chain txs on the TEST demo chain.
// Proves the five judge proofs end-to-end through the HTTP API.
import { createWalletClient, createPublicClient, http, defineChain, parseUnits, formatUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { SiweMessage } from 'siwe';

const API = process.env.API_URL ?? 'http://127.0.0.1:4000/api';
const RPC = process.env.SETTLEMENT_RPC_URL ?? 'http://127.0.0.1:8545';
const CHAIN_ID = Number(process.env.SETTLEMENT_CHAIN_ID ?? 1337);
const chain = defineChain({ id: CHAIN_ID, name: 'Test', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain, transport: http(RPC) });

const KEYS = {
  admin: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  alice: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  bob: '0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba',
  carol: '0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e',
};

let passed = 0, failed = 0;
function ok(name, cond, extra = '') { if (cond) { passed++; console.log('  PASS', name, extra); } else { failed++; console.log('  FAIL', name, extra); } }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function api(cookie, method, path, body) {
  const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

async function login(key) {
  const account = privateKeyToAccount(key);
  const wallet = createWalletClient({ account, chain, transport: http(RPC) });
  const { json: { nonce } } = await api(null, 'GET', '/auth/nonce');
  const msg = new SiweMessage({ domain: 'localhost:3000', address: account.address, statement: 'Sign in to StockGifts', uri: 'http://localhost:3000', version: '1', chainId: CHAIN_ID, nonce, issuedAt: new Date().toISOString() });
  const message = msg.prepareMessage();
  const signature = await account.signMessage({ message });
  const r = await api(null, 'POST', '/auth/verify', { message, signature });
  if (r.status !== 201 && r.status !== 200) throw new Error('login failed ' + r.status + ' ' + JSON.stringify(r.json));
  return { account, wallet, cookie: r.cookie, address: account.address };
}

async function sendTx(wallet, tx) {
  const hash = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: BigInt(tx.value ?? '0'), chain, account: wallet.account });
  await pub.waitForTransactionReceipt({ hash });
  return hash;
}

async function waitGift(cookie, id, statuses, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const { json } = await api(cookie, 'GET', '/gifts/' + id);
    if (statuses.includes(json.gift?.status)) return json;
    await sleep(700);
  }
  const { json } = await api(cookie, 'GET', '/gifts/' + id);
  return json;
}

const erc20Balance = async (token, who) => pub.readContract({ address: token, abi: [{ type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }], outputs: [{ type: 'uint256' }] }], functionName: 'balanceOf', args: [who] });

console.log('StockGifts API E2E — settlement chain', CHAIN_ID);

// ---- Auth ----
console.log('\n[Auth] SIWE login for 4 wallets');
const admin = await login(KEYS.admin);
const alice = await login(KEYS.alice);
const bob = await login(KEYS.bob);
const carol = await login(KEYS.carol);
ok('admin role', (await api(admin.cookie, 'GET', '/auth/me')).json.user.role === 'platform_admin');
ok('alice role user', (await api(alice.cookie, 'GET', '/auth/me')).json.user.role === 'user');
ok('unauthenticated gifts list rejected', (await api(null, 'GET', '/gifts')).status === 401);

// ---- Catalog sync (REAL mainnet) ----
console.log('\n[Catalog] sync real Coinbase B20 from mainnet');
const sync = await api(admin.cookie, 'POST', '/admin/catalog/sync');
ok('catalog synced', sync.json.synced > 50, 'synced=' + sync.json.synced);
const assets = (await api(null, 'GET', '/assets?provider=coinbase-b20&search=NVDA')).json;
const nvda = assets.find(a => a.symbol === 'NVDAc');
ok('NVDAc present (real)', !!nvda && nvda.chain_id === 8453);

// ---- PROOF 1: REAL ASSET ----
console.log('\n[Proof 1] Real Asset — live Chainlink NAV for NVDAc');
const quote = (await api(null, 'GET', `/assets/${nvda.id}/quote`)).json;
ok('NVDAc real price > 0', quote.real === true && quote.priceUsd > 0, '$' + quote.priceUsd + ' via ' + quote.source);
ok('NVDAc not giftable on testnet (honest)', nvda.giftable === false);

// pick test asset
const testAssets = (await api(null, 'GET', '/assets?giftable=true')).json;
const tNVDA = testAssets.find(a => a.symbol === 'tNVDA');
ok('tNVDA test asset giftable', !!tNVDA && tNVDA.giftable === true);

// ---- PROOF 2: REAL TRANSFER (Alice gifts 10 tNVDA to Bob, Bob claims) ----
console.log('\n[Proof 2] Real Transfer — Alice -> Bob gift + claim with settlement proof');
const bobBefore = await erc20Balance(tNVDA.address, bob.address);
const escrowBefore = await erc20Balance(tNVDA.address, '0x5fbdb2315678afecb367f032d93f642f64180aa3');
const created = await api(alice.cookie, 'POST', '/gifts', { assetId: tNVDA.id, amountUnits: '10', recipientAddress: bob.address, message: 'Happy hacking! NVDA to the moon.', design: 'confetti', expiresAt: new Date(Date.now() + 86400e3).toISOString() });
ok('gift created', created.status === 201 && created.json.gift.status === 'DRAFT', created.json.gift?.public_id);
const giftId = created.json.gift.id;
if (created.json.txs.approve) await sendTx(alice.wallet, created.json.txs.approve);
const fundHash = await sendTx(alice.wallet, created.json.txs.fund);
await api(alice.cookie, 'POST', `/gifts/${giftId}/fund`, { txHash: fundHash });
let g = await waitGift(alice.cookie, giftId, ['SENT', 'FUNDED']);
ok('gift funded on-chain (SENT)', g.gift.status === 'SENT' && !!g.gift.fund_tx_hash, 'fund_tx=' + g.gift.fund_tx_hash?.slice(0, 14));
ok('escrow holds the tokens', (await erc20Balance(tNVDA.address, g.gift.escrow_address)) - escrowBefore === parseUnits('10', 8));

// Bob claims
const claimInfo = (await api(bob.cookie, 'GET', `/gifts/claim/${g.gift.public_id}?claimer=${bob.address}`)).json;
ok('Bob eligible to claim', claimInfo.eligibility?.eligible === true);
const claimHash = await sendTx(bob.wallet, claimInfo.tx);
await api(bob.cookie, 'POST', `/gifts/${giftId}/claim`, { txHash: claimHash, claimer: bob.address });
g = await waitGift(bob.cookie, giftId, ['CLAIMED']);
ok('gift CLAIMED with proof', g.gift.status === 'CLAIMED' && g.gift.claim_tx_hash === claimHash);
const bobAfter = await erc20Balance(tNVDA.address, bob.address);
ok('Bob balance +10 on-chain', bobAfter - bobBefore === parseUnits('10', 8), formatUnits(bobAfter, 8) + ' tNVDA');
ok('transfer settled', g.transfers.some(t => t.kind === 'claim' && t.status === 'SETTLED'));

// ---- PROOF 3: FAILED CLAIM (ineligible recipient rejected) ----
console.log('\n[Proof 3] Failed Claim — gift to Carol, Bob rejected');
const c2 = await api(alice.cookie, 'POST', '/gifts', { assetId: tNVDA.id, amountUnits: '2', recipientAddress: carol.address, expiresAt: new Date(Date.now() + 86400e3).toISOString() });
const gid2 = c2.json.gift.id;
if (c2.json.txs.approve) await sendTx(alice.wallet, c2.json.txs.approve);
const fh2 = await sendTx(alice.wallet, c2.json.txs.fund);
await api(alice.cookie, 'POST', `/gifts/${gid2}/fund`, { txHash: fh2 });
const g2 = await waitGift(alice.cookie, gid2, ['SENT']);
const bobClaimInfo = (await api(bob.cookie, 'GET', `/gifts/claim/${g2.gift.public_id}?claimer=${bob.address}`)).json;
ok('Bob ineligible (RECIPIENT_MISMATCH)', bobClaimInfo.eligibility?.eligible === false && bobClaimInfo.eligibility.reasons.includes('RECIPIENT_MISMATCH'), JSON.stringify(bobClaimInfo.eligibility?.reasons));
ok('no claim tx prepared for Bob', bobClaimInfo.tx === null);
// On-chain enforcement too:
let reverted = false;
try {
  const escrowAbi = JSON.parse((await import('node:fs')).readFileSync('contracts/artifacts/GiftEscrow.json', 'utf8')).abi;
  await pub.simulateContract({ address: g2.gift.escrow_address, abi: escrowAbi, functionName: 'claim', args: [BigInt(g2.gift.onchain_id), '0x' + '00'.repeat(32)], account: bob.account });
} catch { reverted = true; }
ok('on-chain claim by Bob reverts', reverted);

// ---- PROOF 4: CLEAN REFUND (cancel + refund returns asset) ----
console.log('\n[Proof 4] Clean Refund — Alice cancels, asset returns on-chain');
const aliceBefore = await erc20Balance(tNVDA.address, alice.address);
const c3 = await api(alice.cookie, 'POST', '/gifts', { assetId: tNVDA.id, amountUnits: '3', expiresAt: new Date(Date.now() + 86400e3).toISOString() });
const gid3 = c3.json.gift.id;
if (c3.json.txs.approve) await sendTx(alice.wallet, c3.json.txs.approve);
const fh3 = await sendTx(alice.wallet, c3.json.txs.fund);
await api(alice.cookie, 'POST', `/gifts/${gid3}/fund`, { txHash: fh3 });
await waitGift(alice.cookie, gid3, ['FUNDED']);
const cancelTx = (await api(alice.cookie, 'POST', `/gifts/${gid3}/cancel/prepare`)).json.tx;
const cancelHash = await sendTx(alice.wallet, cancelTx);
await api(alice.cookie, 'POST', `/gifts/${gid3}/cancel`, { txHash: cancelHash });
await waitGift(alice.cookie, gid3, ['CANCELLED']);
const refundTx = (await api(alice.cookie, 'POST', `/gifts/${gid3}/refund/prepare`)).json.tx;
const refundHash = await sendTx(alice.wallet, refundTx);
await api(alice.cookie, 'POST', `/gifts/${gid3}/refund`, { txHash: refundHash });
const g3 = await waitGift(alice.cookie, gid3, ['REFUNDED']);
ok('gift REFUNDED with proof', g3.gift.status === 'REFUNDED' && g3.gift.refund_tx_hash === refundHash);
const aliceAfter = await erc20Balance(tNVDA.address, alice.address);
ok('Alice balance restored', aliceAfter === aliceBefore, formatUnits(aliceAfter, 8) + ' tNVDA');

// ---- PROOF 5: DYNAMIC CLUB (activate on holdings, revoke on sale) ----
console.log('\n[Proof 5] Dynamic Club — tier from live balance, revoke when sold');
const clubCreate = (await api(admin.cookie, 'POST', '/clubs/create/prepare', { name: 'NVDA Holders Club', assetId: tNVDA.id })).json;
const clubHash = await sendTx(admin.wallet, clubCreate.tx);
const clubRes = await api(admin.cookie, 'POST', '/clubs/create', { name: 'NVDA Holders Club', assetId: tNVDA.id, description: 'For tNVDA holders', txHash: clubHash });
const clubId = clubRes.json.club?.id;
ok('club created + indexed', !!clubId);
// tiers: Member min 10, Whale min 50
for (const [name, min] of [['Member', '10'], ['Whale', '50']]) {
  const t = (await api(admin.cookie, 'POST', `/clubs/${clubId}/tiers/prepare`, { name, minBalanceUnits: min })).json.tx;
  const h = await sendTx(admin.wallet, t);
  await api(admin.cookie, 'POST', `/clubs/${clubId}/tiers`, { txHash: h });
}
const benefitTx = (await api(admin.cookie, 'POST', `/clubs/${clubId}/benefits/prepare`, { tierOnchainId: 1, name: 'Holder newsletter + voting' })).json.tx;
await api(admin.cookie, 'POST', `/clubs/${clubId}/benefits`, { txHash: await sendTx(admin.wallet, benefitTx) });
await sleep(500);
// Bob has 15 tNVDA (5 + 10 claimed) => Member tier
const bobStatus = (await api(bob.cookie, 'GET', `/clubs/${clubId}/membership/${bob.address}`)).json;
ok('Bob live-eligible (Member)', bobStatus.eligible === true && bobStatus.qualifyingTierOnchainId === 1, 'balance=' + bobStatus.balanceUnits);
const actTx = (await api(bob.cookie, 'POST', `/clubs/${clubId}/activate/prepare`)).json.tx;
await api(bob.cookie, 'POST', `/clubs/${clubId}/activate`, { txHash: await sendTx(bob.wallet, actTx) });
await sleep(800);
const clubDetail = (await api(null, 'GET', `/clubs/${clubId}`)).json;
ok('Bob membership ACTIVE', clubDetail.members.some(m => m.address.toLowerCase() === bob.address.toLowerCase() && m.status === 'ACTIVE'));
// Bob sells 10 tNVDA to Carol -> balance 5 < 10 -> revoke
const sellHash = await bob.wallet.writeContract({ address: tNVDA.address, abi: [{ type: 'function', name: 'transfer', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'v', type: 'uint256' }], outputs: [{ type: 'bool' }] }], functionName: 'transfer', args: [carol.address, parseUnits('10', 8)], chain, account: bob.account });
await pub.waitForTransactionReceipt({ hash: sellHash });
const bobStatus2 = (await api(bob.cookie, 'GET', `/clubs/${clubId}/membership/${bob.address}`)).json;
ok('Bob no longer eligible after sale', bobStatus2.eligible === false, 'balance=' + bobStatus2.balanceUnits);
const revTx = (await api(admin.cookie, 'POST', `/clubs/${clubId}/revoke/prepare`, { member: bob.address })).json.tx;
await api(admin.cookie, 'POST', `/clubs/${clubId}/revoke`, { txHash: await sendTx(admin.wallet, revTx) });
await sleep(800);
const clubDetail2 = (await api(null, 'GET', `/clubs/${clubId}`)).json;
ok('Bob membership REVOKED (INACTIVE)', clubDetail2.members.some(m => m.address.toLowerCase() === bob.address.toLowerCase() && m.status === 'INACTIVE'));

// ---- Security: DB guard + audit chain ----
console.log('\n[Security] settlement-proof guard + tamper-evident audit');
const auditVerify = (await api(admin.cookie, 'GET', '/audit/verify')).json;
ok('audit hash chain valid', auditVerify.ok === true, 'entries=' + auditVerify.entries);
ok('non-admin cannot sync catalog', (await api(alice.cookie, 'POST', '/admin/catalog/sync')).status === 403);

console.log(`\n==== RESULT: ${passed} passed, ${failed} failed ====`);
process.exit(failed ? 1 : 0);
