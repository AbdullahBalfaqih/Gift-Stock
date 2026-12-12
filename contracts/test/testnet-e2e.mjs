// End-to-end verification of StockGifts against LIVE Base Sepolia (chainId 84532)
// and LIVE Base mainnet (chainId 8453) catalog + Chainlink feeds.
// Every transaction hash recorded here is broadcast to https://sepolia.base.org
// and verifiable on https://sepolia.basescan.org.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createPublicClient, createWalletClient, http, parseEther, formatEther } from 'viem';
import { baseSepolia } from 'viem/chains';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { SiweMessage } from 'siwe';

const ROOT = process.cwd();
const API = process.env.API_URL ?? 'http://127.0.0.1:4000/api';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const RPC = process.env.SETTLEMENT_RPC_URL ?? 'https://sepolia.base.org';
const EXPLORER = 'https://sepolia.basescan.org';

const deployerJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts', '.deployer.json'), 'utf8'));
const senderAccount = privateKeyToAccount(deployerJson.key);

// Persist secondary test wallet so its testnet ETH and tokens are never lost.
const walletsPath = path.join(ROOT, 'contracts', '.testnet-wallets.json');
let walletsData = fs.existsSync(walletsPath) ? JSON.parse(fs.readFileSync(walletsPath, 'utf8')) : {};
if (!walletsData.bob?.key) {
  const bobKey = generatePrivateKey();
  const bobAcc = privateKeyToAccount(bobKey);
  walletsData.bob = { address: bobAcc.address, key: bobKey };
  fs.writeFileSync(walletsPath, JSON.stringify(walletsData, null, 2));
}
const bobAccount = privateKeyToAccount(walletsData.bob.key);

const chain = { ...baseSepolia, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http(RPC, { timeout: 60_000 }) });
const senderWallet = createWalletClient({ account: senderAccount, chain, transport: http(RPC, { timeout: 60_000 }) });
const bobWallet = createWalletClient({ account: bobAccount, chain, transport: http(RPC, { timeout: 60_000 }) });

const results = [];
const txs = [];
function check(name, cond, detail = '') {
  results.push({ name, pass: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) throw new Error(`Check failed: ${name} (${detail})`);
}

async function sendPrepared(walletClient, account, tx, label) {
  const nonce = await pub.getTransactionCount({ address: account.address, blockTag: 'pending' });
  const hash = await walletClient.sendTransaction({
    account,
    chain,
    to: tx.to,
    data: tx.data,
    value: tx.value ? BigInt(tx.value) : 0n,
    nonce,
  });
  const rc = await pub.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 180_000 });
  if (rc.status !== 'success') throw new Error(`${label} reverted: ${EXPLORER}/tx/${hash}`);
  txs.push({ label, from: account.address, to: tx.to, txHash: hash, blockNumber: rc.blockNumber.toString(), gasUsed: rc.gasUsed.toString(), explorer: `${EXPLORER}/tx/${hash}` });
  console.log(`  ⛓  ${label}: ${hash} (block ${rc.blockNumber})`);
  return hash;
}

class Session {
  constructor(account) { this.account = account; this.cookie = ''; }
  async req(method, p, body, extraHeaders = {}) {
    const res = await fetch(API + p, {
      method,
      headers: { 'Content-Type': 'application/json', ...(this.cookie ? { cookie: this.cookie } : {}), ...extraHeaders },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.getSetCookie?.() ?? [];
    if (sc.length) this.cookie = sc.map(c => c.split(';')[0]).join('; ');
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, ok: res.ok, data: json };
  }
  async login() {
    const { data: { nonce } } = await this.req('GET', '/auth/nonce');
    const u = new URL(ORIGIN);
    const msg = new SiweMessage({
      domain: u.host,
      address: this.account.address,
      statement: 'Sign in to StockGifts. Non-custodial stock gifting on Base Sepolia.',
      uri: ORIGIN,
      version: '1',
      chainId: 84532,
      nonce,
      issuedAt: new Date().toISOString(),
    });
    const message = msg.prepareMessage();
    const signature = await this.account.signMessage({ message });
    const r = await this.req('POST', '/auth/verify', { message, signature });
    if (!r.ok) throw new Error(`SIWE failed for ${this.account.address}: ${JSON.stringify(r.data)}`);
    return r.data;
  }
}

console.log('=== StockGifts Live Base Sepolia (84532) E2E Verification ===');
console.log('Sender (Admin):', senderAccount.address);
console.log('Recipient (Bob):', bobAccount.address);

// Ensure Bob has a tiny amount of Base Sepolia ETH for gas (~0.000015 ETH = 15,000 gwei)
const bobEth = await pub.getBalance({ address: bobAccount.address });
if (bobEth < parseEther('0.000008')) {
  const topup = parseEther('0.000015');
  const nonce = await pub.getTransactionCount({ address: senderAccount.address, blockTag: 'pending' });
  const hash = await senderWallet.sendTransaction({ account: senderAccount, chain, to: bobAccount.address, value: topup, nonce });
  const rc = await pub.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 180_000 });
  txs.push({ label: 'Fund recipient Bob gas (0.000015 ETH)', from: senderAccount.address, to: bobAccount.address, txHash: hash, blockNumber: rc.blockNumber.toString(), gasUsed: rc.gasUsed.toString(), explorer: `${EXPLORER}/tx/${hash}` });
  console.log('Funded Bob gas tx:', hash);
}

