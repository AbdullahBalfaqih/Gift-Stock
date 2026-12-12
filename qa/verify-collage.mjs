import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/tmp/chromium' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(1500);
const info = await page.evaluate(() => {
  const cards = Array.from(document.querySelectorAll('.ccard'));
  return cards.slice(0, 4).map((c) => {
    const cs = getComputedStyle(c);
    const r = c.getBoundingClientRect();
    return {
      bg: cs.backgroundImage.slice(0, 70),
      size: Math.round(r.width) + 'x' + Math.round(r.height),
      radius: cs.borderRadius,
    };
  });
});
console.log('CARDS:', JSON.stringify(info, null, 2));
await browser.close();
