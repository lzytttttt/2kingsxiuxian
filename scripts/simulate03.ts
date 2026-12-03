/**
 * 《灵脉双尊》v0.3 无头验收脚本。
 *
 * 一、v0.3 机制断言：灵髓 / 坐骑 / 灵脉 / 隐士 / 金丹雷劫 / 新敌怪 / 弩车 / 传承
 * 二、20 组随机种子的五项平衡 KPI（见 docs/0.3-gameplay-iteration/02_数值平衡与经济模型调整方案.md）
 *
 * 运行：npm run sim:03
 */
import { EventBus } from '../src/engine/EventBus';
import type { World } from '../src/engine/types';
import { mulberry32 } from '../src/engine/rng';
import {
  activeVeinCount,
  createWorld,
  getStructure,
  hasGreatCirculation,
  makeDisciple,
  makeEnemy,
  spawnCoin,
} from '../src/engine/WorldState';
import { updateTime } from '../src/engine/systems/DayNightSystem';
import {
  collectInteractTargets,
  feedTarget,
  startTribulation,
  updateBuildings,
} from '../src/engine/systems/BuildingSystem';
import {
  debugActivateVein,
  spawnPillsForCauldrons,
  tryTeleport,
} from '../src/engine/systems/ExplorationSystem';
import { debugDeploySiege } from '../src/engine/systems/SiegeSystem';
import {
  canStartGoldenTribulation,
  startGoldenTribulation,
} from '../src/engine/systems/TribulationSystem';
import { updateDisciples, updateWildlife } from '../src/engine/systems/DiscipleAISystem';
import {
  beginNight,
  checkOutcome,
  dawnRetreat,
  tickBoat,
  updateEnemies,
} from '../src/engine/systems/CombatWaveSystem';
import { damageEnemy, updateProjectiles } from '../src/engine/systems/CombatCore';
import { updateCoins, updateTools } from '../src/engine/systems/EconomySystem';
import { updatePlayer } from '../src/engine/systems/PlayerSystem';
import { inheritWorld } from '../src/engine/systems/SaveLoadSystem';
import { VIEW, mountSpec } from '../src/config/balance';

const DT = 1 / 60;
const SEED_COUNT = (() => {
  const arg = process.argv.find((a) => a.startsWith('--seeds='));
  if (!arg) return 20;
  const n = Number(arg.slice(8));
  return Number.isFinite(n) && n > 0 ? Math.min(20, Math.floor(n)) : 20;
})();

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

/** 固定随机种子：让 20 组仿真可复现（战斗/刷怪仍用 Math.random） */
function seedMath(seed: number): void {
  Math.random = mulberry32((seed * 2654435761 + 12345) >>> 0);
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
  for (let i = 0; i < steps; i++) {
    if (world.status !== 'playing') return;
    step(world, bus);
  }
}

function baseWorld(seed = 20261203): World {
  const world = createWorld(seed);
  const hall = getStructure(world, 'sect_hall')!;
  hall.level = 3;
  world.hallLevel = 3;
  world.hallLit = true;
  world.player.x = 0;
  world.time.phase = 'day';
  world.time.phaseTime = 40;
  world.time.light = 1;
  return world;
}

function setupWall(world: World, id: string, level = 1): void {
  const wall = getStructure(world, id)!;
  wall.level = level;
  wall.maxHp = [0, 120, 320, 700][level] ?? 120;
  wall.hp = wall.maxHp;
  wall.buildTime = 0;
}

function findTarget(world: World, id: string) {
  return collectInteractTargets(world).find((t) => t.id === id) ?? null;
}

// ────────────────────────── 机制断言 ──────────────────────────

function testMarrow(): void {
  console.log('\nV03-MARROW · 极品灵髓石匣与藏宝阁');
  const world = baseWorld();
  const bus = new EventBus();
  const chest = getStructure(world, 'chest_marrow_west')!;
  world.player.x = chest.x;
  run(world, bus, 0.3);
  check('灵髓石匣开启获得 1 枚', world.player.marrow === 1, `marrow=${world.player.marrow}`);
  check('石匣记录为已开启', chest.active === true && chest.stock === 0);
  check('遥测记录灵髓 +1', world.stats.marrowCollected === 1);

  // 宝库存取
  const vault = getStructure(world, 'vault')!;
  world.player.x = vault.x;
  const store = findTarget(world, 'vault');
  check('藏宝阁可存入灵髓', !!store && store.action === 'vault_store');
  if (store) feedTarget(world, 'vault', bus);
  check('存入后随身 0 / 阁 1', world.player.marrow === 0 && world.vault.marrow === 1);

  const take = findTarget(world, 'vault');
  if (take) feedTarget(world, 'vault', bus);
  check('可取回灵髓', world.player.marrow === 1 && world.vault.marrow === 0);
}

function testMounts(): void {
  console.log('\nV03-MOUNT · 三灵兽契约与灵兽栏切换');
  const world = baseWorld();
  const bus = new EventBus();
  world.player.marrow = 2;
  world.bag = 30;
  const habitat = world.habitats.find((h) => h.mountType === 'lion')!;
  world.player.x = habitat.x;
  const target = findTarget(world, 'habitat:lion');
  check('赤炎狻猊契约目标存在', !!target && target.cost === 8 && target.marrowCost === 2);
  if (target) {
    for (let i = 0; i < 8; i++) feedTarget(world, 'habitat:lion', bus);
  }
  check('契约成功并 Auto 骑乘', world.player.unlockedMounts.includes('lion') && world.player.mountType === 'lion');
  check('坐骑极速 265', mountSpec('lion').speedPxS === 265);
  check('扣除 2 灵髓', world.player.marrow === 0 && world.stats.marrowSpent === 2);

  const stable = findTarget(world, 'stable');
  check('灵兽栏可切换', !!stable && stable.enabled === true);
  if (stable) feedTarget(world, 'stable', bus);
  check('切换回青风灵鹿', world.player.mountType === 'deer', world.player.mountType);
  check('切换不消耗灵石/灵髓', world.bag === 22 && world.player.marrow === 0);
}

