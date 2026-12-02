/**
 * v0.2 打磨迭代验收脚本（无头）。
 * 覆盖 04_打磨迭代验收测试用例 中可自动化的 TC-INT / TC-AI / TC-FEEL 子集，
 * 以及 7 日 AI 稳定性压测。
 */
import { EventBus } from '../src/engine/EventBus';
import { InputManager } from '../src/engine/InputManager';
import type { World } from '../src/engine/types';
import {
  createWorld,
  getStructure,
  makeDisciple,
  makeEnemy,
  makeWildlife,
  makeStructure,
} from '../src/engine/WorldState';
import { updateTime } from '../src/engine/systems/DayNightSystem';
import {
  collectInteractTargets,
  damageStructure,
  feedTarget,
  markTrees,
  startSortie,
  startTribulation,
  updateBuildings,
} from '../src/engine/systems/BuildingSystem';
import { updateDisciples, updateWildlife } from '../src/engine/systems/DiscipleAISystem';
import {
  beginNight,
  checkOutcome,
  dawnRetreat,
  tickBoat,
  updateEnemies,
} from '../src/engine/systems/CombatWaveSystem';
import { updateCoins, updateTools } from '../src/engine/systems/EconomySystem';
import { updateProjectiles } from '../src/engine/systems/CombatCore';
import { updatePlayer, confirmSanctuaryChop } from '../src/engine/systems/PlayerSystem';

