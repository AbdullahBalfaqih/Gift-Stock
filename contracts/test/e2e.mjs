// StockGifts contract-level E2E. Deploys FRESH contracts to the TEST chain and
// exercises escrow, clubs, memberships and campaigns directly (no API/DB).
// Run: npm run test:contracts   (chain must be running: npm run chain)
import { createPublicClient, createWalletClient, http, defineChain, parseUnits, keccak256, toBytes } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import fs from 'node:fs';
import path from 'node:path';

const RPC = process.env.SETTLEMENT_RPC_URL ?? 'http://127.0.0.1:8545';
const CHAIN_ID = Number(process.env.SETTLEMENT_CHAIN_ID ?? 1337);
const chain = defineChain({ id: CHAIN_ID, name: 'StockGifts TEST', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain, transport: http(RPC) });
const art = n => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'contracts', 'artifacts', n + '.json'), 'utf8'));

const K = {
  admin: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  alice: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  bob: '0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba',
  carol: '0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e',
};
const acct = Object.fromEntries(Object.entries(K).map(([k, v]) => [k, privateKeyToAccount(v)]));
const wallet = Object.fromEntries(Object.entries(acct).map(([k, a]) => [k, createWalletClient({ account: a, chain, transport: http(RPC) })]));

let passed = 0, failed = 0;
function ok(name, cond, extra = '') { if (cond) { passed++; console.log('  PASS', name, extra); } else { failed++; console.log('  FAIL', name, extra); } }
const U = v => parseUnits(String(v), 8);
async function send(w, tx) { const h = await w.sendTransaction({ ...tx, chain, account: w.account }); const r = await pub.waitForTransactionReceipt({ hash: h }); if (r.status !== 'success') throw new Error('tx reverted'); return r; }
async function deploy(name, args = []) { const a = art(name); const r = await send(wallet.admin, { data: a.bytecode, args: undefined, ...{ to: undefined } , ...deployData(a, args) }); return r.contractAddress; }
function deployData(a, args) {
  // encodeDeployData via viem
  return { data: encodeDeploy(a, args) };
}
import { encodeDeployData } from 'viem';
function encodeDeploy(a, args) { return encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args }); }
async function read(address, name, fn, args = []) { return pub.readContract({ address, abi: art(name).abi, functionName: fn, args }); }
async function write(w, address, name, fn, args = []) {
  const a = art(name);
  const h = await w.writeContract({ address, abi: a.abi, functionName: fn, args, chain, account: w.account });
  const r = await pub.waitForTransactionReceipt({ hash: h });
  if (r.status !== 'success') throw new Error(fn + ' reverted');
  return r;
}
async function reverts(w, address, name, fn, args = []) {
  try { await pub.simulateContract({ address, abi: art(name).abi, functionName: fn, args, account: w.account }); return false; }
  catch { return true; }
}
const bal = (token, who) => read(token, 'TestStockToken', 'balanceOf', [who]);
const now = async () => Number((await pub.getBlock()).timestamp);
async function advance(sec) { await pub.request({ method: 'evm_increaseTime', params: [sec] }); await pub.request({ method: 'evm_mine', params: [] }); }

console.log('StockGifts contract E2E on chain', CHAIN_ID);
const token = await deploy('TestStockToken', ['TEST Stock', 'tTEST', 8, acct.admin.address]);
const escrow = await deploy('GiftEscrow');
const registry = await deploy('ClubRegistry');
const membership = await deploy('MembershipManager', [registry]);
const campaign = await deploy('CampaignManager', [escrow]);
ok('deployed 5 contracts', !!token && !!escrow && !!registry && !!membership && !!campaign);

await write(wallet.admin, token, 'TestStockToken', 'mint', [acct.alice.address, U(1000)]);
await write(wallet.admin, token, 'TestStockToken', 'mint', [acct.bob.address, U(10)]);
ok('mint alice 1000', (await bal(token, acct.alice.address)) === U(1000));
ok('decimals 8', (await read(token, 'TestStockToken', 'decimals')) === 8);
ok('uiMultiplier WAD', (await read(token, 'TestStockToken', 'uiMultiplier')) === 10n ** 18n);