const sender = new Session(senderAccount);
const bob = new Session(bobAccount);

// 1. Health & chain configuration
const health = await sender.req('GET', '/health');
check('1. Health endpoint reports Base Sepolia (84532) + Base Mainnet (8453)', health.ok && health.data.settlementChainId === 84532 && health.data.catalogChainId === 8453, `settlement=${health.data.settlementChainId}, catalog=${health.data.catalogChainId}`);

// 2. SIWE auth for Sender (platform_admin) and Bob (user)
const senderAuth = await sender.login();
const bobAuth = await bob.login();
check('2. EIP-4361 SIWE login on chain 84532 (admin + user)', senderAuth.user?.role === 'platform_admin' && bobAuth.user?.role === 'user', `sender=${senderAuth.user?.role}, bob=${bobAuth.user?.role}`);

// 3. Non-admin access control
const forbidden = await bob.req('POST', '/admin/catalog/sync');
check('3. Non-admin blocked from admin endpoints (403)', forbidden.status === 403, `status=${forbidden.status}`);

// 4. Real Coinbase B20 catalog + Live Base Mainnet Chainlink Oracle quote
const catalogRes = await sender.req('GET', '/assets?chainId=8453');
const nvdaReal = catalogRes.data.find(a => a.symbol === 'NVDAc' || a.symbol?.toUpperCase().includes('NVDA'));
check('4. Real Coinbase B20 catalog indexed & marked read-only (giftable=false)', catalogRes.data.length >= 50 && nvdaReal && nvdaReal.giftable === false, `count=${catalogRes.data.length}, sample=${nvdaReal?.symbol} (${nvdaReal?.address})`);

const quoteRes = await sender.req('GET', `/assets/${nvdaReal.id}/quote`);
check('5. Live Chainlink Total-Return Oracle price on Base mainnet', quoteRes.ok && Number(quoteRes.data.priceUsd) > 10, `${nvdaReal.symbol}=$${Number(quoteRes.data.priceUsd).toFixed(4)} via feed ${quoteRes.data.feed}`);

// 5. Giftable testnet share units on Base Sepolia (sgNVDA, sgAAPL)
const giftableRes = await sender.req('GET', '/assets?giftable=true');
const sgNVDA = giftableRes.data.find(a => a.symbol === 'sgNVDA');
const sgAAPL = giftableRes.data.find(a => a.symbol === 'sgAAPL');
check('6. Base Sepolia testnet share units registered (sgNVDA & sgAAPL)', !!sgNVDA && !!sgAAPL && sgNVDA.chain_id === 84532 && sgAAPL.chain_id === 84532, `sgNVDA=${sgNVDA?.address}, sgAAPL=${sgAAPL?.address}`);

const senderBalBefore = await sender.req('GET', `/assets/${sgNVDA.id}/balance/${senderAccount.address}`);
check('7. On-chain sgNVDA balance read from Base Sepolia', senderBalBefore.ok && Number(senderBalBefore.data.balanceUnits) >= 100, `sender sgNVDA=${senderBalBefore.data.balanceUnits}`);

// 6. Gift #1: Create (with Idempotency) -> Fund on Base Sepolia -> Wrong-recipient guard -> Claim by Bob on Base Sepolia
const idemKey = 'sepolia-e2e-gift1-' + crypto.randomBytes(4).toString('hex');
const gift1Body = {
  assetId: sgNVDA.id,
  amountUnits: '25',
  recipientAddress: bobAccount.address,
  recipientEmail: 'bob@example.com',
  message: 'Welcome to NVIDIA Testnet Stockholders on Base Sepolia!',
};
const g1Create = await sender.req('POST', '/gifts', gift1Body, { 'Idempotency-Key': idemKey });
const g1Replay = await sender.req('POST', '/gifts', gift1Body, { 'Idempotency-Key': idemKey });
check('8. Create Gift #1 + Idempotency-Key replay protection', g1Create.ok && g1Create.data.gift.id === g1Replay.data.gift.id && !!g1Create.data.txs?.fund, `publicId=${g1Create.data.gift.public_id}`);

