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
await page.waitForTimeout(800);
await page.screenshot({ path: 'shots/v-title.png' });

await page.click('text=开始新局');
await page.waitForTimeout(900);

const start = await page.evaluate(() => ({
  status: window.__game.world.status,
  time: window.__game.world.time.phaseTime,
  x: window.__game.world.player.x,
  bag: window.__game.world.bag,
  day: window.__game.world.time.day,
  hint: window.__game.getSnapshot().hint,
}));
console.log('start', start);

await page.waitForTimeout(1200);
const afterTime = await page.evaluate(() => window.__game.world.time.phaseTime);
console.log('time advanced by', (afterTime - start.time).toFixed(2));

// 移动
await page.keyboard.down('KeyD');
await page.waitForTimeout(800);
await page.keyboard.up('KeyD');
const moved = await page.evaluate(() => window.__game.world.player.x);
console.log('moved delta', (moved - start.x).toFixed(1));

// 点亮火坛
await page.evaluate(() => {
  window.__game.world.player.x = 0;
  window.__game.world.bag = 12;
  window.__game.world.time.phaseTime = 30;
});
await page.keyboard.down('Space');
await page.waitForTimeout(900);
await page.keyboard.up('Space');
const fed = await page.evaluate(() => ({
  lit: window.__game.world.hallLit,
  bag: window.__game.world.bag,
  tools: window.__game.world.tools.map((t) => t.kind),
  toast: window.__game.world.toasts.map((t) => t.text),
}));
console.log('light hall', fed);

await page.waitForTimeout(300);
await page.screenshot({ path: 'shots/v-day-lit.png' });

// 点化散修：靠近散修投石（不应被商铺投喂抢占）
const recruit = await page.evaluate(() => {
  const g = window.__game;
  const v = g.world.disciples.find((d) => d.role === 'vagrant');
  g.world.player.x = v.x + 18;
  g.world.bag = 5;
  return { x: v.x, id: v.id };
});
await page.keyboard.press('Space');
await page.waitForTimeout(1600);
const recruited = await page.evaluate(() => ({
  roles: window.__game.world.disciples.filter((d) => !d.gone).map((d) => d.role),
  toast: window.__game.world.toasts.map((t) => t.text),
}));
console.log('recruit', recruit, recruited);

// 等待杂役拿法器
await page.waitForTimeout(2500);
await page.screenshot({ path: 'shots/v-recruit.png' });
const workerRoles = await page.evaluate(() =>
  window.__game.world.disciples.filter((d) => !d.gone).map((d) => d.role),
);
console.log('roles after equip', workerRoles);

// 建墙（主殿需 Lv1，先升级）
await page.evaluate(() => {
  const g = window.__game;
  g.world.player.x = 0;
  g.world.bag = 20;
});
await page.keyboard.down('Space');
await page.waitForTimeout(1500);
await page.keyboard.up('Space');
await page.waitForTimeout(2500);
const hallState = await page.evaluate(() => ({
  hall: window.__game.world.hallLevel,
  builders: window.__game.world.disciples.filter((d) => d.role === 'builder').length,
}));
console.log('hall after feeding', hallState);

await page.evaluate(() => {
  const g = window.__game;
  g.world.player.x = -520;
  g.world.bag = 20;
});
await page.keyboard.down('Space');
await page.waitForTimeout(700);
await page.keyboard.up('Space');
await page.waitForTimeout(1200);
const wallState = await page.evaluate(() => {
  const w = window.__game.world.structures.find((s) => s.id === 'wall_west_1');
  return { level: w.level, fed: w.fed, buildTime: w.buildTime, hp: w.hp };
});
console.log('wall fed', wallState);
await page.screenshot({ path: 'shots/v-wall.png' });

// 失败链路：袋空受击 → 道印坠地 → 拾回
await page.evaluate(() => {
  const g = window.__game;
  g.world.player.x = -700;
  g.world.bag = 0;
  g.world.time.phaseTime = 170;
  g.world.time.phase = 'night';
  g.world.enemies.length = 0;
});
await page.waitForTimeout(300);
await page.evaluate(() => {
  const g = window.__game;
  const e = g.world.enemies;
  const mod = g.world;
  // 直接实例化巡逻魔物
  const spawn = window.__game.world;
  void spawn;
  void mod;
  void e;
});
await page.waitForTimeout(200);

// 用调试方法生成魔物：临时借用内部工厂
await page.evaluate(() => {
  const g = window.__game;
  g.world.player.invuln = 0;
  g.world.player.crown = true;
  // 直接构造一个敌人（简化结构）
  g.world.enemies.push({
    id: 99999,
    type: 'greedling',
    x: g.world.player.x + 10,
    y: 205,
    vx: 0,
    facing: -1,
    state: 'march',
    stateTime: 0,
    hp: 24,
    maxHp: 24,
    targetX: 0,
    targetId: null,
    targetKind: null,
    carryingCrown: false,
    carryingCoins: 0,
    attackCooldown: 0,
    anim: 0,
    flying: false,
    gone: false,
    grabTargetId: null,
    carryTimer: 0,
    fromX: 4300,
  });
});
await page.waitForTimeout(1200);
const crownState = await page.evaluate(() => ({
  hasCrown: window.__game.world.player.crown,
  dropped: window.__game.world.crown.dropped,
  carrier: window.__game.world.crown.carrierId,
  toast: window.__game.world.toasts.map((t) => t.text),
}));
console.log('crown after hit', crownState);
await page.screenshot({ path: 'shots/v-crown-lost.png' });