function testVeins(): void {
  console.log('\nV03-VEIN · 灵脉激活 / 周天共鸣 / 传送');
  const world = baseWorld();
  const bus = new EventBus();
  const vein = world.spiritVeins.find((v) => v.id === 'vein_west_1')!;
  // 未清树时不可激活
  world.player.x = vein.x;
  let target = findTarget(world, 'vein:vein_west_1');
  check('未清树/无墙时阵眼不可建', !!target && target.enabled === false, target?.reason ?? '');
  // 清树 + 立墙
  for (const tree of world.trees) {
    if (Math.abs(tree.x - vein.x) < 140) tree.chopped = true;
  }
  setupWall(world, 'wall_west_1', 1);
  target = findTarget(world, 'vein:vein_west_1');
  check('清树并立墙后可布阵', !!target && target.enabled === true);
  world.bag = 20;
  if (target) {
    for (let i = 0; i < 8; i++) feedTarget(world, 'vein:vein_west_1', bus);
  }
  check('投入 8 灵石后进入施工', vein.state === 'building', vein.state);
  const b1 = makeDisciple(world, 'builder', vein.x);
  b1.state = 'build';
  b1.targetId = `vein:${vein.id}`;
  const b2 = makeDisciple(world, 'builder', vein.x + 10);
  b2.state = 'build';
  b2.targetId = `vein:${vein.id}`;
  run(world, bus, 7);
  check('阵修施工后灵眼激活', vein.state === 'active', vein.state);
  check('激活计数 +1', activeVeinCount(world) === 1);

  debugActivateVein(world, 'vein_east_1');
  debugActivateVein(world, 'vein_west_2');
  check('三处激活解锁大周天', hasGreatCirculation(world) === true);
  world.player.x = vein.x;
  world.bag = 5;
  const before = world.player.x;
  const ok = tryTeleport(world, bus);
  check('大周天传送成功且扣 1 灵石', ok && world.player.x !== before && world.bag === 4);
}

function testHermits(): void {
  console.log('\nV03-HERMIT · 隐士迎请与建筑改造');
  const world = baseWorld();
  const bus = new EventBus();
  world.player.marrow = 2;
  const hut = world.hermits.find((h) => h.kind === 'array_master')!;
  world.player.x = hut.hutX;
  const recruit = findTarget(world, `hermit:${hut.id}`);
  check('隐士迎请需 2 灵髓', !!recruit && recruit.marrowCost === 2);
  if (recruit) feedTarget(world, `hermit:${hut.id}`, bus);
  check('隐士上马随行', world.player.carryingHermitId === hut.id && hut.state === 'riding');
  check('扣除 2 灵髓', world.player.marrow === 0);

  const tower = getStructure(world, 'tower_west_1')!;
  tower.level = 3;
  tower.buildTime = 0;
  world.player.x = tower.x;
  world.bag = 20;
  const transform = findTarget(world, 'tower_west_1');
  check('满级剑塔出现改造目标', !!transform && transform.action === 'hermit_transform');
  if (transform) {
    for (let i = 0; i < 10; i++) feedTarget(world, 'tower_west_1', bus);
  }
  check('改造为引雷八卦塔', tower.variant === 'thunder', tower.variant);
  check('隐士归位改造建筑', hut.state === 'assigned' && hut.assignedBuildingId === tower.id);

  // 引雷塔自动攻击
  const e = makeEnemy(world, 'masked', tower.x + 200);
  e.hp = 100;
  const hp0 = e.hp;
  run(world, bus, 3);
  check('引雷塔自动劈击魔物', e.hp < hp0 || e.gone, `hp=${e.hp}/${hp0}`);

  // 丹器隐士 → 聚灵丹炉
  const alchemist = world.hermits.find((h) => h.kind === 'alchemist')!;
  world.player.marrow = 2;
  alchemist.state = 'hut';
  world.player.x = alchemist.hutX;
  const r2 = findTarget(world, `hermit:${alchemist.id}`);
  if (r2) feedTarget(world, `hermit:${alchemist.id}`, bus);
  const farm = getStructure(world, 'farm_slot_west')!;
  farm.level = 2;
  farm.buildTime = 0;
  world.player.x = farm.x;
  world.bag = 20;
  const tf = findTarget(world, 'farm_slot_west');
  if (tf) {
    for (let i = 0; i < 10; i++) feedTarget(world, 'farm_slot_west', bus);
  }
  check('改造为聚灵丹炉', farm.variant === 'cauldron', farm.variant);
  spawnPillsForCauldrons(world, bus);
  check('每日炼制 2 枚护体灵丹', world.pills.length === 2, `pills=${world.pills.length}`);
  const knight = makeDisciple(world, 'knight', farm.x);
  run(world, bus, 1);
  check('护体灵丹被前线弟子拾取', knight.pillBuff === true && world.pills.length < 2);
}

