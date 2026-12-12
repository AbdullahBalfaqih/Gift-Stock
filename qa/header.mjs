/**
 * Header + sign-in regression check.
 *
 * Once a wallet is linked, the landing nav must show the account chip (not
 * "Connect"), the dropdown must offer Dashboard, clicking it must land on the
 * dashboard gate WITHOUT auto-prompting a signature, and the explicit "Sign in"
 * button must complete SIWE and reveal the dashboard.
 *
 * Runs against a deployed URL with a mocked injected wallet + mocked SIWE
 * endpoints, so no real keys or database are needed.
 *
 *   node qa/header.mjs
 *   BASE_URL=http://localhost:3000 node qa/header.mjs
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.BASE_URL || 'https://gift-stock-kappa.vercel.app';
// EIP-55 checksummed — SIWE rejects addresses with a bad checksum.
const ADDRESS = '0x1234567890AbcdEF1234567890aBcdef12345678';
const SHORT = ADDRESS.slice(0, 6) + '\u2026' + ADDRESS.slice(-4);

function executablePath() {
  if (process.env.PLAYWRIGHT_CHROMIUM) return process.env.PLAYWRIGHT_CHROMIUM;
  const base = process.env.LOCALAPPDATA;
  if (!base) return undefined;
  const root = path.join(base, 'ms-playwright');
  if (!fs.existsSync(root)) return undefined;
  const rev = fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().pop();
  return rev ? path.join(root, rev, 'chrome-win', 'chrome.exe') : undefined;
}

const browser = await chromium.launch({ executablePath: executablePath() });
const page = await browser.newPage({ viewport: { width: 1200, height: 720 } });

const failures = [];
const check = (ok, label) => { const line = `${ok ? 'ok' : 'FAIL'} - ${label}`; console.log(line); if (!ok) failures.push(label); };

await page.route('**/api/auth/nonce', (r) => r.fulfill({ json: { nonce: 'qaNonce1234567890' } }));
await page.route('**/api/auth/verify', (r) => r.fulfill({
  json: { user: { id: 'qa', address: ADDRESS }, token: 'qa-token' },
  headers: { 'set-cookie': 'sg_session=qa-token; Path=/; HttpOnly; SameSite=Lax' },
}));
await page.route('**/api/auth/me', (r) => r.fulfill({ json: { user: null } }));

await page.addInitScript((addr) => {
  window.__sgSignCount = 0;
  const provider = {
    isMetaMask: true,
    request: async ({ method }) => {
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [addr];
      if (method === 'eth_chainId') return '0x14a34';
      if (method === 'wallet_switchEthereumChain') return null;
      if (method === 'personal_sign') {
        window.__sgSignCount += 1;
        return '0x' + '11'.repeat(65);
      }
      return null;
    },
  };
  const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
    detail: { info: { uuid: 'qa-uuid', name: 'MetaMask', icon: 'data:image/svg+xml,<svg/>', rdns: 'io.metamask' }, provider },
  }));
  window.ethereum = provider;
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
}, ADDRESS);

await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded', timeout: 90_000 });
await page.evaluate(() => window.dispatchEvent(new Event('eip6963:requestProvider')));

const nav = page.locator('.nav-actions');
await page.waitForFunction((s) => document.querySelector('.nav-actions')?.textContent?.includes(s), SHORT, { timeout: 20_000 });
check((await nav.innerText()).includes(SHORT), 'header shows the linked address');
check(!(await nav.innerText()).includes('Connect'), 'header no longer shows Connect');

await page.locator('.nav-actions button').first().click();
await page.waitForTimeout(300);
check((await page.locator('a:has-text("Dashboard")').count()) > 0, 'dropdown exposes Dashboard');
check((await page.locator('a:has-text("Dashboard")').getAttribute('href')) === '/gifts', 'Dashboard links to /gifts');

await page.locator('a:has-text("Dashboard")').click();
await page.waitForURL('**/gifts', { timeout: 30_000 }).catch(() => {});
await page.waitForTimeout(1_500);
check(page.url().endsWith('/gifts'), 'Dashboard click lands on /gifts');
check((await page.getByText('Sign in to continue').count()) > 0, 'dashboard gate asks for a signature');

const signsBeforeClick = await page.evaluate(() => window.__sgSignCount || 0);
check(signsBeforeClick === 0, 'no background signature prompt before clicking Sign in');

await page.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.getByText('Gifting Dashboard').waitFor({ timeout: 30_000 }).catch(() => {});
check((await page.getByText('Gifting Dashboard').count()) > 0, 'Sign in opens the dashboard');
const signsAfterClick = await page.evaluate(() => window.__sgSignCount || 0);
check(signsAfterClick === 1, 'exactly one signature request was made');

await browser.close();
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log('\nAll header checks passed');
