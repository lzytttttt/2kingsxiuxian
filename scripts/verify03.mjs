/**
 * 《灵脉双尊》v0.3 浏览器端到端验收（Playwright + 本机 Chrome）。
 * 覆盖：开局 / 灵髓 / 坐骑切换 / 灵脉传送 / 隐士改造 / 金丹雷劫 / 新敌怪 / 弩车 /
 *       暂停无障碍 / F1 持久化 / v3 存档往返 / 胜利结算。
 * 运行前：npm run dev（127.0.0.1:5173）
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE = 'http://127.0.0.1:5173/';
const OUT = 'docs/screenshots';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

const wait = (ms) => page.waitForTimeout(ms);
const shot = (name) => page.screenshot({ path: `${OUT}/v0.3-${name}.png` });
const ev = (fn) => page.evaluate(fn);

/** 可靠的短按（<180ms），避免按键落在同一逻辑帧被吞 */
async function tapSpace() {
  await page.keyboard.down('Space');
  await wait(70);
  await page.keyboard.up('Space');
  await wait(180);
}

let passed = 0;
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${name}${detail ? ` · ${detail}` : ''}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${name}${detail ? ` · ${detail}` : ''}`);
  }
}

await page.goto(BASE, { waitUntil: 'networkidle' });
await wait(700);
await shot('title');
const title = await ev(() => ({
  version: document.querySelector('.title-version')?.textContent ?? '',
  hasNew: [...document.querySelectorAll('.title-actions .ink-btn')].some((b) => b.textContent?.includes('开始新局')),
}));
check('标题页 v0.3 版本标识', title.version.includes('v0.3'), title.version);
check('标题页开始新局按钮存在', title.hasNew);

await page.click('text=开始新局');
await wait(1100);
await shot('day');
const hud = await ev(() => ({
  marrow: document.querySelector('.marrow-chip')?.textContent ?? '',
  mount: document.querySelector('.mount-chip')?.textContent ?? '',
  veins: document.querySelector('.vein-chip')?.textContent ?? '',
  status: window.__game.world.status,
  schema: window.__game.world.schemaVersion,
}));
check('开局进入 playing 且存档 schema=3', hud.status === 'playing' && hud.schema === 3, JSON.stringify(hud));
check('HUD 显示灵髓 / 坐骑 / 灵脉', hud.marrow.includes('髓') && hud.mount.length > 0 && hud.veins.includes('灵脉'));

// ── 灵髓石匣 ──
await ev(() => {
  const g = window.__game;
  g.world.time.phase = 'day';
  g.world.time.phaseTime = 40;
  g.world.time.light = 1;
  g.world.player.x = -2900;
  g.world.cameraX = -2900;
});
await wait(1000);
await shot('marrow');
const marrow = await ev(() => ({
  carry: window.__game.world.player.marrow,
  chest: window.__game.world.structures.find((s) => s.id === 'chest_marrow_west')?.active,
}));
check('灵髓石匣开启获得 1 枚', marrow.carry === 1 && marrow.chest === true, JSON.stringify(marrow));

// ── 藏宝阁存取 ──
await ev(() => {
  const g = window.__game;
  g.world.hallLit = true;
  g.world.hallLevel = Math.max(1, g.world.hallLevel);
  const hall = g.world.structures.find((s) => s.kind === 'hall');
  hall.level = Math.max(1, hall.level);
  g.world.player.x = -330;
  g.world.cameraX = -330;
});
await wait(800);
await tapSpace();
const vault = await ev(() => ({
  vault: window.__game.world.vault.marrow,
  carry: window.__game.world.player.marrow,
}));
check('藏宝阁存入极品灵髓', vault.vault === 1 && vault.carry === 0, JSON.stringify(vault));
await shot('vault');

// ── 灵兽栏切换 ──
await ev(() => {
  const g = window.__game;
  g.debugGiveMarrow(3);
  g.debugUnlockMounts();
  g.world.bag = 20;
  g.world.hallLit = true;
  g.world.hallLevel = Math.max(1, g.world.hallLevel);
  g.world.player.x = 360;
  g.world.cameraX = 360;
});
await wait(800);
await tapSpace();
const mount = await ev(() => ({
  type: window.__game.world.player.mountType,
  name: window.__game.world.player.unlockedMounts,
  staminaMax: window.__game.world.player.staminaMax,
}));
check('灵兽栏切换到赤炎狻猊', mount.type === 'lion' && mount.staminaMax === 110, JSON.stringify(mount));
await shot('mount');

// ── 灵脉激活与传送 ──
await ev(() => {
  const g = window.__game;
  ['vein_west_1', 'vein_west_2', 'vein_east_1'].forEach((id) => g.debugActivateVein(id));
  g.world.bag = 10;
  g.world.player.x = -2450;
  g.world.cameraX = -2450;
});
await wait(1000);
await shot('veins');
const beforeTp = await ev(() => window.__game.world.player.x);
await page.keyboard.press('KeyT');
await wait(900);
const tp = await ev(() => ({
  x: window.__game.world.player.x,
  bag: window.__game.world.bag,
  cooldown: window.__game.world.player.teleportCooldown,
}));
check('大周天灵脉传送（T）生效', Math.abs(tp.x - 1500) < 30 && tp.bag === 9, JSON.stringify({ beforeTp, ...tp }));

// ── 隐士迎请 ──
await ev(() => {
  const g = window.__game;
  g.world.time.day = 3;
  g.world.player.marrow = 2;
  g.world.player.x = -3300;
  g.world.cameraX = -3300;
  g.world.bag = 25;
});
await wait(800);
await tapSpace();
const hermit = await ev(() => {
  const g = window.__game;
  const h = g.world.hermits.find((x) => x.kind === 'array_master');
  return { carrying: g.world.player.carryingHermitId, state: h.state };
});
check('迎请阵道隐士上马', hermit.carrying === 'hermit_array_master' && hermit.state === 'riding', JSON.stringify(hermit));
await shot('hermit');

// ── 改造引雷八卦塔 ──
await ev(() => {
  const g = window.__game;
  const tower = g.world.structures.find((s) => s.id === 'tower_west_1');
  tower.level = 3;
  tower.buildTime = 0;
  g.world.player.x = -440;
  g.world.cameraX = -440;
  g.world.bag = 25;
});
await wait(800);
const towerBefore = await ev(() => {
  const g = window.__game;
  const t = g.world.structures.find((s) => s.id === 'tower_west_1');
  return {
    focus: g.world.player.focusId,
    fed: t.fed,
    bag: g.world.bag,
    carrying: g.world.player.carryingHermitId,
    level: t.level,
    bx: g.world.player.x,
  };
});
console.log('  tower before', towerBefore);
for (let i = 0; i < 10; i++) await tapSpace();
const tower = await ev(() => {
  const t = window.__game.world.structures.find((s) => s.id === 'tower_west_1');
  return { variant: t.variant, fed: t.fed, bag: window.__game.world.bag, focus: window.__game.world.player.focusId };
});
console.log('  tower after', tower);
check('阵道隐士改造为引雷八卦塔', tower.variant === 'thunder', tower.variant);
await shot('thunder');

// ── 金丹雷劫 ──
await ev(() => {
  const g = window.__game;
  const hall = g.world.structures.find((s) => s.kind === 'hall');
  hall.level = 3;
  g.world.hallLevel = 3;
  g.world.hallLit = true;
  for (const id of ['wall_west_1', 'wall_east_1']) {
    const w = g.world.structures.find((s) => s.id === id);
    w.level = 2;
    w.maxHp = 320;
    w.hp = 320;
    w.buildTime = 0;
  }
  g.world.structures.find((s) => s.id === 'wall_west_1').talisman = true;
  g.world.player.x = 0;
  g.world.cameraX = 0;
  g.world.bag = 40;
  g.world.time.phase = 'day';
  g.world.time.phaseTime = 45;
  g.world.time.light = 1;
});
await wait(1000);
for (let i = 0; i < 12; i++) await tapSpace();
const trib = await ev(() => ({
  active: window.__game.world.tribulation.active,
  tier: window.__game.world.tribulation.tier,
  total: window.__game.world.tribulation.total,
}));
check('投入 12 灵石开启金丹雷劫', trib.active === true && trib.tier === 2 && trib.total === 30, JSON.stringify(trib));
await wait(1800);
await shot('tribulation');
const banner = await page.evaluate(() => !!document.querySelector('.tribulation-banner'));
check('HUD 金丹雷劫横幅显示', banner);

// 结束雷劫演出，进入敌怪 / 弩车展示
await ev(() => {
  const g = window.__game;
  g.world.tribulation.active = false;
  g.world.enemies.length = 0;
  g.world.player.x = 0;
  g.world.cameraX = 0;
  g.world.time.phase = 'night';
  g.world.time.phaseTime = 175;
  g.world.time.light = 0.1;
  g.debugSpawnEnemy('breeder');
  g.debugSpawnEnemy('crusher');
  const list = g.world.enemies;
  const breeder = list.find((e) => e.type === 'breeder');
  const crusher = list.find((e) => e.type === 'crusher');
  if (breeder) {
    breeder.x = 120;
    breeder.fromX = 800;
  }
  if (crusher) {
    crusher.x = -120;
    crusher.fromX = -800;
  }
});
await wait(900);
await shot('enemies');
const showcase = await ev(() => ({
  breeder: window.__game.world.enemies.some((e) => e.type === 'breeder'),
  crusher: window.__game.world.enemies.some((e) => e.type === 'crusher'),
}));
check('噬灵魔母与镇狱魔将生成', showcase.breeder && showcase.crusher, JSON.stringify(showcase));

// 弩车特写 + 血月
await ev(() => {
  const g = window.__game;
  g.debugBuildSiege(-1);
  g.world.player.x = -360;
  g.world.cameraX = -360;
  g.world.time.bloodMoon = true;
});
await wait(900);
await shot('siege');
const siege = await ev(() => window.__game.world.siegeUnits.length);
check('破阵弩车可制造', siege >= 1, `siege=${siege}`);
await ev(() => {
  const g = window.__game;
  g.world.player.x = 0;
  g.world.cameraX = 0;
  g.world.time.bloodMoon = true;
  g.world.time.bloodMoonNext = false;
});
await wait(900);
await shot('blood');

// ── 80 实体压力采样（headless RAF 仅作相对回归基线） ──
await ev(() => {
  const g = window.__game;
  g.world.enemies.length = 0;
  g.world.player.x = 0;
  g.world.cameraX = 0;
  g.world.player.invuln = 99999;
  const types = ['greedling', 'masked', 'floater', 'breeder', 'crusher'];
  for (let i = 0; i < 80; i++) {
    const type = types[i % types.length];
    const side = i % 2 === 0 ? -1 : 1;
    const e = g.debugSpawnEnemy(type);
    void e;
  }
  const list = g.world.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const side = i % 2 === 0 ? -1 : 1;
    e.x = side * (700 + (i % 10) * 70);
    e.fromX = e.x + side * 400;
    e.y = e.type === 'floater' ? 205 - 80 : 205;
  }
  g.setSpeed(4);
});
await wait(7000);
const perf = await ev(() => ({
  ...window.__game.getTelemetry(),
  status: window.__game.world.status,
}));
console.log('  perf', perf);
check('80 实体压力下无崩溃且 p99 ≤14.5ms', perf.status !== 'defeat' && perf.p99FrameMs <= 14.5, `p99=${perf.p99FrameMs}ms`);
await shot('stress');
await ev(() => {
  const g = window.__game;
  g.setSpeed(1);
  g.world.enemies.length = 0;
  g.world.player.invuln = 0;
  g.world.time.bloodMoon = false;
  g.world.time.phase = 'day';
  g.world.time.phaseTime = 50;
  g.world.time.light = 1;
  g.world.player.x = 0;
});
await wait(400);

// ── 暂停与无障碍 ──
await page.keyboard.press('Escape');
await wait(500);
await shot('pause');
await page.click('text=手柄震动 · 开');
await wait(250);
const vibration = await ev(() => window.__game.world.settings.gamepadVibration);
check('暂停菜单可关闭手柄震动', vibration === false);
await page.keyboard.press('Escape');
await wait(400);

// ── F1 调试 / 热调持久化 ──
await page.keyboard.press('F1');
await wait(600);
await shot('debug');
const debug = await ev(() => ({
  sliders: document.querySelectorAll('.debug-slider input').length,
  persist: document.querySelector('.debug-persist')?.textContent ?? '',
  telemetry: window.__game.getTelemetry(),
}));
check('F1 面板 v0.3 热调与持久化提示', debug.sliders >= 14 && debug.persist.length > 0, `${debug.sliders} 滑块`);
const slider = await page.$('.debug-slider input');
if (slider) {
  const before = await ev(() => JSON.parse(localStorage.getItem('lingmai_tuning_override_v03') ?? 'null'));
  await slider.evaluate((el) => {
    const next = String(Number(el.value) + Number(el.step || 1));
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, next);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await wait(400);
  const after = await ev(() => JSON.parse(localStorage.getItem('lingmai_tuning_override_v03') ?? 'null'));
  console.log('  tuning override', before === null ? 'baseline' : 'loaded', '→', after === null ? 'none' : 'written');
  check('热调滑块写入 localStorage 覆盖', after !== null && JSON.stringify(before) !== JSON.stringify(after));
}
await page.keyboard.press('F1');
await wait(300);

// ── v3 存档往返 ──
const beforeSave = await ev(() => {
  const g = window.__game;
  g.world.status = 'paused';
  g.saveNow();
  return {
    marrow: g.world.player.marrow,
    mount: g.world.player.mountType,
    veins: g.world.spiritVeins.filter((v) => v.state === 'active').length,
    vault: g.world.vault.marrow,
  };
});
await page.reload({ waitUntil: 'networkidle' });
await wait(900);
await page.click('text=继续修行');
await wait(900);
const afterLoad = await ev(() => {
  const g = window.__game;
  return {
    status: g.world.status,
    schema: g.world.schemaVersion,
    marrow: g.world.player.marrow,
    mount: g.world.player.mountType,
    veins: g.world.spiritVeins.filter((v) => v.state === 'active').length,
    vault: g.world.vault.marrow,
  };
});
check(
  'v3 存档往返保留灵髓/坐骑/灵脉',
  afterLoad.status === 'playing' &&
    afterLoad.schema === 3 &&
    afterLoad.marrow === beforeSave.marrow &&
    afterLoad.mount === beforeSave.mount &&
    afterLoad.veins === beforeSave.veins &&
    afterLoad.vault === beforeSave.vault,
  JSON.stringify({ beforeSave, afterLoad }),
);

// ── 胜利结算 ──
await ev(() => {
  const g = window.__game;
  g.world.status = 'playing';
  for (const id of ['portal_east_1', 'portal_dock_east']) {
    const p = g.world.structures.find((s) => s.id === id);
    p.destroyed = true;
    p.hp = 0;
    p.level = 0;
    p.variant = 'ruin';
  }
  g.world.time.phase = 'day';
  g.world.time.phaseTime = 60;
  g.world.time.light = 1;
  g.world.player.x = 5750;
  g.world.cameraX = 5750;
  g.world.boat.x = 5750;
  g.world.boat.atDock = true;
  g.world.boat.activated = true;
  g.world.boat.sailTimer = 0.1;
});
await wait(1400);
const victory = await ev(() => ({
  status: window.__game.world.status,
  victory: window.__game.world.victory,
}));
check('启航后进入胜利结算', victory.status === 'victory' && !!victory.victory, JSON.stringify(victory));
await shot('victory');

console.log(`\n浏览器端：通过 ${passed} · 失败 ${failed} · Console Error ${errors.length}`);
for (const e of errors.slice(0, 10)) console.log('  ', e);
await browser.close();
if (failed > 0 || errors.length > 0) process.exitCode = 1;