// 拾回金印
await page.evaluate(() => {
  const g = window.__game;
  g.world.enemies.length = 0;
  g.world.crown.carrierId = null;
  g.world.player.crown = false;
  g.world.player.x = g.world.crown.x;
  g.world.crown.x = g.world.player.x;
});
await page.waitForTimeout(2200);
const crownBack = await page.evaluate(() => ({
  crown: window.__game.world.player.crown,
  dropped: window.__game.world.crown.dropped,
}));
console.log('crown recovered', crownBack);

// 夜景 / 黄昏 / 血月
await page.evaluate(() => {
  const g = window.__game;
  g.world.player.x = 0;
  g.world.time.phaseTime = 148;
  g.world.bag = 20;
});
await page.waitForTimeout(600);
await page.screenshot({ path: 'shots/v-dusk.png' });

await page.evaluate(() => {
  window.__game.world.time.phaseTime = 185;
  window.__game.world.time.phase = 'night';
  window.__game.world.time.bloodMoon = true;
  window.__game.world.time.light = 0.1;
});
await page.waitForTimeout(800);
await page.screenshot({ path: 'shots/v-blood.png' });

// 暂停
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page.screenshot({ path: 'shots/v-pause.png' });
const paused = await page.evaluate(() => window.__game.world.status);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// 调试面板
await page.keyboard.press('F1');
await page.waitForTimeout(400);
await page.screenshot({ path: 'shots/v-debug.png' });
await page.keyboard.press('F1');

// 冬季
await page.evaluate(() => {
  const g = window.__game;
  g.world.time.bloodMoon = false;
  g.world.time.day = 40;
  g.world.time.season = 'winter';
  g.world.time.seasonDay = 4;
  g.world.time.phaseTime = 60;
  g.world.time.phase = 'day';
  g.world.time.light = 1;
  g.world.player.x = 0;
});
await page.waitForTimeout(700);
await page.screenshot({ path: 'shots/v-winter.png' });

// 失败结算
await page.evaluate(() => {
  const g = window.__game;
  g.world.time.phase = 'night';
  g.world.time.phaseTime = 180;
  g.world.time.bloodMoon = false;
  g.world.player.crown = false;
  const e = {
    id: 88888,
    type: 'greedling',
    x: 4280,
    y: 205,
    vx: 0,
    facing: -1,
    state: 'flee',
    stateTime: 0,
    hp: 24,
    maxHp: 24,
    targetX: 0,
    targetId: null,
    targetKind: 'crown',
    carryingCrown: true,
    carryingCoins: 0,
    attackCooldown: 0,
    anim: 0,
    flying: false,
    gone: false,
    grabTargetId: null,
    carryTimer: 0,
    fromX: 4300,
  };
  g.world.enemies.length = 0;
  g.world.enemies.push(e);
  g.world.crown.dropped = true;
  g.world.crown.carrierId = 88888;
  g.world.crown.x = 4280;
});
await page.waitForTimeout(700);
const defeat = await page.evaluate(() => ({
  status: window.__game.world.status,
  defeat: window.__game.world.defeat,
}));
console.log('defeat', defeat);
await page.screenshot({ path: 'shots/v-defeat.png' });

// 胜利结算
await page.evaluate(() => {
  const g = window.__game;
  g.world.status = 'playing';
  g.world.defeat = null;
  g.world.enemies.length = 0;
  g.world.player.crown = true;
  g.world.boat.activated = true;
  g.world.boat.sailTimer = 0.2;
  g.world.boat.atDock = true;
  g.world.boat.pushed = true;
});
await page.waitForTimeout(900);
const victory = await page.evaluate(() => ({
  status: window.__game.world.status,
  victory: window.__game.world.victory,
}));
console.log('victory', victory);
await page.screenshot({ path: 'shots/v-victory.png' });

// 重开验证
await page.click('text=再启青云初境');
await page.waitForTimeout(600);
const restarted = await page.evaluate(() => window.__game.world.status);
console.log('restarted status', restarted);

// 4x 跑一段时间，观察稳定性与帧率
await page.evaluate(() => {
  const g = window.__game;
  g.world.time.phaseTime = 150;
  g.world.time.phase = 'dusk';
  g.world.time.bloodMoon = false;
  g.setSpeed(4);
});
await page.waitForTimeout(8000);
const perf = await page.evaluate(async () => {
  let frames = 0;
  const t0 = performance.now();
  await new Promise((resolve) => {
    const tick = () => {
      frames += 1;
      if (performance.now() - t0 > 2000) resolve(null);
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const g = window.__game;
  return {
    fps: Math.round((frames / (performance.now() - t0)) * 1000),
    status: g.world.status,
    day: g.world.time.day,
    phase: g.world.time.phase,
    enemies: g.world.enemies.length,
    coins: g.world.coins.length,
    disciples: g.world.disciples.length,
  };
});
console.log('perf/state', perf);

// 音频上下文
const audio = await page.evaluate(() => {
  const ctx = window.__game.audio.ctx;
  return { state: ctx ? ctx.state : 'none', muted: window.__game.audio.muted };
});
console.log('audio', audio);

console.log('errors:', errors.length);
for (const e of errors.slice(0, 12)) console.log('  ', e);

await browser.close();
