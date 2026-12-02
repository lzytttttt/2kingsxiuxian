import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
mkdirSync('shots', { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });

const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.screenshot({ path: 'shots/v02-title.png' });

await page.click('text=开始新局');
await page.waitForTimeout(900);
await page.screenshot({ path: 'shots/v02-day.png' });

const start = await page.evaluate(() => ({
  status: window.__game.world.status,
  stamina: window.__game.world.player.stamina,
  settings: window.__game.world.settings,
  seed: window.__game.world.seed,
}));
console.log('start', start);

// 护庙古树警示气泡
const sanctuary = await page.evaluate(() => {
  const g = window.__game;
  const tree = g.world.trees.find((t) => t.sanctuary && !t.chopped);
  g.world.player.x = tree.x + 20;
  g.world.player.facing = -1;
  g.world.bag = 12;
  g.world.time.phaseTime = 40;
  g.world.time.phase = 'day';
  g.world.time.light = 1;
  return { x: tree.x, id: tree.id };
});
await page.waitForTimeout(800);
const sanctuaryState = await page.evaluate(() => ({
  focus: window.__game.world.player.focusId,
  hint: window.__game.getSnapshot().hint,
}));
console.log('sanctuary', sanctuary, sanctuaryState);
await page.screenshot({ path: 'shots/v02-sanctuary.png' });

// 槽位半投后退石
await page.evaluate(() => {
  const g = window.__game;
  g.world.player.x = -520;
  g.world.bag = 20;
  const wall = g.world.structures.find((s) => s.id === 'wall_west_1');
  wall.level = 1;
  wall.maxHp = 120;
  wall.hp = 120;
  wall.fed = 0;
  g.world.hallLevel = 2;
  g.world.hallLit = true;
  g.world.structures.find((s) => s.kind === 'hall').level = 2;
});
await page.waitForTimeout(300);
await page.keyboard.down('Space');
await page.waitForTimeout(430);
await page.keyboard.up('Space');
await page.waitForTimeout(300);
const fedBefore = await page.evaluate(() => {
  const wall = window.__game.world.structures.find((s) => s.id === 'wall_west_1');
  return { fed: wall.fed, bag: window.__game.world.bag, coins: window.__game.world.coins.length };
});
await page.evaluate(() => {
  window.__game.world.player.x = -400;
});
await page.waitForTimeout(1900);
const refunded = await page.evaluate(() => {
  const wall = window.__game.world.structures.find((s) => s.id === 'wall_west_1');
  return {
    fed: wall.fed,
    bag: window.__game.world.bag,
    coins: window.__game.world.coins.length,
    refunds: window.__game.world.stats.slotRefunds,
  };
});
console.log('refund', fedBefore, refunded);
await page.screenshot({ path: 'shots/v02-refund.png' });

// 满槽防溢出：3 石木墙按满后不应多丢灵石
await page.evaluate(() => {
  const g = window.__game;
  const wall = g.world.structures.find((s) => s.id === 'wall_west_1');
  wall.level = 0;
  wall.maxHp = 0;
  wall.hp = 0;
  wall.buildTime = 0;
  wall.buildTotal = 0;
  wall.fed = 0;
  g.world.coins.length = 0;
  g.world.player.x = wall.x;
  g.world.bag = 10;
  g.world.hallLevel = 1;
  g.world.structures.find((s) => s.kind === 'hall').level = 1;
});
await page.waitForTimeout(300);
await page.keyboard.down('Space');
await page.waitForTimeout(1250);
await page.keyboard.up('Space');
await page.waitForTimeout(300);
const slotLock = await page.evaluate(() => {
  const g = window.__game;
  const wall = g.world.structures.find((s) => s.id === 'wall_west_1');
  return {
    level: wall.level,
    fed: wall.fed,
    bag: g.world.bag,
    coins: g.world.coins.length,
    lock: g.world.player.slotLock,
  };
});
console.log('slot lock', slotLock);