const gift1 = g1Create.data.gift;
const g1Txs = g1Create.data.txs;
check('9. Prepare Gift #1 funding transactions (approve + createGift)', !!g1Txs.fund, `escrow=${g1Txs.fund.to}`);

if (g1Txs.approve) {
  await sendPrepared(senderWallet, senderAccount, g1Txs.approve, 'Approve 25 sgNVDA for GiftEscrow');
}
const g1FundHash = await sendPrepared(senderWallet, senderAccount, g1Txs.fund, 'GiftEscrow.createGift (25 sgNVDA -> Bob)');

const g1FundSub = await sender.req('POST', `/gifts/${gift1.id}/fund`, { txHash: g1FundHash });
const g1DetailAfterFund = await sender.req('GET', `/gifts/${gift1.id}`);
const g1Funded = g1DetailAfterFund.data.gift;
check('10. Submit Gift #1 funding tx & index GiftCreated on Base Sepolia', g1FundSub.ok && g1Funded.status === 'SENT' && g1Funded.onchain_id !== null, `onchain_id=${g1Funded.onchain_id}, status=${g1Funded.status}, tx=${g1FundHash}`);

// Wrong-recipient claim preview by sender must be ineligible (RECIPIENT_MISMATCH)
const wrongClaim = await sender.req('GET', `/gifts/claim/${gift1.public_id}?claimer=${senderAccount.address}`);
check('11. Wrong-recipient claim blocked (RECIPIENT_MISMATCH)', wrongClaim.ok && wrongClaim.data.eligibility?.eligible === false && wrongClaim.data.eligibility?.reasons?.includes('RECIPIENT_MISMATCH') && !wrongClaim.data.tx, `reasons=${JSON.stringify(wrongClaim.data.eligibility?.reasons)}`);

// Bob prepares & executes claim of Gift #1 on Base Sepolia
const g1ClaimInfo = await bob.req('GET', `/gifts/claim/${gift1.public_id}?claimer=${bobAccount.address}`);
check('12. Recipient Bob eligible & receives prepared claim transaction', g1ClaimInfo.ok && g1ClaimInfo.data.eligibility?.eligible === true && !!g1ClaimInfo.data.tx, `to=${g1ClaimInfo.data.tx?.to}`);

const g1ClaimHash = await sendPrepared(bobWallet, bobAccount, g1ClaimInfo.data.tx, 'GiftEscrow.claim (Bob claims 25 sgNVDA)');
const g1ClaimSub = await bob.req('POST', `/gifts/${gift1.id}/claim`, { txHash: g1ClaimHash, claimer: bobAccount.address });
const g1DetailAfterClaim = await bob.req('GET', `/gifts/${gift1.id}`);
const bobBalAfter = await bob.req('GET', `/assets/${sgNVDA.id}/balance/${bobAccount.address}`);
check('13. Bob claims Gift #1 on Base Sepolia & receives 25 sgNVDA on-chain', g1ClaimSub.ok && g1DetailAfterClaim.data.gift.status === 'CLAIMED' && Number(bobBalAfter.data.balanceUnits) >= 25, `status=${g1DetailAfterClaim.data.gift.status}, bobBalance=${bobBalAfter.data.balanceUnits} sgNVDA, tx=${g1ClaimHash}`);

// 7. Gift #2: Open claim-link gift -> Fund -> Cancel -> Refund on Base Sepolia
const g2Create = await sender.req('POST', '/gifts', {
  assetId: sgAAPL.id,
  amountUnits: '10',
  message: 'Open claim-link gift for cancel/refund verification on Base Sepolia',
});
const gift2 = g2Create.data.gift;
const g2Txs = g2Create.data.txs;
if (g2Txs.approve) {
  await sendPrepared(senderWallet, senderAccount, g2Txs.approve, 'Approve 10 sgAAPL for GiftEscrow');
}
const g2FundHash = await sendPrepared(senderWallet, senderAccount, g2Txs.fund, 'GiftEscrow.createGift (10 sgAAPL open link)');
await sender.req('POST', `/gifts/${gift2.id}/fund`, { txHash: g2FundHash });
const g2Funded = (await sender.req('GET', `/gifts/${gift2.id}`)).data.gift;
check('14. Gift #2 funded on Base Sepolia (FUNDED + claim secret issued)', g2Funded.status === 'FUNDED' && !!g2Create.data.secret, `onchain_id=${g2Funded.onchain_id}, tx=${g2FundHash}`);