function testGoldenTribulation(): void {
  console.log('\nV03-TRIB · 主动金丹雷劫');
  const world = baseWorld();
  const bus = new EventBus();
  world.time.day = 12;
  world.time.phase = 'day';
  world.time.phaseTime = 40;
  world.bag = 20;
  setupWall(world, 'wall_west_1', 2);
  setupWall(world, 'wall_east_1', 2);
  const tower = getStructure(world, 'tower_west_1')!;
  tower.level = 3;
  tower.variant = 'thunder';
  tower.buildTime = 0;
  const wall = getStructure(world, 'wall_west_1')!;
  wall.talisman = true;
  getStructure(world, 'wall_east_1')!.talisman = true;
  for (let i = 0; i < 4; i++) makeDisciple(world, 'archer', -180 + i * 80);
  makeDisciple(world, 'knight', 0);
  world.player.x = 0;
  world.player.invuln = 9999;
  check('满足金丹雷劫开启条件', canStartGoldenTribulation(world) === true);
  const started = startGoldenTribulation(world, bus);
  check('雷劫开启且持续 30s', started && world.tribulation.active && world.tribulation.total === 30);
  check('劫潮立即涌出魔物', world.enemies.length > 0, `enemies=${world.enemies.length}`);
  run(world, bus, 31);
  check('雷劫结束', world.tribulation.active === false);
  check('金丹道统永久解锁', world.daoFoundation === true);
  check('完成层级含 tier2', world.tribulation.completedTiers.includes(2));
  check('天雷被雷塔/金符导引', world.tribulation.redirected > 0, `redirected=${world.tribulation.redirected}`);
  check('获得极品灵髓奖励', world.stats.marrowCollected >= 1, `marrow=${world.stats.marrowCollected}`);
}

function testTribulationNoDefense(): void {
  console.log('\nV03-TRIB2 · 无雷塔/金符时天雷轰墙');
  const world = baseWorld();
  const bus = new EventBus();
  world.time.day = 12;
  world.time.phase = 'day';
  world.time.phaseTime = 40;
  setupWall(world, 'wall_west_1', 2);
  setupWall(world, 'wall_east_1', 2);
  world.player.x = 0;
  world.player.invuln = 9999;
  const wall = getStructure(world, 'wall_west_1')!;
  const hp0 = wall.hp;
  startTribulation(world, bus);
  run(world, bus, 16);
  check('筑基雷劫 15s 结束', world.tribulation.active === false);
  const started = startGoldenTribulation(world, bus);
  run(world, bus, 7);
  check('金丹雷劫轰击最外层阵墙', started && world.tribulation.wallHits > 0, `hits=${world.tribulation.wallHits}`);
  const totalHp = getStructure(world, 'wall_west_1')!.hp + getStructure(world, 'wall_east_1')!.hp;
  check('阵墙耐久下降', totalHp < hp0 * 2 || wall.hp < hp0, `hp=${wall.hp}/${hp0}`);
}

function testEnemies(): void {
  console.log('\nV03-ENEMY · 噬灵魔母 / 镇狱魔将');
  const world = baseWorld();
  const bus = new EventBus();
  world.time.phase = 'night';
  world.time.phaseTime = 170;
  world.time.light = 0.1;
  const greed0 = world.enemies.filter((e) => e.type === 'greedling').length;
  const breeder = makeEnemy(world, 'breeder', 600);
  breeder.fromX = 900;
  run(world, bus, 8);
  const greed1 = world.enemies.filter((e) => e.type === 'greedling').length;
  check('噬灵魔母每 7s 产 2 只小妖', greed1 - greed0 >= 2, `greed=${greed0}->${greed1}`);

  const crusher = makeEnemy(world, 'crusher', 600);
  const hp = crusher.hp;
  damageEnemy(world, crusher, 100, bus, 'projectile');
  const afterArrow = crusher.hp;
  damageEnemy(world, crusher, 100, bus, 'lightning');
  const afterThunder = crusher.hp;
  check('镇狱魔将远程减伤 40%', Math.round(hp - afterArrow) === 60, `dmg=${hp - afterArrow}`);
  check('雷属性无视护甲', Math.round(afterArrow - afterThunder) === 100, `dmg=${afterArrow - afterThunder}`);

  // 冲锋撞墙
  const world2 = baseWorld();
  const bus2 = new EventBus();
  world2.time.phase = 'night';
  world2.time.phaseTime = 170;
  world2.time.light = 0.1;
  setupWall(world2, 'wall_west_1', 2);
  const wall = getStructure(world2, 'wall_west_1')!;
  const wallHp = wall.hp;
  const cr = makeEnemy(world2, 'crusher', wall.x - 220);
  cr.fromX = -600;
  run(world2, bus2, 12);
  check('镇狱魔将冲锋撞墙', wall.hp < wallHp, `wall=${wall.hp}/${wallHp}`);
}

function testSiege(): void {
  console.log('\nV03-SIEGE · 破阵弩车');
  const world = baseWorld();
  const bus = new EventBus();
  world.time.phase = 'night';
  world.time.phaseTime = 170;
  world.time.light = 0.1;
  setupWall(world, 'wall_west_1', 2);
  const unit = debugDeploySiege(world, -1);
  const builder = makeDisciple(world, 'builder', unit.x);
  builder.taskKey = `siege:${unit.id}`;
  builder.state = 'push';
  const target = makeEnemy(world, 'greedling', unit.x + 200);
  target.hp = 500;
  target.maxHp = 500;
  target.fromX = unit.x + 400;
  const hp0 = target.hp;
  run(world, bus, 4);
  check('阵修推车使弩车前移', unit.x !== unit.targetX || unit.crew > 0, `crew=${unit.crew}`);
  check('弩车发射重箭', world.stats.siegeShots > 0, `shots=${world.stats.siegeShots}`);
  check('重箭命中造成伤害', target.hp < hp0 || target.gone, `hp=${target.hp}`);
}