// 青石阵墙满血符位
await page.evaluate(() => {
  const g = window.__game;
  const wall = g.world.structures.find((s) => s.id === 'wall_west_1');
  wall.level = 2;
  wall.maxHp = 320;
  wall.hp = 320;
  wall.buildTime = 0;
  wall.talisman = false;
  g.world.hallLevel = 3;
  g.world.structures.find((s) => s.kind === 'hall').level = 3;
  g.world.player.x = wall.x;
  g.world.bag = 10;
});
await page.waitForTimeout(700);
await page.screenshot({ path: 'shots/v02-talisman-slot.png' });
const talismanSlot = await page.evaluate(() => {
  const g = window.__game;
  const wall = g.world.structures.find((s) => s.id === 'wall_west_1');
  const target = g.world.player.focusId;
  return { focus: target, talisman: wall.talisman, hint: g.getSnapshot().hint };
});
console.log('talisman slot', talismanSlot);

// 筑基雷劫演出
await page.evaluate(() => {
  const g = window.__game;
  g.world.player.x = 0;
  g.world.cameraX = 0;
  g.debugTribulation();
});
await page.waitForTimeout(1300);
await page.screenshot({ path: 'shots/v02-tribulation.png' });
const trib = await page.evaluate(() => window.__game.world.tribulation);
console.log('tribulation', trib);

// 镜头前瞻 + 疾驰
await page.evaluate(() => {
  const g = window.__game;
  g.world.player.x = 0;
  g.world.time.phaseTime = 60;
  g.world.time.phase = 'day';
  g.world.player.stamina = 100;
});
await page.keyboard.down('ShiftLeft');
await page.keyboard.down('KeyD');
await page.waitForTimeout(1400);
await page.screenshot({ path: 'shots/v02-run.png' });
const runState = await page.evaluate(() => ({
  x: window.__game.world.player.x,
  vx: window.__game.world.player.vx,
  mount: window.__game.world.player.mount,
  stamina: window.__game.world.player.stamina,
  camera: window.__game.world.cameraX,
}));
await page.keyboard.up('KeyD');
await page.keyboard.up('ShiftLeft');
console.log('run', runState);

// 暂停菜单：无障碍开关
await page.keyboard.press('Escape');
await page.waitForTimeout(350);
await page.screenshot({ path: 'shots/v02-pause.png' });
await page.click('text=屏幕震动 · 开');
await page.click('text=槽位提示 · 标准');
await page.waitForTimeout(250);
const settings = await page.evaluate(() => window.__game.getSnapshot().settings);
console.log('settings after toggle', settings);
await page.screenshot({ path: 'shots/v02-pause-settings.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// 调试面板与热调参
await page.keyboard.press('F1');
await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/v02-debug.png' });
const debugState = await page.evaluate(() => ({
  sliders: document.querySelectorAll('.debug-slider input').length,
  telemetry: window.__game.getTelemetry(),
}));
console.log('debug', debugState);
await page.keyboard.press('F1');

// 夜色与血月
await page.evaluate(() => {
  const g = window.__game;
  g.world.player.x = 0;
  g.world.time.phaseTime = 185;
  g.world.time.phase = 'night';
  g.world.time.light = 0.1;
  g.world.time.bloodMoon = true;
  g.world.enemies.length = 0;
});
await page.waitForTimeout(1200);
await page.screenshot({ path: 'shots/v02-blood.png' });

// 4x 稳定性
await page.evaluate(() => {
  const g = window.__game;
  g.world.time.bloodMoon = false;
  g.world.time.phaseTime = 150;
  g.world.time.phase = 'dusk';
  g.setSpeed(4);
});
await page.waitForTimeout(5000);
const perf = await page.evaluate(() => ({
  telemetry: window.__game.getTelemetry(),
  status: window.__game.world.status,
  day: window.__game.world.time.day,
  entities: window.__game.world.enemies.length + window.__game.world.disciples.length,
}));
console.log('perf', perf);

console.log('errors:', errors.length);
for (const e of errors.slice(0, 12)) console.log('  ', e);
await browser.close();
if (errors.length > 0) process.exitCode = 1;
