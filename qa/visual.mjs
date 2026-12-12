import { chromium } from 'playwright-core';
import fs from 'node:fs';

fs.mkdirSync('qa/shots', { recursive: true });
const browser = await chromium.launch({
  executablePath: '/tmp/chromium',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/lib', FONTCONFIG_PATH: '/tmp/fonts' },
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', e => errors.push('PAGEERROR: ' + String(e).slice(0, 200)));

async function shot(name, full = false) { await page.screenshot({ path: `qa/shots/${name}.png`, fullPage: full }); console.log('shot', name); }

await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' }); await page.waitForTimeout(700); await shot('home');

// Login as Alice
await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Alice/ }).click();
await page.waitForURL('**/gifts', { timeout: 20000 });
await page.waitForTimeout(1000); await shot('gifts-authed');
console.log('login url=', page.url());

// Create a gift to Bob via the UI (signs approve + fund through /rpc proxy)
await page.goto('http://localhost:3000/gifts/new', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.getByPlaceholder('0x recipient address').fill('0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc');
await shot('new-gift-form');
await page.getByRole('button', { name: /Create & fund gift/ }).click();
await page.waitForSelector('text=Gift funded!', { timeout: 40000 });
await page.waitForTimeout(800); await shot('gift-funded');
console.log('gift created via UI');

// Assets catalog (authed)
await page.goto('http://localhost:3000/assets', { waitUntil: 'networkidle' }); await page.waitForTimeout(800); await shot('assets', true);

// Clubs
await page.goto('http://localhost:3000/clubs', { waitUntil: 'networkidle' }); await page.waitForTimeout(800); await shot('clubs');

// Login as Admin to capture the admin console
await page.evaluate(async () => { localStorage.removeItem('sg_key'); await fetch('/api/auth/logout', { method: 'POST' }); });
await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.getByRole('button', { name: /Admin/ }).click();
await page.waitForURL('**/gifts', { timeout: 20000 });
await page.goto('http://localhost:3000/admin', { waitUntil: 'networkidle' }); await page.waitForTimeout(1200); await shot('admin');

console.log('CONSOLE ERRORS:', errors.length);
for (const e of errors.slice(0, 15)) console.log('  -', e);
await browser.close();