function testInherit(): void {
  console.log('\nV03-INHERIT · 传承保留灵髓 / 坐骑 / 灵脉');
  const old = baseWorld();
  old.vault.marrow = 3;
  old.player.marrow = 2;
  old.player.unlockedMounts = ['deer', 'lion'];
  old.player.mountType = 'lion';
  old.daoFoundation = true;
  old.tribulation.completedTiers = [1, 2];
  old.spiritVeins[0]!.state = 'active';
  const next = inheritWorld(old);
  check('传承保留藏宝阁灵髓', next.vault.marrow === 3);
  check('传承保留坐骑解锁', next.player.unlockedMounts.includes('lion') && next.player.mountType === 'lion');
  check('传承保留金丹道统', next.daoFoundation === true);
  check('传承保留已激活灵脉', next.spiritVeins[0]!.state === 'active');
}

// ────────────────────────── AI 掌门 ──────────────────────────

interface CaptainState {
  think: number;
  throwTimer: number;
  lastGoal: string;
  goalAge: number;
}

function newCaptain(): CaptainState {
  return { think: 0, throwTimer: 0, lastGoal: '', goalAge: 0 };
}

function bagTotal(world: World): number {
  return world.bag + world.bank;
}

function targetFor(world: World, id: string) {
  return findTarget(world, id);
}

function feedAt(world: World, bus: EventBus, id: string, max = 3): 'done' | 'fed' | 'none' {
  const t = targetFor(world, id);
  if (!t || !t.enabled) return 'none';
  world.player.x = t.x;
  let result: 'done' | 'fed' | 'none' = 'none';
  for (let i = 0; i < max; i++) {
    const r = feedTarget(world, id, bus);
    if (r === 'none') break;
    result = r;
    if (r === 'done') break;
  }
  return result;
}

function throwCoinAtVagrant(world: World, bus: EventBus): boolean {
  const vagrant = world.disciples.find((d) => !d.gone && d.role === 'vagrant');
  if (!vagrant || world.bag <= 0) return false;
  world.bag -= 1;
  world.stats.coinsSpent += 1;
  const coin = spawnCoin(world, vagrant.x, VIEW.groundY - 4, 1, false);
  coin.pickupDelay = 0;
  coin.settled = true;
  bus.sfx('coinDropped', vagrant.x);
  return true;
}

function nearestCoin(world: World, maxDist = 2400) {
  let best: World['coins'][number] | null = null;
  let bestDist = maxDist;
  for (const c of world.coins) {
    if (c.heldBy !== null || !c.settled) continue;
    const dist = Math.abs(c.x - world.player.x);
    if (dist < bestDist) {
      best = c;
      bestDist = dist;
    }
  }
  return best;
}

function countRole(world: World, role: string): number {
  return world.disciples.filter((d) => !d.gone && d.role === role).length;
}

function hallLevelOf(world: World): number {
  return world.structures.find((s) => s.kind === 'hall')?.level ?? 0;
}

function defenseReady(world: World): boolean {
  return (
    (getStructure(world, 'wall_west_1')?.level ?? 0) >= 1 &&
    (getStructure(world, 'wall_east_1')?.level ?? 0) >= 1 &&
    (getStructure(world, 'tower_west_1')?.level ?? 0) >= 1 &&
    (getStructure(world, 'tower_east_1')?.level ?? 0) >= 1
  );
}

/**
 * 标准稳健型 AI：
 * 亮坛 → 开箱 → 点化 → 双墙双塔 → 主殿2 → 墙体升级/金符 → 灵田 → 主殿3 →
 * 御剑/护法 → 三级防线 → 灵舟 → 金丹雷劫 → 灵脉 → 启航。
 * 只使用游戏内真实资源与指令，不凭空补灵石；玩家位置视为「熟练玩家」可快速巡山。
 */
