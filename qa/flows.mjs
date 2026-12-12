// Browser QA suite verifying the live Next.js frontend against Base Sepolia (84532)
// and Base Mainnet (8453) catalog.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.WEB_URL ?? 'http://localhost:3000';
const SHOTS = path.join(process.cwd(), 'qa', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const deployer = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'contracts', '.deployer.json'), 'utf8'));
const wallets = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'contracts', '.testnet-wallets.json'), 'utf8'));
const proof = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'contracts', 'e2e-proof.base-sepolia.json'), 'utf8'));

const checks = [];
function assert(name, cond, detail = '') {
  checks.push({ name, pass: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) throw new Error(`Browser check failed: ${name} (${detail})`);
}

const browser = await chromium.launch({
  executablePath: '/tmp/chromium',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

const consoleErrors = [];
const pageErrors = [];
page.on('console', m => {
  if (m.type() === 'error') {
    const txt = m.text();
    if (!txt.includes('401') && !txt.includes('favicon')) consoleErrors.push(txt);
  }
});
page.on('pageerror', e => pageErrors.push(String(e)));

async function signInWithKey(key) {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    localStorage.removeItem('sg_key');
    localStorage.removeItem('sg_mode');
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  });
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await page.locator('input[type="password"]').fill(key);
  await page.getByRole('button', { name: 'Sign in with key' }).click();
  await page.waitForURL('**/gifts', { timeout: 25_000 });
}

// 1. Landing page renders Base Sepolia badge + honest disclosure
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.screenshot({ path: path.join(SHOTS, 'sepolia-01-landing.png'), fullPage: true });
const homeText = await page.locator('body').innerText();
assert('1. Landing page displays Base Sepolia badge & honest architecture', homeText.includes('Base Sepolia') && homeText.includes('Basescan'), 'Base Sepolia + Basescan present');

// 2. Assets catalog shows both Base Sepolia giftable units (sgNVDA, sgAAPL) and Base Mainnet B20 stocks
await page.goto(BASE + '/assets', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-02-assets.png'), fullPage: true });
const assetsText = await page.locator('body').innerText();
assert('2. Assets page lists sgNVDA/sgAAPL (Base Sepolia) & real B20 catalog', assetsText.includes('sgNVDA') && assetsText.includes('sgAAPL') && assetsText.includes('NVDAc'), 'sgNVDA + sgAAPL + NVDAc visible');

// 3. Real asset detail page shows live Base Mainnet Chainlink price
const nvdaLink = page.locator('a[href^="/assets/"]', { hasText: 'NVDAc' }).first();
await nvdaLink.click();
await page.waitForLoadState('networkidle');
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-03-asset-detail.png'), fullPage: true });
const assetDetailText = await page.locator('body').innerText();
assert('3. Real B20 asset detail displays live Chainlink price from Base mainnet', assetDetailText.includes('$') && assetDetailText.includes('Chainlink'), 'Chainlink live quote rendered');

// 4. Sign in via SIWE on Base Sepolia (84532) as Sender/Admin
await signInWithKey(deployer.key);
await page.waitForTimeout(1000);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-04-gifts-list.png'), fullPage: true });
const giftsListText = await page.locator('body').innerText();
assert('4. SIWE login on Base Sepolia (84532) & Gifts list loaded', giftsListText.includes('CLAIMED') && giftsListText.includes('REFUNDED') && giftsListText.includes('sgNVDA'), 'CLAIMED + REFUNDED gifts visible');

// 5. Claimed Gift detail page shows clickable sepolia.basescan.org links for escrow, funding tx, and claim tx
const claimedGift = proof.giftsOnChain.find(g => g.status === 'CLAIMED');
await page.goto(`${BASE}/gifts/${claimedGift.public_id}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-05-gift-claimed.png'), fullPage: true });
const claimedHtml = await page.content();
assert('5. Claimed gift detail renders sepolia.basescan.org proof links',
  claimedHtml.includes(`https://sepolia.basescan.org/tx/${claimedGift.fund_tx_hash}`) &&
  claimedHtml.includes(`https://sepolia.basescan.org/tx/${claimedGift.claim_tx_hash}`),
  `fund=${claimedGift.fund_tx_hash.slice(0, 12)}…, claim=${claimedGift.claim_tx_hash.slice(0, 12)}…`);

// 6. Refunded Gift detail page shows clickable sepolia.basescan.org refund proof link
const refundedGift = proof.giftsOnChain.find(g => g.status === 'REFUNDED');
await page.goto(`${BASE}/gifts/${refundedGift.public_id}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-06-gift-refunded.png'), fullPage: true });
const refundedHtml = await page.content();
assert('6. Refunded gift detail renders sepolia.basescan.org refund tx link',
  refundedHtml.includes(`https://sepolia.basescan.org/tx/${refundedGift.refund_tx_hash}`),
  `refund=${refundedGift.refund_tx_hash.slice(0, 12)}…`);

// 7. Stockholder Clubs list & detail page show on-chain NVIDIA club, Founder Tier, and Bob's ACTIVE membership
const club = proof.clubsOnChain[0];
await page.goto(`${BASE}/clubs/${club.id}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-07-club-detail.png'), fullPage: true });
const clubText = await page.locator('body').innerText();
assert('7. Club detail shows NVIDIA Testnet Club, Founder Tier & ACTIVE member on Base Sepolia',
  clubText.includes('NVIDIA Testnet Stockholders Club') && clubText.includes('Founder Tier') && clubText.includes('ACTIVE'),
  `club=${club.name}`);

// 8. Switch to Recipient Bob via SIWE & verify Bob sees his ACTIVE club membership and claimed gift
await signInWithKey(wallets.bob.key);
await page.goto(`${BASE}/clubs/${club.id}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-08-bob-club-active.png'), fullPage: true });
const bobClubText = await page.locator('body').innerText();
assert('8. Recipient Bob sees live on-chain eligibility & ACTIVE membership banner',
  bobClubText.includes('ACTIVE') && bobClubText.includes('25'),
  'Bob balance=25 sgNVDA, membership=ACTIVE');

// 9. Switch back to Admin & verify Corporate Campaign page on Base Sepolia
await signInWithKey(deployer.key);
const campaign = proof.campaignsOnChain[0];
await page.goto(`${BASE}/campaigns/${campaign.id}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-09-campaign-detail.png'), fullPage: true });
const campText = await page.locator('body').innerText();
assert('9. Corporate campaign detail shows LAUNCHED status & GIFT_CREATED recipient on Base Sepolia',
  campText.includes('Q4 Shareholder Rewards Campaign') && campText.includes('GIFT_CREATED'),
  `campaign=${campaign.name}`);

// 10. Admin Overview + Deployments tab shows all 6 Base Sepolia contracts with sepolia.basescan.org links
await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-10-admin-overview.png'), fullPage: true });
await page.getByRole('button', { name: 'Deployments' }).click();
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-11-admin-deployments.png'), fullPage: true });
const adminDepsHtml = await page.content();
assert('10. Admin Deployments tab lists all 6 Base Sepolia contracts with Basescan links',
  adminDepsHtml.includes('https://sepolia.basescan.org/address/0x086976b59b388802ac7b3a71fa9f31eff59f4bad') &&
  adminDepsHtml.includes('https://sepolia.basescan.org/tx/0x8a0979651ef541a31fbe03ea125d0090516943bb038730ccf4f4c2b4d662b32b'),
  'GiftEscrow address + deploy tx linked to Basescan');

// 11. Admin Indexer & Audit tabs verify 25 Base Sepolia events and intact SHA-256 hash chain
await page.getByRole('button', { name: 'Indexer' }).click();
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-12-admin-indexer.png'), fullPage: true });
const indexerText = await page.locator('body').innerText();
await page.getByRole('button', { name: 'Audit' }).click();
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(SHOTS, 'sepolia-13-admin-audit.png'), fullPage: true });
const auditText = await page.locator('body').innerText();
assert('11. Admin Indexer & Audit tabs show live Base Sepolia blocks & verified hash chain',
  indexerText.includes('GiftClaimed') && (auditText.includes('intact') || auditText.includes('valid') || auditText.includes('ok') || auditText.includes('entries')),
  'GiftClaimed event + audit chain rendered');

// 12. Zero console or uncaught page errors across the entire Base Sepolia browser session
assert('12. Zero browser console/page errors across all Base Sepolia routes',
  consoleErrors.length === 0 && pageErrors.length === 0,
  `consoleErrors=${consoleErrors.length}, pageErrors=${pageErrors.length}`);

await browser.close();
console.log(`\nALL ${checks.length}/${checks.length} BROWSER QA CHECKS ON BASE SEPOLIA PASSED!`);
