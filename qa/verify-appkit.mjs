import { chromium } from 'playwright-core';

const BASE = 'http://127.0.0.1:3000';
const browser = await chromium.launch({ executablePath: '/tmp/chromium' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const reqs = [];
page.on('response', (r) => {
  const u = r.url();
  if (u.includes('appkit') || u.includes('jsdelivr') || u.includes('esm.sh')) reqs.push(r.status() + ' ' + u);
});

await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(2000);

// Click Connect
const btn = page.locator('button.wbtn', { hasText: 'Connect' }).first();
await btn.click();
console.log('CLICKED Connect');

// Wait for AppKit modal web component to be injected
let found = false;
try {
  await page.waitForSelector('w3m-modal', { state: 'attached', timeout: 20000 });
  found = true;
  console.log('w3m-modal ATTACKED (attached)');
} catch (e) {
  console.log('w3m-modal NOT attached within timeout');
}

// Also check shadow DOM / body children
const bodyInfo = await page.evaluate(() => {
  const m = document.querySelector('w3m-modal');
  const all = Array.from(document.body.children).map((c) => c.tagName).filter((t) => t.includes('-') || t === 'DIV');
  return {
    hasModal: !!m,
    modalChildren: m ? m.childElementCount : -1,
    modalShadow: m && m.shadowRoot ? 'yes' : 'no',
    bodyTagCount: all.length,
    sample: all.slice(0, 12),
    failed: !!(window).__sgAppkitFailed,
  };
});
console.log('MODAL_INFO:', JSON.stringify(bodyInfo, null, 2));

await page.waitForTimeout(1500);
await page.screenshot({ path: 'qa/shots/v4-connect-modal.png' });
console.log('CDN_REQS:', JSON.stringify(reqs, null, 2));
console.log('CONSOLE_ERRORS:', JSON.stringify(errors));
await browser.close();
console.log('APPKIT_TEST_DONE found=' + found);