// ---- GiftEscrow: directed gift + claim ----
console.log('\n[Escrow] directed gift + claim');
await write(wallet.alice, token, 'TestStockToken', 'approve', [escrow, U(1000)]);
const exp = BigInt(await now() + 3600);
const r1 = await write(wallet.alice, escrow, 'GiftEscrow', 'createGift', [token, acct.bob.address, U(10), keccak256(toBytes('hi')), '0x' + '00'.repeat(32), 0n, exp]);
ok('escrow holds 10', (await bal(token, escrow)) === U(10));
const bobBefore = await bal(token, acct.bob.address);
await write(wallet.bob, escrow, 'GiftEscrow', 'claim', [1n, '0x' + '00'.repeat(32)]);
ok('bob claimed +10', (await bal(token, acct.bob.address)) - bobBefore === U(10));
ok('gift status Claimed', (await read(escrow, 'GiftEscrow', 'gifts', [1n]))[8] === 2);

// ---- wrong recipient rejected ----
console.log('\n[Escrow] wrong recipient rejected');
await write(wallet.alice, escrow, 'GiftEscrow', 'createGift', [token, acct.carol.address, U(5), '0x' + '00'.repeat(32), '0x' + '00'.repeat(32), 0n, exp]);
ok('bob cannot claim carol gift', await reverts(wallet.bob, escrow, 'GiftEscrow', 'claim', [2n, '0x' + '00'.repeat(32)]));
ok('isClaimable false NOT_RECIPIENT', (await read(escrow, 'GiftEscrow', 'isClaimable', [2n, acct.bob.address, '0x' + '00'.repeat(32)]))[1] === 'NOT_RECIPIENT');

// ---- open link: secret enforced ----
console.log('\n[Escrow] open claim link secret');
const secret = '0x' + 'ab'.repeat(32);
const secretHash = keccak256(toBytes(secret));
await write(wallet.alice, escrow, 'GiftEscrow', 'createGift', [token, '0x0000000000000000000000000000000000000000', U(7), '0x' + '00'.repeat(32), secretHash, 0n, exp]);
ok('wrong secret rejected', await reverts(wallet.carol, escrow, 'GiftEscrow', 'claim', [3n, '0x' + '00'.repeat(32)]));
await write(wallet.bob, escrow, 'GiftEscrow', 'claim', [3n, secret]);
ok('correct secret claims', (await read(escrow, 'GiftEscrow', 'gifts', [3n]))[8] === 2);

// ---- cancel + refund ----
console.log('\n[Escrow] cancel + refund');
const aliceBefore = await bal(token, acct.alice.address);
await write(wallet.alice, escrow, 'GiftEscrow', 'createGift', [token, acct.bob.address, U(3), '0x' + '00'.repeat(32), '0x' + '00'.repeat(32), 0n, exp]);
await write(wallet.alice, escrow, 'GiftEscrow', 'cancel', [4n]);
ok('claimed-after-cancel reverts', await reverts(wallet.bob, escrow, 'GiftEscrow', 'claim', [4n, '0x' + '00'.repeat(32)]));
await write(wallet.alice, escrow, 'GiftEscrow', 'refund', [4n]);
ok('alice refunded', (await bal(token, acct.alice.address)) === aliceBefore);
ok('gift status Refunded', (await read(escrow, 'GiftEscrow', 'gifts', [4n]))[8] === 5);

// ---- expire + refund ----
console.log('\n[Escrow] expire + refund');
const shortExp = BigInt(await now() + 60);
await write(wallet.alice, escrow, 'GiftEscrow', 'createGift', [token, acct.bob.address, U(2), '0x' + '00'.repeat(32), '0x' + '00'.repeat(32), 0n, shortExp]);
await advance(120);
ok('claim after expiry reverts', await reverts(wallet.bob, escrow, 'GiftEscrow', 'claim', [5n, '0x' + '00'.repeat(32)]));
await write(wallet.carol, escrow, 'GiftEscrow', 'expire', [5n]); // anyone may expire
await write(wallet.alice, escrow, 'GiftEscrow', 'refund', [5n]);
ok('expired gift refunded', (await read(escrow, 'GiftEscrow', 'gifts', [5n]))[8] === 5);