const DT = 1 / 60;

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${name}${detail ? ` · ${detail}` : ''}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${name}${detail ? ` · ${detail}` : ''}`);
  }
}

function step(world: World, bus: EventBus): void {
  const events = updateTime(world, DT, bus);
  if (events.newDay) dawnRetreat(world);
  if (events.enteredNight) beginNight(world, bus);
  updateBuildings(world, DT, bus);
  updateDisciples(world, DT, bus);
  updateEnemies(world, DT, bus);
  updateWildlife(world, DT, bus);
  updateCoins(world, DT, bus);
  updateTools(world, DT);
  updateProjectiles(world, DT, bus);
  tickBoat(world, DT);
  checkOutcome(world, bus);

  for (let i = world.vfx.length - 1; i >= 0; i--) {
    const v = world.vfx[i]!;
    v.life -= DT;
    if (v.life <= 0) world.vfx.splice(i, 1);
  }
  for (let i = world.toasts.length - 1; i >= 0; i--) {
    const t = world.toasts[i]!;
    t.ttl -= DT;
    if (t.ttl <= 0) world.toasts.splice(i, 1);
  }
}

function run(world: World, bus: EventBus, seconds: number): void {
  const steps = Math.floor(seconds / DT);
  for (let i = 0; i < steps; i++) step(world, bus);
}

function baseWorld(): World {
  const w = createWorld(20261202);
  const hall = getStructure(w, 'sect_hall')!;
  hall.level = 1;
  w.hallLevel = 1;
  w.hallLit = true;
  w.player.x = 0;
  w.time.phase = 'day';
  w.time.phaseTime = 30;
  w.time.light = 1;
  return w;
}

function setupWall(world: World, id: string, level = 1): void {
  const wall = getStructure(world, id)!;
  wall.level = level;
  wall.maxHp = [0, 120, 320, 700][level] ?? 120;
  wall.hp = wall.maxHp;
  wall.buildTime = 0;
}

// ── TC-INT-01 未满槽位中途离开 → 全额退石 ──
function testRefund(): void {
  console.log('\nTC-INT-01 · 中途退石');
  const world = baseWorld();
  const bus = new EventBus();
  setupWall(world, 'wall_west_1', 1);
  const wall = getStructure(world, 'wall_west_1')!;
  // 升级到 Lv2 需要 6 石，先投 3 枚
  wall.level = 1;
  wall.maxHp = 120;
  wall.hp = 120;
  world.hallLevel = 3;
  world.structures.find((s) => s.kind === 'hall')!.level = 3;
  world.player.x = wall.x;
  world.player.focusId = wall.id;
  world.bag = 20;
  const target = collectInteractTargets(world).find((t) => t.id === wall.id);
  check('存在 6 石加固槽位', !!target && target.cost === 6, `cost=${target?.cost}`);
  for (let i = 0; i < 3; i++) feedTarget(world, wall.id, bus);
  updateBuildings(world, DT, bus);
  check('已投入 3 枚', wall.fed === 3, `fed=${wall.fed}`);

  world.player.x = wall.x + 60;
  world.player.focusId = null;
  run(world, bus, 1.6);
  const refunded = world.coins.length;
  check('1.2s 后退回 3 枚灵石', wall.fed === 0 && refunded >= 3, `fed=${wall.fed} coins=${refunded}`);
  check('遥测记录退石 1 次', world.stats.slotRefunds === 1, `refunds=${world.stats.slotRefunds}`);
  check('0 吞币：袋中仍为 17', world.bag === 17, `bag=${world.bag}`);
}

// ── TC-INT-02 护庙古树需长按确认；自动标记跳过 ──
function testSanctuary(): void {
  console.log('\nTC-INT-02 · 护庙古树');
  const world = baseWorld();
  const bus = new EventBus();
  const sanctuary = world.trees.find((t) => t.sanctuary && !t.chopped);
  check('开局存在护庙古树', !!sanctuary);
  if (!sanctuary) return;
  setupWall(world, 'wall_west_1', 1);
  setupWall(world, 'wall_east_1', 1);
  markTrees(world);
  check('自动标记不会砍护庙古树', !sanctuary.marked);

  const target = collectInteractTargets(world).find((t) => t.action === 'tree_sanctuary');
  check('护庙古树为警示交互', !!target && target.warn === true && target.holdCost >= 0.6);
  if (target) {
    confirmSanctuaryChop(world, target, bus);
    check('长按确认后可标记', Boolean(sanctuary.marked) === true);
    check('遥测记录确认 1 次', world.stats.sanctuaryChops === 1);
  }
}

// ── TC-INT-04 镇魔金符 110px 震波 ──
function testTalismanWave(): void {
  console.log('\nTC-INT-04 · 镇魔金符');
  const world = baseWorld();
  const bus = new EventBus();
  setupWall(world, 'wall_west_1', 2);
  const wall = getStructure(world, 'wall_west_1')!;
  wall.level = 2;
  wall.maxHp = 320;
  wall.hp = 320;
  wall.fed = 0;
  wall.talisman = false;
  world.hallLevel = 3;
  world.structures.find((s) => s.kind === 'hall')!.level = 3;
  world.player.x = wall.x;
  world.player.focusId = wall.id;
  world.bag = 10;
  for (let i = 0; i < 3; i++) feedTarget(world, wall.id, bus);
  check('满血青石墙贴符完成', Boolean(wall.talisman) === true);
  check('贴符后槽位进度清零', wall.fed === 0, `fed=${wall.fed}`);
  wall.hp = Math.round(wall.maxHp * 0.31);
  const e1 = makeEnemy(world, 'greedling', wall.x + 40);
  const e2 = makeEnemy(world, 'greedling', wall.x - 95);
  const far = makeEnemy(world, 'greedling', wall.x + 260);
  e1.hp = 100;
  e2.hp = 100;
  far.hp = 100;
  e1.attackCooldown = 0;
  e2.attackCooldown = 0;
  const x1 = e1.x;
  damageStructure(world, wall, 10, bus);
  check('金符触发后消失', !wall.talisman);
  check('40 点范围伤害', e1.hp === 60 && e2.hp === 60, `${e1.hp}/${e2.hp}`);
  check('68px 击退', e1.x - x1 >= 60, `dx=${(e1.x - x1).toFixed(1)}`);
  check('110px 外不受伤', far.hp === 100, `far=${far.hp}`);
}

// ── TC-AI-01/02 黄昏回撤与夜间锁门 ──
function testDuskRetreat(): void {
  console.log('\nTC-AI-01/02 · 黄昏回撤与夜间锁门');
  const world = baseWorld();
  const bus = new EventBus();
  setupWall(world, 'wall_west_1', 1);
  setupWall(world, 'wall_east_1', 1);
  const builder = makeDisciple(world, 'builder', -900);
  builder.homeX = -900;
  world.time.phase = 'dusk';
  world.time.phaseTime = 145;
  world.time.light = 0.4;
  run(world, bus, 6);
  check('黄昏墙外阵修已回撤到墙内', builder.x > -520, `x=${builder.x.toFixed(0)}`);

  // 夜间：墙外留任务，锁门后阵修仍在内侧 12px 安全区
  const builder2 = makeDisciple(world, 'builder', -505);
  builder2.homeX = -505;
  world.time.phase = 'night';
  world.time.phaseTime = 170;
  world.time.light = 0.1;
  makeEnemy(world, 'greedling', -700);
  const wall = getStructure(world, 'wall_west_1')!;
  wall.hp = Math.round(wall.maxHp * 0.5);
  run(world, bus, 3);
  check('夜间锁门：阵修不出最外墙', builder2.x > -520, `x=${builder2.x.toFixed(0)}`);
}

// ── TC-AI-03 东西两翼按威胁权重配平 ──
function testRebalance(): void {
  console.log('\nTC-AI-03 · 两翼配平');
  const world = baseWorld();
  const bus = new EventBus();
  setupWall(world, 'wall_west_1', 1);
  setupWall(world, 'wall_east_1', 1);
  setupWall(world, 'wall_east_2', 1);
  const eastOuter = getStructure(world, 'wall_east_2')!;
  eastOuter.hp = Math.round(eastOuter.maxHp * 0.3);
  for (let i = 0; i < 10; i++) makeDisciple(world, 'archer', -300 + i * 8);
  world.time.phase = 'dusk';
  world.time.phaseTime = 145;
  world.time.light = 0.4;
  world.aiRebalanceDay = 0;
  run(world, bus, 0.5);
  const archers = world.disciples.filter((d) => d.role === 'archer');
  const west = archers.filter((a) => a.nightSide === -1).length;
  const east = archers.filter((a) => a.nightSide === 1).length;
  check('10 名御剑全部有夜班侧翼', west + east === 10, `西${west} 东${east}`);
  check('两侧均有人且无单侧空防', west >= 3 && east >= 3, `西${west} 东${east}`);
  check('受威胁东翼人数不少于西翼', east >= west, `西${west} 东${east}`);
}

// ── TC-AI-04 护法编队与毁隙撤退 ──
function testSquad(): void {
  console.log('\nTC-AI-04 · 护法小队');
  const world = baseWorld();
  const bus = new EventBus();
  world.hallLevel = 3;
  setupWall(world, 'wall_east_1', 1);
  const knight = makeDisciple(world, 'knight', 300);
  const archers = [0, 1, 2, 3].map((i) => makeDisciple(world, 'archer', 250 + i * 10));
  const portal = getStructure(world, 'portal_east_1')!;
  const banner = world.structures.find((s) => s.variant === 'banner' && s.x > 0)!;
  portal.hp = 400;
  startSortie(world, banner, bus);
  check('编入 4 名御剑', world.squads[0]?.archerIds.length === 4);
  const offsets = archers.map((a) => a.squadIndex);
  check('编队序号 0..3', offsets.slice().sort().join(',') === '0,1,2,3', offsets.join(','));
  damageStructure(world, portal, 9999, bus);
  check('毁隙后进入胜利撤退', world.squads[0]?.retreat === true && world.squads[0]?.state === 'return');
  run(world, bus, 45);
  check('全员撤回墙内并解散小队', world.squads.length === 0 && knight.squadId === null);
}

// ── TC-FEEL-03 停步自动食草回气 ──
function testGraze(): void {
  console.log('\nTC-FEEL-03 · 食草回气');
  const world = baseWorld();
  const bus = new EventBus();
  const input = new InputManager();
  world.player.x = 200;
  world.player.stamina = 8;
  world.player.tiredTimer = 0;
  world.player.grazeTimer = 0;
  for (let i = 0; i < 60 * 4; i++) updatePlayer(world, DT, input, bus);
  check('停步后进入食草状态', world.player.mount === 'graze' || world.player.stamina === 100);
  check('约 2.3s 回满耐力', world.player.stamina >= 99, `stamina=${world.player.stamina.toFixed(1)}`);
}

// ── 雷劫演出 ──
function testTribulation(): void {
  console.log('\nTC-INT · 筑基雷劫');
  const world = baseWorld();
  const bus = new EventBus();
  world.hallLevel = 3;
  const hall = getStructure(world, 'sect_hall')!;
  hall.level = 3;
  startTribulation(world, bus);
  check('雷劫开始', world.tribulation.active === true);
  run(world, bus, 16);
  check('15s 后雷劫结束', world.tribulation.active === false);
  check('劈下 3 道天雷', world.tribulation.bolts === 3, `bolts=${world.tribulation.bolts}`);
}

// ── 灵兽驱赶与妖猪前摇 ──
function testWildlife(): void {
  console.log('\nTC-INT-03 · 灵鹿驱赶 / 妖猪前摇');
  const world = baseWorld();
  const bus = new EventBus();
  const deer = makeWildlife(world, 'deer', 1000);
  world.player.x = 960;
  world.player.facing = 1;
  world.player.moveDir = 1;
  run(world, bus, 0.6);
  check('灵鹿朝掌门前进方向逃离', deer.x > 1000, `x=${deer.x.toFixed(0)}`);

  const farmer = makeDisciple(world, 'farmer', 200);
  farmer.homeX = 200;
  const boar = makeWildlife(world, 'boar', 260);
  run(world, bus, 0.1);
  check('妖猪冲撞前摇 0.55s', boar.state === 'telegraph', boar.state);
  run(world, bus, 0.7);
  check('前摇结束进入冲撞', boar.state === 'charge', boar.state);
}

// ── 7 日 AI 稳定性 ──
function testStability(): void {
  console.log('\nTC-STAB · 7 日 AI 稳定性');
  const world = createWorld(424242);
  const bus = new EventBus();
  const hall = getStructure(world, 'sect_hall')!;
  hall.level = 3;
  world.hallLevel = 3;
  world.hallLit = true;
  setupWall(world, 'wall_west_1', 2);
  setupWall(world, 'wall_east_1', 2);
  setupWall(world, 'wall_west_2', 1);
  setupWall(world, 'wall_east_2', 1);
  for (const id of ['tower_west_1', 'tower_east_1']) {
    const t = getStructure(world, id)!;
    t.level = 2;
    t.buildTime = 0;
  }
  for (let i = 0; i < 8; i++) makeDisciple(world, 'archer', -300 + i * 80);
  for (let i = 0; i < 3; i++) makeDisciple(world, 'builder', -150 + i * 90);
  for (let i = 0; i < 2; i++) makeDisciple(world, 'farmer', -1650 + i * 20);
  makeDisciple(world, 'knight', 120);
  world.player.x = 0;
  world.player.invuln = 999;

  let bad = 0;
  const total = Math.floor((7 * 240) / DT);
  for (let i = 0; i < total; i++) {
    world.player.invuln = 999;
    step(world, bus);
    if (i % 600 === 0) {
      if (!Number.isFinite(world.player.x)) bad += 1;
      for (const d of world.disciples) if (!Number.isFinite(d.x)) bad += 1;
      for (const e of world.enemies) if (!Number.isFinite(e.x)) bad += 1;
    }
  }
  check('7 日模拟无 NaN', bad === 0, `bad=${bad}`);
  check('7 日模拟仍在进行', world.status === 'playing', `status=${world.status}`);
  const outsideAtNight = world.time.phase === 'night'
    ? world.disciples.filter(
        (d) =>
          !d.gone &&
          (d.role === 'builder' || d.role === 'peasant' || d.role === 'farmer') &&
          Math.abs(d.x) > 1400,
      ).length
    : 0;
  check('夜间无非战斗职业滞留墙外', outsideAtNight === 0, `outside=${outsideAtNight}`);
}

testRefund();
testSanctuary();
testTalismanWave();
testDuskRetreat();
testRebalance();
testSquad();
testGraze();
testTribulation();
testWildlife();
testStability();

console.log(`\n合计：通过 ${passed} · 失败 ${failed}`);
if (failed > 0) process.exitCode = 1;
