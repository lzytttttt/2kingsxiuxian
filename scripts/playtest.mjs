import { chromium } from 'playwright-core';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.click('text=开始新局');
await page.waitForTimeout(500);

const snap = () => page.evaluate(() => {
  const w = window.__game.world;
  return {
    x: Math.round(w.player.x),
    bag: w.bag,
    lit: w.hallLit,
    hall: w.hallLevel,
    focus: w.player.focusId,
    hint: window.__game.getSnapshot().hint,
    roles: w.disciples.filter((d) => !d.gone).map((d) => d.role),
    wall: (() => { const s = w.structures.find((v) => v.id === 'wall_west_1'); return { lv: s.level, bt: +s.buildTime.toFixed(1) }; })(),
    toasts: w.toasts.map((t) => t.text),
  };
});

console.log('1 start', await snap());

// 走向火坛
await page.keyboard.down('KeyD');
await page.waitForTimeout(1900);
await page.keyboard.up('KeyD');
console.log('2 near hall', await snap());
await page.screenshot({ path: 'shots/p1-hall.png' });

// 投石点亮
await page.keyboard.down('Space');
await page.waitForTimeout(600);
await page.keyboard.up('Space');
await page.waitForTimeout(300);
console.log('3 lit', await snap());
await page.screenshot({ path: 'shots/p2-lit.png' });

// 走向散修（西侧）
await page.keyboard.down('KeyA');
await page.waitForTimeout(1500);
await page.keyboard.up('KeyA');
console.log('4 near vagrant', await snap());
await page.keyboard.press('Space');
await page.waitForTimeout(2600);
console.log('5 recruit', await snap());
await page.screenshot({ path: 'shots/p3-recruit.png' });

// 等待转职
await page.waitForTimeout(2600);
console.log('6 equip', await snap());

// 去西侧土堆建墙
await page.keyboard.down('KeyA');
await page.waitForTimeout(2200);
await page.keyboard.up('KeyA');
console.log('7 near wall', await snap());
await page.keyboard.down('Space');
await page.waitForTimeout(500);
await page.keyboard.up('Space');
await page.waitForTimeout(400);
console.log('8 wall paid', await snap());
await page.screenshot({ path: 'shots/p4-wall.png' });

// 等待阵修建造
await page.waitForTimeout(6000);
console.log('9 wall built', await snap());

// 天色转入黄昏，观察回撤
await page.evaluate(() => { window.__game.world.time.phaseTime = 143; });
await page.waitForTimeout(1500);
console.log('10 dusk', await snap());
await page.screenshot({ path: 'shots/p5-dusk.png' });

console.log('errors', errors);
await browser.close();