// ---- sendTo directs an open gift ----
console.log('\n[Escrow] sendTo');
await write(wallet.alice, escrow, 'GiftEscrow', 'createGift', [token, '0x0000000000000000000000000000000000000000', U(4), '0x' + '00'.repeat(32), secretHash, 0n, BigInt(await now() + 3600)]);
await write(wallet.alice, escrow, 'GiftEscrow', 'sendTo', [6n, acct.bob.address]);
await write(wallet.bob, escrow, 'GiftEscrow', 'claim', [6n, '0x' + '00'.repeat(32)]);
ok('directed open gift claimed', (await read(escrow, 'GiftEscrow', 'gifts', [6n]))[8] === 2);

// ---- Clubs + dynamic membership ----
console.log('\n[Clubs] tiers + dynamic membership');
await write(wallet.admin, registry, 'ClubRegistry', 'createClub', ['Test Club', token, acct.admin.address]);
await write(wallet.admin, registry, 'ClubRegistry', 'addTier', [1n, 'Member', U(10)]);
await write(wallet.admin, registry, 'ClubRegistry', 'addTier', [1n, 'Whale', U(50)]);
await write(wallet.admin, registry, 'ClubRegistry', 'addBenefit', [1n, 1n, 'Newsletter']);
// bob has 10 + 7 + 4 = 21 from claims above => Member tier
const chk = await read(membership, 'MembershipManager', 'check', [1n, acct.bob.address]);
ok('bob eligible tier 1', chk[0] === true && chk[1] === 1n, 'balance=' + chk[2]);
await write(wallet.bob, membership, 'MembershipManager', 'activate', [1n]);
ok('membership active', (await read(membership, 'MembershipManager', 'check', [1n, acct.bob.address]))[3] === true);
ok('revoke while eligible reverts', await reverts(wallet.admin, membership, 'MembershipManager', 'revoke', [1n, acct.bob.address]));
// bob sells down below 10
const bobBal = await bal(token, acct.bob.address);
await write(wallet.bob, token, 'TestStockToken', 'transfer', [acct.carol.address, bobBal - U(5)]);
const chk2 = await read(membership, 'MembershipManager', 'check', [1n, acct.bob.address]);
ok('bob no longer eligible', chk2[0] === false && chk2[2] === U(5));
await write(wallet.admin, membership, 'MembershipManager', 'revoke', [1n, acct.bob.address]);
ok('membership revoked', (await read(membership, 'MembershipManager', 'check', [1n, acct.bob.address]))[3] === false);

// ---- Campaigns ----
console.log('\n[Campaigns] budget + dispatch + close');
await write(wallet.admin, token, 'TestStockToken', 'mint', [acct.alice.address, U(100)]);
await write(wallet.alice, token, 'TestStockToken', 'approve', [campaign, U(20)]);
const cExp = BigInt(await now() + 3600);
await write(wallet.alice, campaign, 'CampaignManager', 'createCampaign', [token, U(20), U(5), cExp]);
ok('campaign budget held', (await bal(token, campaign)) === U(20));
await write(wallet.alice, campaign, 'CampaignManager', 'dispatch', [1n, acct.bob.address, U(5), BigInt(await now() + 3600)]);
ok('dispatch created escrow gift', (await read(campaign, 'CampaignManager', 'isCampaignGift', [1n, 7n])) === true);
await write(wallet.bob, escrow, 'GiftEscrow', 'claim', [7n, '0x' + '00'.repeat(32)]);
ok('campaign gift claimed', (await read(escrow, 'GiftEscrow', 'gifts', [7n]))[8] === 2);
ok('close before end reverts', await reverts(wallet.alice, campaign, 'CampaignManager', 'close', [1n]));
await advance(3700);
const alicePreClose = await bal(token, acct.alice.address);
await write(wallet.alice, campaign, 'CampaignManager', 'close', [1n]);
ok('remaining budget withdrawn', (await bal(token, acct.alice.address)) - alicePreClose === U(15));

// ---- memo transfer ----
console.log('\n[Token] transferWithMemo');
const memo = keccak256(toBytes('gift-memo'));
await write(wallet.alice, token, 'TestStockToken', 'transferWithMemo', [acct.carol.address, U(1), memo]);
ok('memo transfer ok', true);

console.log(`\n==== CONTRACT RESULT: ${passed} passed, ${failed} failed ====`);
process.exit(failed ? 1 : 0);