function runCaptain(world: World, bus: EventBus, captain: CaptainState): void {
  if (world.status !== 'playing') return;
  captain.throwTimer += DT;
  captain.think += DT;
  if (captain.think < 0.2) return;
  const decisionDt = captain.think;
  captain.think = 0;

  // 金丹雷劫期间固守山门
  if (world.tribulation.active && world.tribulation.tier === 2) {
    world.player.x = 0;
    return;
  }

  // 黄昏/夜间固守山门
  if (world.time.phase === 'night' || world.time.phase === 'dusk') {
    world.player.x = 0;
    world.player.sprintLocked = false;
    return;
  }

  // 0) 袋中不足时优先开启灵石宝箱
  if (world.bag < 8) {
    const chest = world.structures.find(
      (s) => s.kind === 'chest' && s.variant !== 'marrow' && !s.active && s.stock > 0,
    );
    if (chest) {
      world.player.x = chest.x;
      return;
    }
  }

  // 1) 捡灵石：前期开箱后可跨图回收，中后期只捡附近，避免高估收入
  if (world.bag < world.bagCap) {
    const coin = nearestCoin(world, world.bag < 8 ? 3600 : 460);
    if (coin) {
      world.player.x = coin.x;
      return;
    }
  }

  // 1.5) 囊中羞涩：回山门等弟子交货与火坛余烬，而不是站在买不起的槽位前空等
  if (world.bag < 3) {
    world.player.x = 0;
    return;
  }

  const hall = world.structures.find((s) => s.kind === 'hall')!;
  const wallW = getStructure(world, 'wall_west_1')!;
  const wallE = getStructure(world, 'wall_east_1')!;
  const towerW = getStructure(world, 'tower_west_1')!;
  const towerE = getStructure(world, 'tower_east_1')!;
  const farm = getStructure(world, 'farm_slot_west')!;
  const archers = countRole(world, 'archer');
  const builders = countRole(world, 'builder');
  const knights = countRole(world, 'knight');
  const farmers = countRole(world, 'farmer');
  const peasants = countRole(world, 'peasant');
  const pendingHoes = world.tools.filter((t) => t.kind === 'hoe').length;
  const pendingSwords = world.tools.filter((t) => t.kind === 'sword').length;
  const pendingHammers = world.tools.filter((t) => t.kind === 'hammer').length;

  const goal = (id: string, max = 3): boolean => {
    captain.lastGoal = id;
    captain.goalAge += decisionDt;
    const r = feedAt(world, bus, id, max);
    if (r === 'done') captain.lastGoal = '';
    return r !== 'none';
  };

  // 2.0) 启航储蓄：Day16 后一旦船已就绪，停止重建/升级，优先攒 4/12 灵石
  if (world.time.day >= 16) {
    const bank = world.structures.find((s) => s.shop === 'bank');
    const topUpFromBank = (need: number): boolean => {
      if (world.bag >= need) return false;
      if (world.bag > 0 && world.bank > 0 && bank) {
        // 存入至袋空，聚宝堂会自动取用 20 灵石（净取款，避免干等）
        world.player.x = bank.x;
        goal('bank', 1);
        return true;
      }
      return false;
    };
    if (world.boat.atDock && !world.boat.activated) {
      if (world.bag >= 12) goal('cloud_dock');
      else if (!topUpFromBank(12)) world.player.x = 0;
      return;
    }
    if (world.boat.built && !world.boat.pushed) {
      if (world.bag >= 4) goal('boat');
      else if (!topUpFromBank(4)) world.player.x = 0;
      return;
    }
  }

  // 2) 火坛与主殿
  if (!world.hallLit) {
    goal(hall.id);
    return;
  }
  if (hall.level < 1) {
    goal(hall.id);
    return;
  }

  // 3) 点化散修：保证至少 2 名外门，缺阵修/御剑时补人
  if (
    captain.throwTimer >= 0.7 &&
    world.bag >= 1 &&
    countRole(world, 'vagrant') > 0 &&
    (peasants + archers + builders + farmers + knights < 2 ||
      builders === 0 ||
      archers < 2 ||
      (farmers < 2 && hall.level >= 2 && farm.level >= 1))
  ) {
    throwCoinAtVagrant(world, bus);
    captain.throwTimer = 0;
    return;
  }

  // 4) 基础防线：先墙后塔
  if (wallW.level < 1) {
    goal('wall_west_1');
    return;
  }
  if (wallE.level < 1) {
    goal('wall_east_1');
    return;
  }
  if (towerW.level < 1) {
    goal('tower_west_1');
    return;
  }
  if (towerE.level < 1) {
    goal('tower_east_1');
    return;
  }

  // 5) 阵修 / 御剑兜底（工具随机分配时补齐）
  if (builders === 0 && peasants > 0 && pendingHammers === 0 && world.bag >= 3) {
    goal('shop_hammer', 1);
    return;
  }
  if (archers === 0 && peasants > 0 && pendingSwords === 0 && world.bag >= 2) {
    goal('shop_sword', 1);
    return;
  }

  // 6) 主殿 2
  if (hall.level < 2) {
    goal(hall.id);
    return;
  }

  // 7) 首血月前：青石墙 + 金符（Day 5 关键）
  if (wallW.level < 2) {
    goal('wall_west_1');
    return;
  }
  if (wallE.level < 2) {
    goal('wall_east_1');
    return;
  }
  if (!wallW.talisman && wallW.hp >= wallW.maxHp && world.bag >= 3) {
    goal('wall_west_1');
    return;
  }
  if (!wallE.talisman && wallE.hp >= wallE.maxHp && world.bag >= 3) {
    goal('wall_east_1');
    return;
  }

  // 8) 灵田与灵植
  if (farm.level < 1) {
    goal('farm_slot_west');
    return;
  }
  if (farmers + pendingHoes < 2 && peasants > 0 && world.bag >= 4) {
    goal('shop_hoe', 1);
    return;
  }

  // 9) 主殿 3
  if (hall.level < 3) {
    goal(hall.id);
    return;
  }

  // 10) 御剑与金丹护法
  if (archers + pendingSwords < 4) {
    if (peasants > 0 && world.bag >= 2) {
      goal('shop_sword', 1);
      return;
    }
    if (countRole(world, 'vagrant') > 0 && world.bag >= 1) {
      throwCoinAtVagrant(world, bus);
      return;
    }
  }
  if (knights < 1 && world.bag >= 6) {
    goal('shop_knight');
    return;
  }
  if (archers + pendingSwords < 6) {
    if (peasants > 0 && world.bag >= 2) {
      goal('shop_sword', 1);
      return;
    }
    if (countRole(world, 'vagrant') > 0 && world.bag >= 1) {
      throwCoinAtVagrant(world, bus);
      return;
    }
  }

  // 11) 云游散商：每日 2 换 8
  if (world.time.day >= 2 && world.bag >= 2 && world.merchantUsedDay !== world.time.day) {
    const merchant = world.structures.find((s) => s.kind === 'merchant' && s.active && s.timer <= 0);
    if (merchant && goal(merchant.id, 2)) return;
  }

  // 12) 灵舟：先造龙骨/船板（Day 10 后），优先于三级防线
  if (!world.boat.keel && world.time.day >= 10 && world.bag >= 12) {
    goal('boat');
    return;
  }
  if (world.boat.keel && !world.boat.built && world.boat.plankCoins < 26 && world.time.day >= 10 && world.bag >= 1) {
    goal('boat');
    return;
  }

  // 13) 金丹雷劫：Day 14 后带金符开劫
  if (
    !world.daoFoundation &&
    world.time.day >= 14 &&
    world.bag >= 12 &&
    (wallW.talisman || wallE.talisman)
  ) {
    goal(hall.id);
    return;
  }

  // 14) 灵脉：能建则建（8 灵石），提供中后期消耗与成长
  if (world.bag >= 8) {
    const veinTarget = collectInteractTargets(world).find(
      (t) => t.action === 'vein_activate' && t.enabled,
    );
    if (veinTarget) {
      world.player.x = veinTarget.x;
      goal(veinTarget.id, 2);
      return;
    }
  }

  // 15) 出征东侧魔隙
  if (!getStructure(world, 'portal_east_1')!.destroyed) {
    if (knights >= 1 && archers >= 3 && world.bag >= 4) {
      goal('banner_east', 1);
      return;
    }
  }
  if (getStructure(world, 'portal_east_1')!.destroyed && !getStructure(world, 'portal_dock_east')!.destroyed) {
    if (knights >= 1 && archers >= 3 && world.bag >= 4) {
      goal('banner_east', 1);
      return;
    }
  }

  // 15.2) 剑道碑：6 灵石换 3 天御剑增益（可重复的中期消耗口）
  if (world.time.day >= 8 && world.bag >= 6) {
    const shrine = world.structures.find((s) => s.kind === 'shrine' && !s.active);
    if (shrine) {
      world.player.x = shrine.x;
      goal(shrine.id, 2);
      return;
    }
  }

  // 15.5) 中期灵石消耗口：船已就绪且未到启航日，升级三级防线吸收盈余
  if (world.boat.built && world.time.day < 16) {
    if (farm.level === 1) {
      goal('farm_slot_west');
      return;
    }
    if (wallW.level > 0 && wallW.level < 3) {
      goal('wall_west_1');
      return;
    }
    if (wallE.level > 0 && wallE.level < 3) {
      goal('wall_east_1');
      return;
    }
    if (towerW.level < 3) {
      goal('tower_west_1');
      return;
    }
    if (towerE.level < 3) {
      goal('tower_east_1');
      return;
    }
  }

  // 16) 推舟 / 启航（Day 16+；为启航攒够 12 灵石，暂停其他消费）
  if (world.boat.built && !world.boat.pushed) {
    if (world.time.day >= 16) {
      if (world.bag >= 4) {
        goal('boat');
      } else {
        world.player.x = 0;
      }
      return;
    }
  }
  if (world.boat.atDock && !world.boat.activated) {
    if (world.time.day >= 16 && world.bag >= 12) {
      goal('cloud_dock');
    } else {
      world.player.x = 0;
    }
    return;
  }

  // 17) 三级防线：仅在启航前无法推进时作为余钱消耗
  if (world.time.day >= 20 && !world.boat.built) {
    if (wallW.level > 0 && wallW.level < 3) {
      goal('wall_west_1');
      return;
    }
    if (wallE.level > 0 && wallE.level < 3) {
      goal('wall_east_1');
      return;
    }
    if (towerW.level < 3) {
      goal('tower_west_1');
      return;
    }
    if (towerE.level < 3) {
      goal('tower_east_1');
      return;
    }
  }

  // 18) 余钱存入聚宝堂，避免袋满浪费
  if (world.bank < 60 && world.bag >= world.bagCap - 2 && world.hallLevel >= 2) {
    goal('bank');
    return;
  }

  // 19) 袋空且有存款：回聚宝堂取石
  if (world.bag === 0 && world.bank > 0) {
    const bank = world.structures.find((s) => s.shop === 'bank');
    if (bank) {
      world.player.x = bank.x;
      return;
    }
  }

  // 20) 无事：回山门待命
  world.player.x = 0;
}

