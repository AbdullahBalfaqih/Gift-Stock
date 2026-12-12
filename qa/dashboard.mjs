/**
 * End-to-end smoke test against a deployed URL: link a mocked wallet, open the
 * header menu, go to the dashboard, and confirm the dashboard actually renders
 * (not bounced back to the landing page).
 *
 *   node qa/dashboard.mjs
 *   BASE_URL=http://localhost:3000 node qa/dashboard.mjs
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.BASE_URL || 'https://gift-stock-kappa.vercel.app';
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
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

const failures = [];
const check = (ok, label) => { console.log(`${ok ? 'ok' : 'FAIL'} - ${label}`); if (!ok) failures.push(label); };

const calls = [];
page.on('response', (r) => {
  const u = r.url().replace(BASE_URL, '');
  if (/\/api\/(auth|assets|gifts)/.test(u)) calls.push(`${r.status()} ${u.split('?')[0]}`);
});
page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)));

await page.route('**/api/auth/nonce', (r) => r.fulfill({ json: { nonce: 'qaNonce1234567890' } }));
await page.route('**/api/auth/verify', (r) =>
  r.fulfill({
    json: { user: { id: 'qa', address: ADDRESS }, token: 'qa-token' },
    headers: {
      'set-cookie': 'sg_session=qa-token; Path=/; HttpOnly; SameSite=Lax',
    },
  })
);
await page.route('**/api/auth/me', (r) => r.fulfill({ json: { user: null } }));

await page.addInitScript((addr) => {
  const provider = {
    isMetaMask: true,
    request: async ({ method }) => {
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [addr];
      if (method === 'eth_chainId') return '0x14a34';
      if (method === 'personal_sign') return '0x' + '11'.repeat(65);
      if (method === 'wallet_switchEthereumChain') return null;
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
await page.waitForFunction((s) => document.querySelector('.nav-actions')?.textContent?.includes(s), SHORT, { timeout: 20_000 });

await page.locator('.nav-actions button').first().click();
await page.locator('a:has-text("Dashboard")').click();
await page.waitForURL('**/gifts', { timeout: 30_000 }).catch(() => {});
await page.waitForTimeout(1_000);

check(page.url().endsWith('/gifts'), 'dashboard URL stays on /gifts');
check((await page.getByText('Sign in to continue').count()) > 0, 'dashboard gate asks for a signature');

await page.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.getByText('Gifting Dashboard').waitFor({ timeout: 30_000 }).catch(() => {});
await page.waitForTimeout(1_500);

const text = await page.locator('body').innerText();
check((await page.getByText('Gifting Dashboard').count()) > 0, 'dashboard content renders after sign-in');
check(!/Gifting\s+Gift tokenized stocks/.test(text), 'landing hero is gone');

await page.screenshot({ path: 'qa/dashboard-smoke.png', fullPage: true });
console.log('\nAPI calls:\n' + calls.join('\n'));

await browser.close();
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log('\nDashboard smoke test passed');
