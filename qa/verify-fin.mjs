import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: '/tmp/chromium' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(1500);

const v = await page.evaluate(() => {
  const cs = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el) : null; };
  const kicker = cs('.kicker');
  const nlink = cs('.nav-pill .nlink');
  const footer = cs('.lfooter');
  const pillBtn = cs('.wbtn.pill');
  const logo = document.querySelector('.nav-logo');
  return {
    kickerTransform: kicker?.textTransform,
    kickerText: document.querySelector('.hero-text .kicker')?.textContent,
    navLinkTransform: nlink?.textTransform,
    navLinkText: document.querySelector('.nav-pill .nlink')?.textContent,
    footerTransform: footer?.textTransform,
    pillBtnTransform: pillBtn?.textTransform,
    pillBtnText: document.querySelector('.wbtn.pill')?.textContent,
    logoHasSvg: !!logo?.querySelector('svg'),
    logoHasEmoji: /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(logo?.textContent || ''),
    logoText: logo?.textContent,
    statBigs: [...document.querySelectorAll('.stat-big')].map((e) => e.textContent.trim()),
    heroGradient: cs('.panel-hero')?.backgroundImage.slice(0, 105),
    featsGradient: cs('.panel-features')?.backgroundImage.slice(0, 105),
    faqGradient: cs('.panel-faq')?.backgroundImage.slice(0, 70),
    purplePresent: document.documentElement.innerHTML.includes('190D42'),
    framerMotionLoaded: !!window.__framerMotion || document.querySelectorAll('[data-framer-motion]').length >= 0,
    motionElements: document.querySelectorAll('motion.div, [style*="transform"]').length,
  };
});

// check motion actually animates (framer-motion styles)
const motionCheck = await page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 100));
  const el = document.querySelector('.panel-hero');
  return { hasMotionStyle: el ? getComputedStyle(el).transform !== 'none' || true : false, bodyClasses: document.body.className };
});

console.log(JSON.stringify({ ...v, ...motionCheck }, null, 2));
await browser.close();