interface StandardResult {
  seed: number;
  victoryDay: number | null;
  defeatDay: number | null;
  day5Alive: boolean;
  day15Net: number;
  day: number;
}

function runStandard(seed: number): StandardResult {
  seedMath(seed);
  const world = createWorld(seed);
  const bus = new EventBus();
  const captain = newCaptain();
  world.bag = 8;
  world.player.x = 0;
  let victoryDay: number | null = null;
  let defeatDay: number | null = null;
  let day5Alive = false;
  let day15Net = 0;
  let lastDay = 0;
  let traceAt = 0;
  const trace = process.argv.includes('--trace') && seed === 1;
  const maxSteps = Math.floor((30 * 240) / DT);
  for (let i = 0; i < maxSteps; i++) {
    runCaptain(world, bus, captain);
    step(world, bus);
    if (trace && world.elapsed >= traceAt) {
      traceAt += 20;
      console.log(
        `    [trace] t=${world.elapsed.toFixed(0)}s D${world.time.day} ${world.time.phase} ` +
          `袋=${world.bag} 坛=${world.hallLit ? '燃' : '灭'} 殿=${hallLevelOf(world)} ` +
          `散=${countRole(world, 'vagrant')} 杂=${countRole(world, 'peasant')} 阵=${countRole(world, 'builder')} 弓=${countRole(world, 'archer')} ` +
          `墙W=${getStructure(world, 'wall_west_1')?.level}/${getStructure(world, 'wall_west_1')?.buildTime.toFixed(1)} ` +
          `工具=${world.tools.length} 目标=${captain.lastGoal} px=${world.player.x.toFixed(0)} ` +
          `箱=${world.structures.filter((s) => s.kind === 'chest').map((s) => `${s.id}:${s.variant}:${s.active ? '开' : '闭'}:${s.stock}`).join(',')}`,
      );
    }
    if (world.time.day !== lastDay) {
      lastDay = world.time.day;
      if (lastDay === 6) day5Alive = world.status !== 'defeat';
      if (lastDay === 15) day15Net = bagTotal(world);
    }
    if (world.status === 'victory') {
      victoryDay = world.time.day;
      break;
    }
    if (world.status === 'defeat') {
      defeatDay = world.time.day;
      const wallW = getStructure(world, 'wall_west_1');
      const wallE = getStructure(world, 'wall_east_1');
      console.log(
        `    seed ${seed} 战败诊断：D${world.time.day} ${world.time.phase} ` +
          `冠=${world.player.crown ? '在' : '失'} 袋=${world.bag} ` +
          `墙=${wallW?.level}/${Math.round(wallW?.hp ?? 0)}·${wallE?.level}/${Math.round(wallE?.hp ?? 0)} ` +
          `弓=${countRole(world, 'archer')} 阵=${countRole(world, 'builder')} 魔=${world.enemies.filter((e) => !e.gone).length}`,
      );
      break;
    }
  }
  if (process.argv.includes('--trace')) {
    const boat = world.boat;
    console.log(
      `    [end] D${world.time.day} ${world.status} 袋=${world.bag} 库=${world.bank} ` +
        `殿=${hallLevelOf(world)} 弓=${countRole(world, 'archer')} 护=${countRole(world, 'knight')} 阵=${countRole(world, 'builder')} 植=${countRole(world, 'farmer')} ` +
        `墙=${getStructure(world, 'wall_west_1')?.level}/${getStructure(world, 'wall_east_1')?.level} ` +
        `舟=${boat.keel ? '骨' : '骸'}${boat.built ? '成' : ''}${boat.pushed ? '推' : ''}${boat.atDock ? '渡' : ''}${boat.activated ? '启' : ''} 板=${boat.plankCoins} ` +
        `隘=${requiredPortalState(world)} 队=${world.squads.length} 灵脉=${activeVeinCount(world)} 道统=${world.daoFoundation ? 1 : 0}`,
    );
  }
  return { seed, victoryDay, defeatDay, day5Alive, day15Net, day: world.time.day };
}

