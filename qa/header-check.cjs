const { chromium } = require('playwright-core');
const ADDR = '0x1234567890abcdef1234567890abcdef12345678';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + '\\ms-playwright\\chromium-1181\\chrome-win\\chrome.exe' });
  const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
  const authCalls = [];
  page.on('request', r => { const u = r.url(); if (/\/api\/auth\//.test(u) || /jsdelivr/.test(u)) authCalls.push(r.method() + ' ' + u.replace('https://gift-stock-kappa.vercel.app','')); });
  page.on('requestfailed', r => { if (/jsdelivr|api\/auth/.test(r.url())) console.log('REQFAIL', r.url().slice(0,90), r.failure()?.errorText); });
  await page.route('**/api/auth/nonce', r => r.fulfill({ json: { nonce: 'abc123' } }));
  await page.route('**/api/auth/verify', r => r.fulfill({ json: { user: { id: 'u1', address: ADDR } } }));
  await page.route('**/api/auth/me', r => r.fulfill({ json: { user: null } }));
  await page.addInitScript((addr) => {
    const provider = { isMetaMask: true, request: async ({ method }) => {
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
  await page.goto('https://gift-stock-kappa.vercel.app/', { waitUntil: 'networkidle', timeout: 90000 });
  await page.evaluate(() => window.dispatchEvent(new Event('eip6963:requestProvider')));
  await page.locator('button.wbtn').first().click();
  await page.waitForTimeout(2500);
  console.log('auth calls after connect:', authCalls.join(' | '));
  console.log('menu open count:', await page.locator('a:has-text("Dashboard")').count());
  await page.locator('a:has-text("Dashboard")').click();
  for (let i = 0; i < 6; i++) { await page.waitForTimeout(1000); console.log(i+1+'s url:', page.url()); }
  console.log('all calls:', authCalls.join(' | '));
  await page.screenshot({ path: 'qa/dashboard-after-click.png' });
  await browser.close();
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
