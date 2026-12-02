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

const stripped = await page.evaluate(() => {
  const raw = localStorage.getItem('lingmai_save_v1');
  const env = JSON.parse(raw);
  env.schemaVersion = 1;
  const w = env.world;
  delete w.settings;
  delete w.grass;
  delete w.slotRefund;
  delete w.tribulation;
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
  return { schema: env.schemaVersion, hasSettings: 'settings' in w };
});
console.log('stripped v1 save', stripped);

await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.click('text=继续修行');
await page.waitForTimeout(900);
const migrated = await page.evaluate(() => {
  const w = window.__game.world;
  return {
    status: window.__game.getSnapshot().status,
    settings: w.settings,
    grass: Array.isArray(w.grass),
    slotRefund: w.slotRefund,
    tribulation: w.tribulation,
    hitstop: w.hitstop,
    statsRefunds: w.stats.slotRefunds,
    playerSlotLock: w.player.slotLock,
    sanctuaryExists: w.trees.some((t) => t.sanctuary),
    structureWarn: w.structures.every((s) => typeof s.warnTimer === 'number'),
    discipleFields: w.disciples.every((d) => typeof d.taskKey === 'string' && typeof d.stuckTimer === 'number'),
    schema: w.schemaVersion,
  };
});
console.log('migrated', migrated);
console.log('errors', errors);
await browser.close();
const ok =
  migrated.status === 'playing' &&
  migrated.settings?.screenShake === true &&
  migrated.grass === true &&
  migrated.slotRefund === null &&
  migrated.tribulation?.active === false &&
  migrated.statsRefunds === 0 &&
  migrated.playerSlotLock === 0 &&
  migrated.sanctuaryExists === true &&
  migrated.structureWarn === true &&
  migrated.discipleFields === true &&
  migrated.schema === 2 &&
  errors.length === 0;
if (!ok) process.exitCode = 1;