const g2CancelPrep = await sender.req('POST', `/gifts/${gift2.id}/cancel/prepare`);
const g2CancelHash = await sendPrepared(senderWallet, senderAccount, g2CancelPrep.data.tx, 'GiftEscrow.cancel (Gift #2)');
await sender.req('POST', `/gifts/${gift2.id}/cancel`, { txHash: g2CancelHash });
const g2Cancelled = (await sender.req('GET', `/gifts/${gift2.id}`)).data.gift;
check('15. Gift #2 cancelled on Base Sepolia (CANCELLED)', g2Cancelled.status === 'CANCELLED', `tx=${g2CancelHash}`);

const g2RefundPrep = await sender.req('POST', `/gifts/${gift2.id}/refund/prepare`);
const g2RefundHash = await sendPrepared(senderWallet, senderAccount, g2RefundPrep.data.tx, 'GiftEscrow.refund (10 sgAAPL back to Sender)');
await sender.req('POST', `/gifts/${gift2.id}/refund`, { txHash: g2RefundHash });
const g2Refunded = (await sender.req('GET', `/gifts/${gift2.id}`)).data.gift;
check('16. Gift #2 refunded on Base Sepolia (REFUNDED)', g2Refunded.status === 'REFUNDED' && g2Refunded.refund_tx_hash === g2RefundHash, `tx=${g2RefundHash}`);

// 8. Stockholder Club: Create Club -> Add Tier -> Add Benefit -> Bob checks eligibility -> Bob activates on-chain
const clubName = 'NVIDIA Testnet Stockholders Club';
const clubDesc = 'Token-gated club on Base Sepolia for holders of >= 20 sgNVDA.';
const clubPrep = await sender.req('POST', '/clubs/create/prepare', {
  name: clubName,
  assetId: sgNVDA.id,
  description: clubDesc,
});
const clubCreateHash = await sendPrepared(senderWallet, senderAccount, clubPrep.data.tx, 'ClubRegistry.createClub (NVIDIA Club)');
const clubSub = await sender.req('POST', '/clubs/create', {
  name: clubName,
  assetId: sgNVDA.id,
  description: clubDesc,
  txHash: clubCreateHash,
});
const club = clubSub.data.club;
check('17. Club created on Base Sepolia ClubRegistry', clubSub.ok && club?.status === 'ACTIVE' && club?.onchain_id !== null, `clubId=${club?.id}, onchain_id=${club?.onchain_id}, tx=${clubCreateHash}`);

const tierPrep = await sender.req('POST', `/clubs/${club.id}/tiers/prepare`, { name: 'Founder Tier (20+ sgNVDA)', minBalanceUnits: '20' });
const tierHash = await sendPrepared(senderWallet, senderAccount, tierPrep.data.tx, 'ClubRegistry.addTier (Founder Tier >= 20 sgNVDA)');
await sender.req('POST', `/clubs/${club.id}/tiers`, { txHash: tierHash });

const clubDetail1 = await sender.req('GET', `/clubs/${club.id}`);
const tier = clubDetail1.data.tiers?.[0];
check('18. Club tier indexed from Base Sepolia TierAdded event', !!tier && Number(tier.min_balance_units) === 20, `tier=${tier?.name}, min=${tier?.min_balance_units}`);

const benPrep = await sender.req('POST', `/clubs/${club.id}/benefits/prepare`, { tierOnchainId: Number(tier.onchain_id), name: 'Priority Investor Briefing & Discord Role' });
const benHash = await sendPrepared(senderWallet, senderAccount, benPrep.data.tx, 'ClubRegistry.addBenefit');
await sender.req('POST', `/clubs/${club.id}/benefits`, { txHash: benHash });

const elig = await bob.req('GET', `/clubs/${club.id}/membership/${bobAccount.address}`);
check('19. On-chain club eligibility check for Bob (holds 25 >= 20 sgNVDA)', elig.ok && elig.data.eligible === true && Number(elig.data.balanceUnits) >= 25, `eligible=${elig.data.eligible}, balance=${elig.data.balanceUnits}`);

const actPrep = await bob.req('POST', `/clubs/${club.id}/activate/prepare`);
const actHash = await sendPrepared(bobWallet, bobAccount, actPrep.data.tx, 'MembershipManager.activate (Bob joins NVIDIA Club)');
await bob.req('POST', `/clubs/${club.id}/activate`, { txHash: actHash });
const eligAfter = await bob.req('GET', `/clubs/${club.id}/membership/${bobAccount.address}`);
const clubDetailAfter = await bob.req('GET', `/clubs/${club.id}`);
const bobMem = clubDetailAfter.data.members?.find(m => m.address.toLowerCase() === bobAccount.address.toLowerCase());
check('20. Bob activates club membership on Base Sepolia (ACTIVE on-chain + DB)', eligAfter.data.active === true && bobMem?.status === 'ACTIVE', `onchainActive=${eligAfter.data.active}, dbStatus=${bobMem?.status}, tx=${actHash}`);

