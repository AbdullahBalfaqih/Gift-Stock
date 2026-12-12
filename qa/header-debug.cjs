const { chromium } = require('playwright-core');
const ADDR = '0x1234567890abcdef1234567890abcdef12345678';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + '\\ms-playwright\\chromium-1181\\chrome-win\\chrome.exe' });
  const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
  page.on('console', m => { const t = m.text(); if (/AppKit|SIWE|sign|error|Failed|reject/i.test(t)) console.log('CONSOLE:', t.slice(0,220)); });
  page.on('request', r => { if (/\/api\/auth\//.test(r.url())) console.log('REQ:', r.method(), r.url().replace('https://gift-stock-kappa.vercel.app','')); });
  page.on('response', r => { if (/\/api\/auth\//.test(r.url())) console.log('RES:', r.status(), r.url().replace('https://gift-stock-kappa.vercel.app','')); });
  await page.route('**/api/auth/nonce', r => r.fulfill({ json: { nonce: 'abc123' } }));
  await page.route('**/api/auth/verify', r => r.fulfill({ json: { user: { id: 'u1', address: ADDR } } }));
  await page.route('**/api/auth/me', r => r.fulfill({ json: { user: null } }));
  await page.addInitScript((addr) => {
    const provider = { isMetaMask: true, request: async ({ method }) => {
      console.log('PROVIDER:', method);
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [addr];
      if (method === 'eth_chainId') return '0x14a34';
      if (method === 'personal_sign') return '0x' + '11'.repeat(65);
      return null;
    } };
    const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { uuid: 'test-uuid', name: 'MetaMask', icon: 'data:image/svg+xml,<svg/>', rdns: 'io.metamask' }, provider } }));
    window.ethereum = provider;
    window.addEventListener('eip6963:requestProvider', announce);
    announce();
  }, ADDR);
  await page.goto('https://gift-stock-kappa.vercel.app/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.dispatchEvent(new Event('eip6963:requestProvider')));
  await page.waitForTimeout(500);
  console.log('BEFORE:', (await page.locator('.nav-actions').innerText()).replace(/\s+/g,' '));
  await page.evaluate(() => document.querySelector('.nav-actions button')?.click());
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(750);
    const nav = (await page.locator('.nav-actions').innerText()).replace(/\s+/g,' ');
    const dash = await page.locator('a:has-text("Dashboard")').count();
    const ls = await page.evaluate(() => localStorage.getItem('sg_address'));
    console.log(`T${i}: nav=[${nav}] menu=${dash} ls=${ls}`);
  }
  await browser.close();
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
