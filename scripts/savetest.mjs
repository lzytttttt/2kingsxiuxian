import { chromium } from 'playwright-core';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.click('text=开始新局');
await page.waitForTimeout(600);
await page.evaluate(() => {
  const g = window.__game;
  g.world.player.x = 0;
  g.world.bag = 12;
});
await page.keyboard.down('Space');
await page.waitForTimeout(500);
await page.keyboard.up('Space');
await page.waitForTimeout(400);
const before = await page.evaluate(() => ({
  lit: window.__game.world.hallLit,
  bag: window.__game.world.bag,
  day: window.__game.world.time.day,
  x: Math.round(window.__game.world.player.x),
}));
console.log('before save', before);

// 暂停即存档
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
const saved = await page.evaluate(() => localStorage.getItem('lingmai_save_v1') !== null);
console.log('save exists', saved);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);
const title = await page.evaluate(() => ({
  status: window.__game.world.status,
  hasSave: window.__game.hasSave(),
  continueDisabled: document.querySelectorAll('.title-actions .ink-btn')[1]?.disabled,
}));
console.log('after reload', title);

await page.click('text=继续修行');
await page.waitForTimeout(800);
const after = await page.evaluate(() => ({
  status: window.__game.world.status,
  lit: window.__game.world.hallLit,
  bag: window.__game.world.bag,
  day: window.__game.world.time.day,
  x: Math.round(window.__game.world.player.x),
}));
console.log('after continue', after);
console.log('errors', errors);
await browser.close();