// 9. Corporate Campaign on Base Sepolia (Org -> Campaign -> Fund on CampaignManager -> Dispatch gift on-chain)
const orgRes = await sender.req('POST', '/organizations', { name: 'StockGifts Ventures (Base Sepolia)' });
const campDto = {
  organizationId: orgRes.data.id,
  name: 'Q4 Shareholder Rewards Campaign',
  assetId: sgAAPL.id,
  budgetUnits: '5',
  perGiftUnits: '5',
  message: 'Q4 Shareholder Reward on Base Sepolia',
  expiresAt: new Date(Date.now() + 72 * 3600_000).toISOString(),
};
const campPrep = await sender.req('POST', '/campaigns/create/prepare', campDto);
await sendPrepared(senderWallet, senderAccount, campPrep.data.txs.approve, 'Approve 5 sgAAPL for CampaignManager');
const campCreateHash = await sendPrepared(senderWallet, senderAccount, campPrep.data.txs.create, 'CampaignManager.createCampaign (5 sgAAPL budget)');
const campSub = await sender.req('POST', '/campaigns/create', { ...campDto, txHash: campCreateHash });
const camp = campSub.data.campaign;
check('21. Campaign funded & created on Base Sepolia CampaignManager (READY)', campSub.ok && camp?.status === 'READY' && camp?.onchain_id !== null, `onchain_id=${camp?.onchain_id}, tx=${campCreateHash}`);

await sender.req('POST', `/campaigns/${camp.id}/recipients`, {
  recipients: [{ address: bobAccount.address, email: 'bob@example.com' }],
});
const campDetail1 = await sender.req('GET', `/campaigns/${camp.id}`);
const recipRow = campDetail1.data.recipients?.[0];
const dispPrep = await sender.req('POST', `/campaigns/${camp.id}/dispatch/prepare`, { recipientId: recipRow.id });
const dispHash = await sendPrepared(senderWallet, senderAccount, dispPrep.data.tx, 'CampaignManager.dispatch (5 sgAAPL -> Bob)');
await sender.req('POST', `/campaigns/${camp.id}/dispatch`, { recipientId: recipRow.id, txHash: dispHash });
const campDetail2 = await sender.req('GET', `/campaigns/${camp.id}`);
const recipAfter = campDetail2.data.recipients?.[0];
check('22. Campaign gift dispatched on Base Sepolia & escrow gift indexed', recipAfter?.status === 'GIFT_CREATED' && !!recipAfter?.gift_id, `giftId=${recipAfter?.gift_id}, tx=${dispHash}`);

// 10. Audit chain + Indexer + Final balances
const auditVerify = await sender.req('GET', '/audit/verify');
check('23. Tamper-evident SHA-256 audit log chain verified', auditVerify.ok && auditVerify.data.ok === true && auditVerify.data.entries >= 15, `ok=${auditVerify.data.ok}, entries=${auditVerify.data.entries}`);

const statsRes = await sender.req('GET', '/admin/stats');
check('24. Admin stats reflect real Base Sepolia activity', statsRes.ok && Number(statsRes.data.gifts) >= 3 && Number(statsRes.data.blockchain_events) >= 10, `gifts=${statsRes.data.gifts}, events=${statsRes.data.blockchain_events}, clubs=${statsRes.data.clubs}, campaigns=${statsRes.data.campaigns}`);

const finalEth = await pub.getBalance({ address: senderAccount.address });
const report = {
  verifiedAt: new Date().toISOString(),
  chainId: 84532,
  network: 'Base Sepolia',
  explorer: EXPLORER,
  sender: senderAccount.address,
  recipientBob: bobAccount.address,
  remainingDeployerEth: formatEther(finalEth),
  checksPassed: results.filter(r => r.pass).length,
  checksTotal: results.length,
  checks: results,
  transactions: txs,
};
fs.writeFileSync(path.join(ROOT, 'contracts', 'e2e-proof.base-sepolia.json'), JSON.stringify(report, null, 2));
console.log(`\nALL ${results.length}/${results.length} BASE SEPOLIA E2E CHECKS PASSED!`);
console.log('Remaining deployer ETH:', formatEther(finalEth));
console.log('Saved proof to contracts/e2e-proof.base-sepolia.json');
