/**
 * v0.3 存档迁移验收：v1 → v3 与 v2 → v3。
 * 读取旧结构存档后，自动补齐灵髓 / 灵脉 / 坐骑 / 隐士 / 弩车 / 道统字段，
 * 并注入藏宝阁、灵兽栏、天工坊与灵髓石匣等新建筑。
 */
import { chromium } from 'playwright-core';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.click('text=开始新局');
await page.waitForTimeout(700);
await page.evaluate(() => window.__game.saveNow());
await page.waitForTimeout(200);

const strippedV2 = await page.evaluate(() => {
  const raw = localStorage.getItem('lingmai_save_v1');
  const env = JSON.parse(raw);
  env.schemaVersion = 2;
  const w = env.world;
  // v0.3 世界字段
  for (const key of [
    'levelId', 'vault', 'spiritVeins', 'marrowChests', 'habitats', 'hermits',
    'siegeUnits', 'pills', 'marrowDrops', 'daoFoundation', 'wallHealTimer',
    'merchantUsedDay', 'bloodMoonCount',
  ]) delete w[key];
  // v0.3 玩家字段
  for (const key of [
    'marrow', 'mountType', 'unlockedMounts', 'carryingHermitId',
    'shieldHp', 'shieldTimer', 'teleportCooldown',
  ]) delete w.player[key];
  // v0.3 统计
  for (const key of [
    'marrowCollected', 'marrowSpent', 'veinsActivated', 'mountsUnlocked',
    'hermitsRecruited', 'tribulationsPassed', 'siegeShots', 'pillsBrewed',
  ]) delete w.stats[key];
  // v0.3 雷劫
  for (const key of ['tier', 'overlapBloodMoon', 'completedTiers', 'redirected', 'wallHits']) {
    delete w.tribulation[key];
  }
  // v0.3 建筑 / 实体字段
  w.structures = w.structures.filter(
    (s) => !['vault', 'stable', 'workshop'].includes(s.kind) && s.variant !== 'marrow',
  );
  for (const s of w.structures) {
    delete s.shieldHp;
    delete s.shieldTimer;
  }
  for (const e of w.enemies) {
    delete e.carryingMarrow;
    delete e.grabHermitId;
    delete e.spawnCooldown;
    delete e.armorReduction;
  }
  for (const d of w.disciples) {
    delete d.shieldHp;
    delete d.shieldTimer;
    delete d.pillBuff;
  }
  // v0.2 字段也删掉，模拟更老的 v1
  delete w.settings;
  delete w.grass;
  delete w.slotRefund;
  delete w.hitstop;
  delete w.aiWallSignature;
  delete w.aiRebalanceDay;
  delete w.bloodMoonSide;
  delete w.player.slotLock;
  delete w.player.throwHold;
  delete w.player.bufferedThrow;
  delete w.stats.slotRefunds;
  delete w.stats.discipleDeaths;
  delete w.stats.rebalances;
  delete w.stats.sanctuaryChops;
  for (const s of w.structures) {
    delete s.warnTimer;
    delete s.warnStage;
  }
  for (const t of w.trees) delete t.sanctuary;
  for (const c of w.coins) delete c.magnetToPlayer;
  for (const d of w.disciples) {
    delete d.nightSide;
    delete d.postX;
    delete d.squadIndex;
    delete d.taskKey;
    delete d.lastX;
    delete d.stuckTimer;
  }
  for (const sq of w.squads) {
    delete sq.retreat;
    delete sq.anchorX;
    delete sq.initialArchers;
  }
  localStorage.setItem('lingmai_save_v1', JSON.stringify(env));
  return { schema: env.schemaVersion, structures: w.structures.length };
});
console.log('stripped v1 save', strippedV2);

