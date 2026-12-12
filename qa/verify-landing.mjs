import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: '/tmp/chromium' });
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(1500);

const v = await page.evaluate(() => {
  const cs = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el) : null; };
  const orb = cs('.orb');
  const grad = cs('.hero h1 .grad');
  const glass = cs('.glass');
  const pill = cs('.pill');
  return {
    bodyBg: getComputedStyle(document.body).backgroundColor,
    landingPresent: !!document.querySelector('.landing'),
    navPresent: !!document.querySelector('.lnav'),
    orbCount: document.querySelectorAll('.orb').length,
    orbAnimation: orb ? orb.animationName : null,
    orbFilter: orb ? orb.filter : null,
    gradBackground: grad ? grad.backgroundImage.slice(0, 60) : null,
    gradColor: grad ? grad.color : null,
    glassBlur: glass ? glass.backdropFilter : null,
    glassBorder: glass ? glass.borderTopWidth + ' ' + glass.borderTopColor : null,
    pillBorder: pill ? pill.borderTopColor : null,
    reasons: document.querySelectorAll('.reason').length,
    steps: document.querySelectorAll('.step').length,
    marqueeItems: document.querySelectorAll('.mq-item').length,
    h1Text: document.querySelector('.hero h1')?.textContent.trim().slice(0, 60),
    primaryCta: document.querySelector('.cta-primary')?.textContent.trim(),
    footerText: document.querySelector('.lfooter')?.textContent.trim().slice(0, 80),
  };
});

// scroll to trigger reveals, then confirm they activate
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(1200);
const revealed = await page.evaluate(() => {
  const all = document.querySelectorAll('.reveal');
  const inCount = document.querySelectorAll('.reveal.in').length;
  return { total: all.length, revealed: inCount };
});

console.log(JSON.stringify({ ...v, reveal: revealed }, null, 2));
await browser.close();