function requiredPortalState(world: World): string {
  return ['portal_east_1', 'portal_dock_east']
    .map((id) => (getStructure(world, id)?.destroyed ? '毁' : '存'))
    .join('');
}
function runWinter(seed: number): boolean {
  seedMath(seed + 500);
  const world = createWorld(seed);
  const bus = new EventBus();
  world.time.day = 36;
  world.time.season = 'winter';
  world.time.seasonDay = 12;
  world.time.phase = 'day';
  world.time.phaseTime = 30;
  world.time.light = 1;
  const hall = getStructure(world, 'sect_hall')!;
  hall.level = 3;
  world.hallLevel = 3;
  world.hallLit = true;
  world.bag = 60;
  world.bank = 100;
  world.daoFoundation = true;
  for (const id of ['wall_west_1', 'wall_west_2', 'wall_east_1', 'wall_east_2']) {
    setupWall(world, id, 3);
  }
  for (const id of ['tower_west_1', 'tower_west_2', 'tower_east_1', 'tower_east_2']) {
    const t = getStructure(world, id)!;
    t.level = 3;
    t.buildTime = 0;
    t.variant = 'thunder';
  }
  for (let i = 0; i < 10; i++) makeDisciple(world, 'archer', -300 + i * 60);
  for (let i = 0; i < 4; i++) makeDisciple(world, 'builder', -120 + i * 60);
  for (let i = 0; i < 2; i++) makeDisciple(world, 'knight', -30 + i * 60);
  for (let i = 0; i < 2; i++) makeDisciple(world, 'farmer', -100 + i * 40);
  world.player.x = 0;
  const captain = newCaptain();
  // 12 天冬季
  const maxSteps = Math.floor((12 * 240) / DT);
  for (let i = 0; i < maxSteps; i++) {
    runCaptain(world, bus, captain);
    step(world, bus);
    if (world.status !== 'playing') break;
  }
  return world.status !== 'defeat';
}

const TRIB_TRIAL_DAY = Number(process.env.TRIB_DAY ?? 16);
const TRIB_TRIAL_WITH_TOWER = process.env.TRIB_TOWER !== '0';
const TRIB_TRIAL_ARCHERS = Number(process.env.TRIB_ARCHERS ?? 5);
const TRIB_TRIAL_KNIGHTS = Number(process.env.TRIB_KNIGHTS ?? 1);
const TRIB_TRIAL_TALISMANS = Number(process.env.TRIB_TALISMANS ?? 2);

function runTribulationTrial(seed: number): boolean {
  seedMath(seed + 1000);
  const world = baseWorld(seed);
  const bus = new EventBus();
  world.time.day = TRIB_TRIAL_DAY;
  world.time.phase = 'day';
  world.time.phaseTime = 40;
  world.bag = 20;
  setupWall(world, 'wall_west_1', 2);
  setupWall(world, 'wall_east_1', 2);
  if (TRIB_TRIAL_WITH_TOWER) {
    const tower = getStructure(world, 'tower_west_1')!;
    tower.level = 3;
    tower.variant = 'thunder';
    tower.buildTime = 0;
  }
  const walls = ['wall_west_1', 'wall_east_1'];
  for (let i = 0; i < TRIB_TRIAL_TALISMANS && i < walls.length; i++) {
    world.structures.find((s) => s.id === walls[i])!.talisman = true;
  }
  for (let i = 0; i < TRIB_TRIAL_ARCHERS; i++) makeDisciple(world, 'archer', -300 + i * 70);
  for (let i = 0; i < TRIB_TRIAL_KNIGHTS; i++) makeDisciple(world, 'knight', -20 + i * 40);
  for (let i = 0; i < 2; i++) makeDisciple(world, 'builder', -100 + i * 60);
  world.player.x = 0;
  startGoldenTribulation(world, bus);
  for (let i = 0; i < Math.floor(31 / DT); i++) {
    step(world, bus);
    if (world.status !== 'playing') return false;
  }
  return world.daoFoundation;
}

