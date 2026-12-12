import { chromium } from 'playwright-core';

const BASE = 'http://127.0.0.1:3000';
const browser = await chromium.launch({ executablePath: '/tmp/chromium' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(2000);
await page.locator('button.wbtn', { hasText: 'Connect' }).first().click();

// Let the modal fully render
await page.waitForTimeout(6000);

const info = await page.evaluate(() => {
  function deepText(el, depth) {
    if (!el || depth > 6) return '';
    let s = '';
    if (el.shadowRoot) {
      for (const c of el.shadowRoot.querySelectorAll('*')) {
        if (c.children.length === 0 && c.textContent && c.textContent.trim()) s += c.textContent.trim() + ' | ';
      }
      s += deepText([...el.shadowRoot.querySelectorAll('*')].find((x) => x.shadowRoot), depth + 1);
    }
    return s;
  }
  const m = document.querySelector('w3m-modal');
  const r = m && m.shadowRoot;
  let text = '';
  if (r) {
    const walker = r.querySelectorAll('*');
    const leafTexts = [];
    for (const el of walker) {
      if (el.children.length === 0 && el.textContent && el.textContent.trim()) {
        leafTexts.push(el.textContent.trim());
      }
      if (el.shadowRoot) {
        for (const sl of el.shadowRoot.querySelectorAll('*')) {
          if (sl.children.length === 0 && sl.textContent && sl.textContent.trim()) leafTexts.push(sl.textContent.trim());
        }
      }
    }
    text = leafTexts.join(' | ');
  }
  return { hasShadow: !!r, text: text.slice(0, 400) };
});
console.log('MODAL_CONTENT:', JSON.stringify(info, null, 2));
await browser.close();