await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await page.click('text=继续修行');
await page.waitForTimeout(900);
const migratedV1 = await page.evaluate(() => {
  const w = window.__game.world;
  const s = window.__game.getSnapshot();
  return {
    status: s.status,
    schema: w.schemaVersion,
    settings: w.settings,
    marrow: w.player.marrow,
    mount: w.player.mountType,
    unlocked: w.player.unlockedMounts,
    vault: w.vault,
    veins: w.spiritVeins.length,
    habitats: w.habitats.length,
    hermits: w.hermits.length,
    newStructures: ['vault', 'stable', 'workshop'].every((kind) => w.structures.some((x) => x.kind === kind)),
    marrowChests: w.structures.filter((x) => x.variant === 'marrow').length,
    stats: [w.stats.marrowCollected, w.stats.veinsActivated, w.stats.tribulationsPassed],
    tribTiers: w.tribulation.completedTiers,
    tribTier: w.tribulation.tier,
    playerShield: [w.player.shieldHp, w.player.shieldTimer, w.player.teleportCooldown],
    structureShield: w.structures.every((x) => typeof x.shieldHp === 'number' && typeof x.shieldTimer === 'number'),
    discipleBuff: w.disciples.every((d) => typeof d.pillBuff === 'boolean'),
    enemyFields: w.enemies.every((e) => typeof e.carryingMarrow === 'number' && 'grabHermitId' in e),
    hallLevel: w.hallLevel,
  };
});
console.log('migrated v1', migratedV1);
const okV1 =
  migratedV1.status === 'playing' &&
  migratedV1.schema === 3 &&
  migratedV1.settings.gamepadVibration === true &&
  migratedV1.marrow === 0 &&
  migratedV1.mount === 'deer' &&
  JSON.stringify(migratedV1.unlocked) === JSON.stringify(['deer']) &&
  migratedV1.vault?.marrow === 0 &&
  migratedV1.veins === 4 &&
  migratedV1.habitats === 3 &&
  migratedV1.hermits === 2 &&
  migratedV1.newStructures === true &&
  migratedV1.marrowChests === 3 &&
  migratedV1.stats.every((n) => n === 0) &&
  migratedV1.tribTier === 1 &&
  migratedV1.playerShield.every((n) => n === 0) &&
  migratedV1.structureShield === true &&
  migratedV1.discipleBuff === true &&
  migratedV1.enemyFields === true &&
  errors.length === 0;
if (!okV1) process.exitCode = 1;

// v2 → v3（保留 v0.2 字段，只缺 v0.3）
await page.evaluate(() => window.__game.saveNow());
await page.waitForTimeout(200);
const strippedV2Only = await page.evaluate(() => {
  const env = JSON.parse(localStorage.getItem('lingmai_save_v1'));
  env.schemaVersion = 2;
  const w = env.world;
  for (const key of ['levelId', 'vault', 'spiritVeins', 'marrowChests', 'habitats', 'hermits', 'siegeUnits', 'pills', 'marrowDrops', 'daoFoundation', 'wallHealTimer', 'merchantUsedDay', 'bloodMoonCount']) delete w[key];
  for (const key of ['marrow', 'mountType', 'unlockedMounts', 'carryingHermitId', 'shieldHp', 'shieldTimer', 'teleportCooldown']) delete w.player[key];
  for (const key of ['marrowCollected', 'marrowSpent', 'veinsActivated', 'mountsUnlocked', 'hermitsRecruited', 'tribulationsPassed', 'siegeShots', 'pillsBrewed']) delete w.stats[key];
  for (const key of ['tier', 'overlapBloodMoon', 'completedTiers', 'redirected', 'wallHits']) delete w.tribulation[key];
  w.structures = w.structures.filter((s) => !['vault', 'stable', 'workshop'].includes(s.kind) && s.variant !== 'marrow');
  localStorage.setItem('lingmai_save_v1', JSON.stringify(env));
  return { schema: env.schemaVersion, settings: w.settings?.gamepadVibration };
});
console.log('stripped v2 save', strippedV2Only);

await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await page.click('text=继续修行');
await page.waitForTimeout(900);
const migratedV2 = await page.evaluate(() => {
  const w = window.__game.world;
  return {
    status: window.__game.getSnapshot().status,
    schema: w.schemaVersion,
    settings: w.settings,
    veins: w.spiritVeins.length,
    newStructures: ['vault', 'stable', 'workshop'].every((kind) => w.structures.some((x) => x.kind === kind)),
    marrowChests: w.structures.filter((x) => x.variant === 'marrow').length,
  };
});
console.log('migrated v2', migratedV2);
console.log('errors', errors);
await browser.close();

const okV2 =
  migratedV2.status === 'playing' &&
  migratedV2.schema === 3 &&
  migratedV2.settings.gamepadVibration === true &&
  migratedV2.veins === 4 &&
  migratedV2.newStructures === true &&
  migratedV2.marrowChests === 3 &&
  errors.length === 0;
if (!okV2) process.exitCode = 1;