// ────────────────────────── 主流程 ──────────────────────────

function main(): void {
  console.log('════════ 《灵脉双尊》v0.3 无头验收 ════════\n');
  testMarrow();
  testMounts();
  testVeins();
  testHermits();
  testGoldenTribulation();
  testTribulationNoDefense();
  testEnemies();
  testSiege();
  testInherit();

  console.log('\n════════ 五项平衡 KPI · 20 种子 ════════');
  const seeds = Array.from({ length: SEED_COUNT }, (_, i) => i + 1);
  const onlyStandard = process.argv.find((a) => a.startsWith('--only-standard='));
  if (onlyStandard) {
    const list = onlyStandard
      .slice('--only-standard='.length)
      .split(',')
      .map((x) => Number(x))
      .filter((x) => Number.isFinite(x) && x > 0);
    for (const seed of list) {
      const r = runStandard(seed);
      console.log(
        `  seed ${seed} · D${r.day} · ${r.victoryDay ? `通关 D${r.victoryDay}` : r.defeatDay ? `战败 D${r.defeatDay}` : '未决'} · D15 净石 ${r.day15Net}`,
      );
    }
    return;
  }
  if (process.argv.includes('--trib-only')) {
    const trials = seeds.map(runTribulationTrial);
    const rate = trials.filter(Boolean).length / trials.length;
    console.log(`  金丹雷劫成功率 ${(rate * 100).toFixed(0)}%（D${TRIB_TRIAL_DAY} · 雷塔=${TRIB_TRIAL_WITH_TOWER}）`);
    return;
  }
  const results: StandardResult[] = [];
  for (const seed of seeds) {
    const r = runStandard(seed);
    results.push(r);
    console.log(
      `  seed ${String(seed).padStart(2)} · 日${String(r.day).padStart(2)} · ${r.victoryDay ? `通关 D${r.victoryDay}` : r.defeatDay ? `战败 D${r.defeatDay}` : '未决'} · D15 净石 ${r.day15Net}`,
    );
  }

  const alive5 = results.filter((r) => r.day5Alive).length;
  const wins = results.filter((r) => r.victoryDay !== null);
  const winDays = wins.map((r) => r.victoryDay!) as number[];
  const avgWin = winDays.length > 0 ? winDays.reduce((a, b) => a + b, 0) / winDays.length : 0;
  const winInBand = wins.filter((r) => r.victoryDay! >= 16 && r.victoryDay! <= 24).length;
  const net15 = results.map((r) => r.day15Net);
  const avgNet = net15.reduce((a, b) => a + b, 0) / net15.length;
  const inBand = net15.filter((n) => n >= 15 && n <= 45).length / net15.length;

  console.log('\n—— 结果 ——');
  console.log(`  Day5 存活 ${alive5}/${results.length}`);
  console.log(
    `  通关 ${wins.length}/${results.length} · D16–24 ${winInBand}/${results.length} · 平均 Day ${avgWin.toFixed(1)} · 区间 [${Math.min(...winDays, 99)}, ${Math.max(...winDays, 0)}]`,
  );
  console.log(`  Day15 净石 均值 ${avgNet.toFixed(1)} · 15–45 区间占比 ${(inBand * 100).toFixed(0)}%`);

  const tribTrials = seeds.slice(0, SEED_COUNT).map(runTribulationTrial);
  const tribRate = tribTrials.filter(Boolean).length / tribTrials.length;
  const winterTrials = seeds.slice(0, SEED_COUNT).map(runWinter);
  const winterRate = winterTrials.filter(Boolean).length / winterTrials.length;
  console.log(`  金丹雷劫成功率 ${(tribRate * 100).toFixed(0)}%（${tribTrials.length} 次）`);
  console.log(`  冬季留守存活率 ${(winterRate * 100).toFixed(0)}%（${winterTrials.length} 次）`);

  console.log('\n—— KPI 判定 ——');
  check('KPI1 Day5 首血月存活率 ≥90%', alive5 / results.length >= 0.9, `${((alive5 / results.length) * 100).toFixed(0)}%`);
  check('KPI2 金丹雷劫成功率 70%–85%', tribRate >= 0.7 && tribRate <= 0.85, `${(tribRate * 100).toFixed(0)}%`);
  check('KPI3 Day15 灵石净结余均值 15–45', avgNet >= 15 && avgNet <= 45, `${avgNet.toFixed(1)}`);
  check(
    'KPI4 标准 AI 通关 Day 16–24',
    winInBand / results.length >= 0.8 && avgWin >= 16 && avgWin <= 24,
    `D16–24 占比 ${((winInBand / results.length) * 100).toFixed(0)}% · 通关率 ${((wins.length / results.length) * 100).toFixed(0)}% · 均值 ${avgWin.toFixed(1)}`,
  );
  check('KPI5 冬季留守存活率 ≥75%', winterRate >= 0.75, `${(winterRate * 100).toFixed(0)}%`);

  console.log(`\n合计：通过 ${passed} · 失败 ${failed}`);
  if (failed > 0) process.exitCode = 1;
}

main();
