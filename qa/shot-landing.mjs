import { chromium } from 'playwright-core';

const BASE = 'http://127.0.0.1:3000';
const browser = await chromium.launch({ executablePath: '/tmp/chromium' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: 'qa/shots/fin2-01-hero.png' });

await page.evaluate(() => window.scrollTo(0, 800));
await page.waitForTimeout(900);
await page.screenshot({ path: 'qa/shots/fin2-02-stats.png' });

await page.evaluate(() => window.scrollTo(0, 1900));
await page.waitForTimeout(900);
await page.screenshot({ path: 'qa/shots/fin2-03-features.png' });

await page.evaluate(() => window.scrollTo(0, 3400));
await page.waitForTimeout(900);
await page.screenshot({ path: 'qa/shots/fin2-04-intro.png' });

await page.evaluate(() => window.scrollTo(0, 5000));
await page.waitForTimeout(900);
await page.screenshot({ path: 'qa/shots/fin2-05-faq.png' });

await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(800);
await page.screenshot({ path: 'qa/shots/fin2-06-footer.png' });

console.log('CONSOLE_ERRORS:', JSON.stringify(errors));
await browser.close();
console.log('SHOTS_OK');
