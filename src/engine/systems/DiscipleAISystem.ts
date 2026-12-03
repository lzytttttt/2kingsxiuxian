import { DISCIPLE, FARM, SIEGE, VEIN, VIEW } from '../../config/balance';
import { TUNING } from '../../config/tuning';
import type { EventBus } from '../EventBus';
import type { Disciple, Structure, ToolItem, World } from '../types';
import {
  activeVeinCount,
  builtWalls,
  getStructure,
  makeWildlife,
  nearestEnemy,
  nearestEnemyAny,
  spawnCoin,
  spawnVfx,
  towerCapacity,
} from '../WorldState';
import { chopTree, damageStructure } from './BuildingSystem';
import { damageEnemy, fireSword, hitDisciple } from './CombatCore';

const HALL_X = 0;

// ────────────────────────────── 通用工具 ──────────────────────────────

function moveTo(d: Disciple, x: number, speed: number, dt: number, stop = 3): boolean {
  const dx = x - d.x;
  if (Math.abs(dx) <= stop) {
    d.vx = 0;
    return true;
  }
  d.facing = dx > 0 ? 1 : -1;
  const step = Math.min(Math.abs(dx), speed * dt);
  d.x += Math.sign(dx) * step;
  d.vx = Math.sign(dx) * speed;
  d.anim += dt * 9;
  return false;
}

function setState(d: Disciple, state: Disciple['state']): void {
  if (d.state !== state) {
    d.state = state;
    d.stateTime = 0;
  }
}

function sideOf(x: number): -1 | 1 {
  return x < 0 ? -1 : 1;
}

function roleSpeed(world: World, role: Disciple['role']): number {
  const base = DISCIPLE.walkSpeed[role] ?? 60;
  return base * (world.hallLevel >= 3 ? 1.08 : 1);
}

function outermostWall(world: World, side: -1 | 1): Structure | null {
  let best: Structure | null = null;
  for (const w of builtWalls(world)) {
    if (sideOf(w.x) !== side) continue;
    if (!best) best = w;
    else if (side > 0 ? w.x > best.x : w.x < best.x) best = w;
  }
  return best;
}

function isOutsideWall(world: World, x: number): boolean {
  const side = sideOf(x);
  const wall = outermostWall(world, side);
  if (!wall) return false;
  return (x - wall.x) * side > 4;
}

function safeWallStation(world: World, side: -1 | 1, extra = 0): number {
  const wall = outermostWall(world, side);
  if (!wall) return side * 34;
  return wall.x - side * (TUNING.aiRules.wallRepairSafeInsetPx + extra);
}

function gateLocked(world: World, side: -1 | 1): boolean {
  if (!TUNING.aiRules.nightGateSafetyLock) return false;
  if (world.time.phase !== 'night') return false;
  return world.enemies.some((e) => !e.gone && sideOf(e.x) === side);
}

function phaseTime(world: World): number {
  return world.time.phaseTime;
}

function stopOuterTasks(world: World): boolean {
  return world.time.phase === 'day' && phaseTime(world) >= TUNING.aiRules.stopOuterTasksAtDaySec;
}

/** 黄昏三阶段安全锁：125s 停派外墙任务，140s 强制回撤，夜间锁门 */
function tryRetreat(world: World, d: Disciple, dt: number, speed: number): boolean {
  if (d.role === 'vagrant') return false;
  const phase = world.time.phase;
  // 白昼允许在墙外施工/伐木；只有黄昏与夜间才执行安全锁
  if (phase === 'day' || phase === 'dawn') return false;
  const outside = isOutsideWall(world, d.x);
  const duskStop =
    phase === 'dusk' &&
    (d.role === 'builder' || d.role === 'peasant' || d.role === 'farmer');
  if (!outside && !duskStop) return false;

  const side = sideOf(d.x);
  let tx: number;
  if (outside) {
    tx = safeWallStation(world, side, d.role === 'builder' ? 4 : 10);
    d.towerId = null;
  } else if (d.role === 'farmer' && d.targetId) {
    const farm = getStructure(world, d.targetId);
    tx = farm && farm.kind === 'farm' && farm.level >= 2 ? farm.x : HALL_X + (d.id % 4) * 10 - 15;
  } else if (d.role === 'peasant') {
    tx = HALL_X + (d.id % 5) * 8 - 16;
  } else {
    tx = safeWallStation(world, side, 6);
  }

  d.taskKey = '';
  d.targetId = null;
  d.task = null;
  d.work = 0;
  d.targetX = tx;
  if (Math.abs(d.x - tx) <= 6) {
    d.vx = 0;
    setState(d, phase === 'dusk' ? 'idle' : 'station');
    return true;
  }
  setState(d, 'flee');
  if (moveTo(d, tx, speed * TUNING.aiRules.retreatSpeedMultiplier, dt, 6)) {
    setState(d, phase === 'dusk' ? 'idle' : 'station');
  }
  return true;
}

function updateStuck(world: World, d: Disciple, dt: number): void {
  void world;
  const movingStates: Disciple['state'][] = ['walk', 'toWork', 'march', 'hunt', 'push', 'flee'];
  if (!movingStates.includes(d.state)) {
    d.lastX = d.x;
    d.stuckTimer = 0;
    return;
  }
  d.stuckTimer += dt;
  if (d.stuckTimer < TUNING.aiRules.stuckDetectionSec) return;
  if (Math.abs(d.x - d.lastX) < TUNING.aiRules.stuckMinDisplacementPx) {
    d.targetId = null;
    d.targetX = d.x;
    d.taskKey = '';
    d.task = null;
    d.work = 0;
    d.cooldown = Math.max(d.cooldown, 0.4);
    setState(d, 'idle');
  }
  d.lastX = d.x;
  d.stuckTimer = 0;
}

function fleeCheck(world: World, d: Disciple, dt: number, speed: number): boolean {
  if (d.role === 'vagrant' || d.role === 'knight') return false;
  if (d.towerId) return false;
  const threat = nearestEnemy(world, d.x, 44);
  if (threat) {
    d.state = 'flee';
    d.stateTime = 0;
    moveTo(d, d.x + (d.x >= threat.x ? 1 : -1) * 80, speed * 1.3, dt);
    return true;
  }
  if (d.state === 'flee' && d.stateTime < 1.4) {
    moveTo(d, d.targetX || HALL_X, speed * 1.2, dt);
    return true;
  }
  return false;
}

/** 弟子抛出灵石上缴：42px 内直接抛向掌门，无需追赶 */
function handInCoins(world: World, d: Disciple, bus: EventBus): void {
  if (d.carry <= 0) return;
  const dist = Math.abs(d.x - world.player.x);
  if (dist > TUNING.aiRules.autoCoinHandinRadiusPx) return;
  const space = world.bagCap - world.bag;
  if (space <= 0) return;
  const give = Math.min(space, d.carry);
  if (give <= 0) return;
  d.carry -= give;
  world.bag += give;
  world.stats.coinsEarned += give;
  bus.sfx('coin', d.x);
  spawnVfx(world, 'coin', d.x, VIEW.groundY - 20, {
    color: '#F4D35E',
    life: 0.45,
    size: 2,
    vx: (world.player.x - d.x) * 2.4,
    vy: -26,
  });
}

// ────────────────────────────── 入口 ──────────────────────────────

export function updateDisciples(world: World, dt: number, bus: EventBus): void {
  const shrineActive = world.structures.some((s) => s.kind === 'shrine' && s.active);
  const seasonWinter = world.time.season === 'winter';

  if (
    world.time.phase === 'dusk' ||
    world.time.phase === 'night' ||
    world.tribulation.active
  ) {
    ensureNightPosts(world, bus);
  }

  for (const d of world.disciples) {
    if (d.gone) continue;
    d.stateTime += dt;
    d.cooldown = Math.max(0, d.cooldown - dt);
    d.anim += dt * (Math.abs(d.vx) > 1 ? 7 : 2);
    updateStuck(world, d, dt);

    switch (d.role) {
      case 'vagrant':
        updateVagrant(world, d, dt, bus);
        break;
      case 'peasant':
        updatePeasant(world, d, dt, bus);
        break;
      case 'builder':
        updateBuilder(world, d, dt, bus);
        break;
      case 'archer':
        updateArcher(world, d, dt, bus, shrineActive);
        break;
      case 'farmer':
        updateFarmer(world, d, dt, bus, seasonWinter);
        break;
      case 'knight':
        updateKnight(world, d, dt, bus);
        break;
      default:
        break;
    }
  }

  // 清理已离开战场的护法小队
  for (const sq of world.squads) {
    const hasMember = world.disciples.some((d) => !d.gone && d.squadId === sq.id);
    if (!hasMember) sq.state = 'return';
  }
  world.squads = world.squads.filter((sq) =>
    world.disciples.some((d) => !d.gone && d.squadId === sq.id),
  );

  for (let i = world.disciples.length - 1; i >= 0; i--) {
    const d = world.disciples[i]!;
    if (d.gone && d.stateTime > 4) world.disciples.splice(i, 1);
  }

  updateSaplingAura(world, dt);
}

// ────────────────────────────── 散修 / 杂役 ──────────────────────────────

function updateVagrant(world: World, d: Disciple, dt: number, bus: EventBus): void {
  let coin: World['coins'][number] | null = null;
  let bestDist = 170;
  for (const c of world.coins) {
    if (c.heldBy !== null || !c.settled) continue;
    if (c.reservedBy !== null && c.reservedBy !== d.id) continue;
    const dist = Math.abs(c.x - d.x);
    if (dist < bestDist) {
      bestDist = dist;
      coin = c;
    }
  }

  if (coin) {
    coin.reservedBy = d.id;
    if (Math.abs(coin.x - d.x) < 7) {
      const idx = world.coins.indexOf(coin);
      if (idx >= 0) world.coins.splice(idx, 1);
      d.role = 'peasant';
      d.hp = 1;
      d.maxHp = 1;
      d.state = 'idle';
      d.stateTime = 0;
      world.stats.disciplesRecruited += 1;
      bus.sfx('buildDone', d.x);
      bus.toast('散修得灵石点化，入山门为外门杂役', 'good');
      spawnVfx(world, 'ring', d.x, VIEW.groundY - 12, { color: '#D9A441', life: 0.6, size: 5 });
    } else {
      moveTo(d, coin.x, DISCIPLE.walkSpeed.peasant ?? 46, dt);
    }
    return;
  }

  // 释放不再锁定的灵石
  for (const c of world.coins) if (c.reservedBy === d.id) c.reservedBy = null;

  if (d.stateTime > 2.5 || Math.abs(d.x - d.targetX) < 4) {
    d.stateTime = 0;
    d.targetX = d.homeX + (Math.random() * 2 - 1) * 70;
  }
  moveTo(d, d.targetX, DISCIPLE.walkSpeed.vagrant ?? 42, dt);
}

function findToolNear(world: World, x: number, radius: number): ToolItem | null {
  let best: ToolItem | null = null;
  let bestDist = radius;
  for (const t of world.tools) {
    if (!t.settled) continue;
    const dist = Math.abs(t.x - x);
    if (dist < bestDist) {
      best = t;
      bestDist = dist;
    }
  }
  return best;
}

function equipTool(world: World, d: Disciple, tool: ToolItem, bus: EventBus): void {
  const idx = world.tools.indexOf(tool);
  if (idx >= 0) world.tools.splice(idx, 1);
  switch (tool.kind) {
    case 'sword':
      d.role = 'archer';
      break;
    case 'hammer':
      d.role = 'builder';
      break;
    case 'hoe':
      d.role = 'farmer';
      break;
    case 'shield':
      d.role = 'knight';
      d.hp = 100;
      d.maxHp = 100;
      break;
    default:
      return;
  }
  d.state = 'idle';
  d.stateTime = 0;
  d.homeX = d.x;
  d.work = 0;
  d.taskKey = '';
  spawnVfx(world, 'spark', d.x, VIEW.groundY - 20, { color: '#A8E6CF', life: 0.5, size: 3 });
  bus.sfx('buildDone', d.x);
  const labels: Record<string, string> = {
    archer: '御剑弟子',
    builder: '阵修弟子',
    farmer: '灵植弟子',
    knight: '金丹护法',
  };
  bus.toast(`外门杂役领取法器，转职为${labels[d.role] ?? '弟子'}`, 'good');
}

function updatePeasant(world: World, d: Disciple, dt: number, bus: EventBus): void {
  const speed = roleSpeed(world, 'peasant');
  if (tryRetreat(world, d, dt, speed)) return;
  if (fleeCheck(world, d, dt, speed)) return;

  const night = world.time.phase === 'night' || world.time.phase === 'dusk';
  const tool = findToolNear(world, d.x, 520);
  if (!night && tool) {
    if (Math.abs(tool.x - d.x) < 8) equipTool(world, d, tool, bus);
    else moveTo(d, tool.x, speed, dt);
    return;
  }
  const target = night ? HALL_X + (d.id % 5) * 8 - 16 : d.homeX + Math.sin(d.id + d.stateTime * 0.4) * 40;
  if (moveTo(d, target, speed, dt, 6)) setState(d, 'idle');
  else setState(d, 'walk');
}

// ────────────────────────────── 阵修任务板 ──────────────────────────────

type BuilderTaskKind = 'repair' | 'build' | 'boatBuild' | 'boatPush' | 'chop' | 'vein' | 'siege';

interface BuilderTask {
  key: string;
  kind: BuilderTaskKind;
  targetId: string | null;
  targetX: number;
  stationX: number;
  treeId: number | null;
}

function taskWorkerCount(world: World, key: string, selfId: number): number {
  let n = 0;
  for (const o of world.disciples) {
    if (o.gone || o.id === selfId || o.role !== 'builder') continue;
    if (o.taskKey === key) n++;
  }
  return n;
}

/**
 * 效用评分任务板：抢修 > 灵舟 > 阵墙/哨台 > 灵田/工坊 > 伐木。
 * 每类任务带并发上限，避免全部阵修扎堆砍同一棵树。
 */
function pickBuilderTask(world: World, d: Disciple): BuilderTask | null {
  const rules = TUNING.aiRules;
  const weights = rules.builderTaskWeights;
  const night = world.time.phase === 'night';
  const late = stopOuterTasks(world);
  const candidates: { task: BuilderTask; score: number }[] = [];

  const consider = (task: BuilderTask, weight: number, max: number, dist: number): void => {
    if (taskWorkerCount(world, task.key, d.id) >= max) return;
    const decay = task.kind === 'chop' ? 0.05 : 0.025;
    // 距离衰减封顶：跨半图推舟 / 抢修仍值得派单，避免远目标 Utility 掉成负数
    const penalty = Math.min(30, dist * decay);
    const score = weight - penalty;
    if (score <= 5) return;
    candidates.push({ task, score });
  };

  // 1) 抢修阵墙
  for (const wall of builtWalls(world)) {
    if (wall.hp >= wall.maxHp) continue;
    const ratio = wall.maxHp > 0 ? wall.hp / wall.maxHp : 1;
    const weight = ratio < 0.7 ? weights.repairOuterWall.weight : 55;
    const side = sideOf(wall.x);
    const stationX = wall.x - side * (gateLocked(world, side) ? rules.wallRepairSafeInsetPx : 22);
    consider(
      {
        key: `repair:${wall.id}`,
        kind: 'repair',
        targetId: wall.id,
        targetX: wall.x,
        stationX,
        treeId: null,
      },
      weight,
      weights.repairOuterWall.maxWorkers,
      Math.abs(stationX - d.x),
    );
  }

  // 2) 灵舟营造 / 推舟
  const boat = world.boat;  const boatOutside = isOutsideWall(world, boat.x);
  const boatBlocked = (night && boatOutside && gateLocked(world, sideOf(boat.x))) || (late && boatOutside);
  if (!boatBlocked) {
    if (boat.buildTime > 0) {
      const stationX = boat.x - 34 + (d.id % 3) * 6;
      consider(
        {
          key: 'boat:build',
          kind: 'boatBuild',
          targetId: 'boat',
          targetX: boat.x,
          stationX,
          treeId: null,
        },
        weights.boatPushOrKeel.weight,
        weights.boatPushOrKeel.maxWorkers,
        Math.abs(stationX - d.x),
      );
    } else if (boat.pushed && !boat.atDock) {
      const stationX = boat.x - 26 - (d.id % 4) * 8;
      consider(
        {
          key: 'boat:push',
          kind: 'boatPush',
          targetId: 'boat',
          targetX: boat.x,
          stationX,
          treeId: null,
        },
        weights.boatPushOrKeel.weight,
        weights.boatPushOrKeel.maxWorkers,
        Math.abs(stationX - d.x),
      );
    }
  }

  // 2.5) 聚灵阵眼施工（最高优先级，阵修 2 人）
  const veinRule = weights.buildWallOrTower;
  for (const vein of world.spiritVeins) {
    if (vein.state !== 'building') continue;
    const outside = isOutsideWall(world, vein.x);
    if (late && outside) continue;
    if (night && outside && gateLocked(world, sideOf(vein.x))) continue;
    const stationX = vein.x + (d.id % 2 === 0 ? 18 : -18);
    consider(
      {
        key: `vein:${vein.id}`,
        kind: 'vein',
        targetId: `vein:${vein.id}`,
        targetX: vein.x,
        stationX,
        treeId: null,
      },
      92,
      2,
      Math.abs(stationX - d.x),
    );
  }

  // 2.6) 破阵弩车推送（2 名阵修随车）
  for (const unit of world.siegeUnits) {
    if (unit.state === 'destroyed') continue;
    const stationX = unit.x - unit.side * 24;
    consider(
      {
        key: `siege:${unit.id}`,
        kind: 'siege',
        targetId: unit.id,
        targetX: unit.x,
        stationX,
        treeId: null,
      },
      veinRule.weight - 3,
      SIEGE.maxPerSide + 1,
      Math.abs(stationX - d.x),
    );
  }

  // 3) 阵墙 / 哨台 / 主殿营造；4) 灵田 / 工坊营造
  for (const s of world.structures) {
    if (s.buildTime <= 0) continue;
    if (s.kind === 'camp' || s.kind === 'chest' || s.kind === 'merchant' || s.kind === 'portal') continue;
    const outside = isOutsideWall(world, s.x);
    if (late && outside) continue;
    if (night && outside && gateLocked(world, sideOf(s.x))) continue;
    const defense = s.kind === 'wall' || s.kind === 'tower' || s.kind === 'hall' || s.kind === 'shrine';
    const rule = defense ? weights.buildWallOrTower : weights.buildFarmOrShop;
    const offset = s.kind === 'hall' ? 42 : 20;
    const stationX = s.x + (d.id % 2 === 0 ? offset : -offset);
    consider(
      {
        key: `build:${s.id}`,
        kind: 'build',
        targetId: s.id,
        targetX: s.x,
        stationX,
        treeId: null,
      },
      rule.weight,
      rule.maxWorkers,
      Math.abs(stationX - d.x),
    );
  }

  // 5) 砍伐已标记古树（夜间与日落前 35s 不再外派）
  if (!night && !late) {
    for (const tree of world.trees) {
      if (tree.chopped || !tree.marked) continue;
      const outside = isOutsideWall(world, tree.x);
      if (outside && stopOuterTasks(world)) continue;
      consider(
        {
          key: `chop:${tree.id}`,
          kind: 'chop',
          targetId: null,
          targetX: tree.x,
          stationX: tree.x + (d.id % 2 === 0 ? 12 : -12),
          treeId: tree.id,
        },
        weights.chopTree.weight,
        weights.chopTree.maxWorkers,
        Math.abs(tree.x - d.x),
      );
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]!.task;
}

/**
 * v0.3 AI 任务板分帧：默认 10Hz 重评估，按 id 错峰；
 * 缓存任务在目标消失/完成后立即失效，保持行为与原逐帧版本一致。
 */
const builderTaskCache = new WeakMap<World, Map<number, { task: BuilderTask | null; at: number }>>();

function cacheFor(world: World): Map<number, { task: BuilderTask | null; at: number }> {
  let cache = builderTaskCache.get(world);
  if (!cache) {
    cache = new Map();
    builderTaskCache.set(world, cache);
  }
  return cache;
}

function taskStillValid(world: World, task: BuilderTask): boolean {
  const key = task.key;
  if (key.startsWith('vein:')) {
    const id = key.slice(5);
    return world.spiritVeins.some((v) => v.id === id && v.state === 'building');
  }
  if (key.startsWith('siege:')) {
    const id = key.slice(6);
    return world.siegeUnits.some((u) => u.id === id && u.state !== 'destroyed');
  }
  if (key.startsWith('repair:')) {
    const s = getStructure(world, key.slice(7));
    return !!s && s.hp > 0 && s.hp < s.maxHp;
  }
  if (key.startsWith('build:')) {
    const s = getStructure(world, key.slice(6));
    return !!s && s.buildTime > 0;
  }
  if (key.startsWith('chop:')) {
    const tree = world.trees.find((t) => t.id === Number(key.slice(5)));
    return !!tree && !tree.chopped && tree.marked;
  }
  if (key === 'boat:build') return world.boat.buildTime > 0;
  if (key === 'boat:push') return world.boat.pushed && !world.boat.atDock;
  return true;
}

function pickBuilderTaskThrottled(world: World, d: Disciple): BuilderTask | null {
  const now = world.elapsed;
  const interval = 0.1 + (d.id % 6) * 0.012;
  const cache = cacheFor(world);
  const cached = cache.get(d.id);
  if (cached && now - cached.at < interval) {
    if (cached.task === null) return null;
    if (taskStillValid(world, cached.task)) return cached.task;
  }
  const task = pickBuilderTask(world, d);
  cache.set(d.id, { task, at: now });
  return task;
}

function updateBuilder(world: World, d: Disciple, dt: number, bus: EventBus): void {
  const speed = roleSpeed(world, 'builder');
  if (tryRetreat(world, d, dt, speed)) return;
  if (fleeCheck(world, d, dt, speed)) return;

  const task = pickBuilderTaskThrottled(world, d);
  if (!task) {
    d.taskKey = '';
    d.task = null;
    d.targetId = null;
    d.work = 0;
    const night = world.time.phase === 'night' || world.time.phase === 'dusk';
    if (night) {
      const tx = safeWallStation(world, sideOf(d.homeX || d.x), 6);
      setState(d, 'walk');
      if (moveTo(d, tx, speed, dt, 6)) setState(d, 'station');
    } else {
      const tx = HALL_X + (d.id % 5) * 10 - 25;
      setState(d, 'walk');
      if (moveTo(d, tx, speed, dt, 8)) setState(d, 'idle');
    }
    return;
  }

  if (d.taskKey !== task.key) {
    d.taskKey = task.key;
    d.work = 0;
  }
  d.targetId = task.targetId;
  d.targetX = task.stationX;
  d.task =
    task.kind === 'repair'
      ? 'repair'
      : task.kind === 'chop'
        ? 'chop'
        : task.kind === 'build'
          ? 'build'
          : task.kind === 'vein'
            ? 'vein'
            : task.kind === 'siege'
              ? 'siege'
              : 'boat';

  if (Math.abs(d.x - task.stationX) > 6) {
    setState(d, 'walk');
    moveTo(d, task.stationX, speed, dt);
    return;
  }

  switch (task.kind) {
    case 'repair':
      setState(d, 'repair');
      d.vx = 0;
      d.anim += dt * 8;
      break;
    case 'build':
      setState(d, 'build');
      d.vx = 0;
      d.anim += dt * 10;
      break;
    case 'boatBuild':
      setState(d, 'boat');
      d.vx = 0;
      d.anim += dt * 9;
      break;
    case 'boatPush':
      setState(d, 'push');
      d.vx = 0;
      d.anim += dt * 8;
      break;
    case 'vein':
      setState(d, 'build');
      d.vx = 0;
      d.anim += dt * 10;
      break;
    case 'siege':
      setState(d, 'push');
      d.vx = 0;
      d.anim += dt * 7;
      break;
    case 'chop': {
      setState(d, 'chop');
      d.vx = 0;
      d.anim += dt * 12;
      d.work += dt;
      if (d.work >= DISCIPLE.chopTime && task.treeId !== null) {
        d.work = 0;
        d.taskKey = '';
        chopTree(world, task.treeId, bus);
      }
      break;
    }
    default:
      break;
  }
}

// ────────────────────────────── 御剑夜班配平 ──────────────────────────────

function wallSignature(world: World): string {
  return builtWalls(world)
    .slice()
    .sort((a, b) => a.x - b.x)
    .map((w) => `${w.id}:${w.level}`)
    .join('|');
}

function threatWeight(world: World, side: -1 | 1): number {
  let w = 1.0;
  const smallRift = world.structures.some(
    (s) => s.kind === 'portal' && !s.destroyed && s.variant === 'small' && sideOf(s.x) === side,
  );
  if (smallRift) w += 0.4;
  if (world.time.bloodMoon || world.time.bloodMoonNext) {
    if (world.bloodMoonSide === side) w += 0.6;
  }
  const wall = outermostWall(world, side);
  if (wall && wall.maxHp > 0) w += 0.5 * (1 - wall.hp / wall.maxHp);
  return w;
}

function towerAt(world: World, id: string | null): Structure | null {
  if (!id) return null;
  const s = getStructure(world, id);
  return s && s.kind === 'tower' && s.level > 0 && s.buildTime <= 0 ? s : null;
}

/**
 * 东西两翼动态兵力配平：
 * 先填满所有哨台，再按威胁权重 W 分配剩余自由御剑；
 * 只有某侧实际人数与目标差 >=2 才触发跨侧调防。
 */
function ensureNightPosts(world: World, bus: EventBus): void {
  const phase = world.time.phase;
  if (phase !== 'dusk' && phase !== 'night') return;

  const sig = wallSignature(world);
  const archers = world.disciples.filter((d) => !d.gone && d.role === 'archer' && d.squadId === null);
  if (archers.length === 0) return;

  const hasUnassigned = archers.some((a) => a.towerId === null && a.nightSide === null);
  const shouldRun =
    hasUnassigned ||
    sig !== world.aiWallSignature ||
    (phase === 'dusk' && world.aiRebalanceDay !== world.time.day);
  if (!shouldRun) return;

  world.aiWallSignature = sig;
  if (phase === 'dusk') world.aiRebalanceDay = world.time.day;

  const free = archers.slice();
  // 1) 哨台优先：把弟子放进高阶哨台，免遭摄魂魔蝠掳走
  const towers = world.structures
    .filter((s) => s.kind === 'tower' && towerCapacity(s) > 0)
    .sort((a, b) => b.level - a.level || Math.abs(a.x) - Math.abs(b.x));
  for (const tower of towers) {
    let cap = towerCapacity(tower);
    while (cap > 0 && free.length > 0) {
      let bestIndex = -1;
      let bestDist = Infinity;
      free.forEach((a, i) => {
        const dist = Math.abs(a.x - tower.x);
        if (dist < bestDist) {
          bestDist = dist;
          bestIndex = i;
        }
      });
      if (bestIndex < 0) break;
      const a = free.splice(bestIndex, 1)[0]!;
      a.towerId = tower.id;
      a.nightSide = sideOf(tower.x);
      a.postX = tower.x;
      cap -= 1;
    }
  }

  // 2) 剩余自由御剑按权重分配
  const total = free.length;
  if (total > 0) {
    const wWest = threatWeight(world, -1);
    const wEast = threatWeight(world, 1);
    const targetWest = Math.max(0, Math.min(total, Math.round((total * wWest) / (wWest + wEast))));
    const targetEast = total - targetWest;
    const currentWest = free.filter((a) => (a.nightSide ?? sideOf(a.x)) === -1).length;
    const currentEast = total - currentWest;
    const hysteresis = TUNING.aiRules.archerRebalanceHysteresisCount;
    const needMove =
      Math.abs(currentWest - targetWest) >= hysteresis || Math.abs(currentEast - targetEast) >= hysteresis;

    let startWest = currentWest;
    if (needMove) {
      free.sort((a, b) => a.x - b.x);
      startWest = targetWest;
      world.stats.rebalances += 1;
      bus.toast(`暮鼓点兵：西翼御剑 ${targetWest} · 东翼 ${targetEast}`, 'info');
      bus.sfx('rebalance');
    }

    let westSeen = 0;
    let eastSeen = 0;
    for (const a of free) {
      const useWest = needMove ? westSeen < startWest : (a.nightSide ?? sideOf(a.x)) === -1;
      const side: -1 | 1 = useWest ? -1 : 1;
      if (side === -1) westSeen += 1;
      else eastSeen += 1;
      a.nightSide = side;
      const slot = side === -1 ? westSeen : eastSeen;
      a.postX = safeWallStation(world, side, 4 + slot * 8);
    }
  }

  // 哨台内的弟子不需要 postX；无墙时退守主殿
  for (const a of archers) {
    if (a.nightSide === null) a.nightSide = sideOf(a.x);
    if (a.towerId === null && Math.abs(a.postX) < 1) {
      a.postX = safeWallStation(world, a.nightSide, 6);
    }
  }
}

function archerRange(world: World, d: Disciple): number {
  let range = DISCIPLE.shootRange;
  if (d.towerId) {
    const t = towerAt(world, d.towerId);
    if (t && t.level >= 2) range *= 1.15;
  }
  if (world.structures.some((s) => s.kind === 'shrine' && s.active)) range *= 1.15;
  return range;
}

function shoot(world: World, d: Disciple, targetX: number, targetY: number, targetId: number, bus: EventBus): void {
  const y = d.towerId ? VIEW.groundY - 44 : VIEW.groundY - 18;
  const dmg = 12 * (world.daoFoundation ? 1.25 : 1);
  fireSword(world, d.x, y, targetId, dmg, targetX, targetY, d.id);
  const shrine = world.structures.some((s) => s.kind === 'shrine' && s.active);
  d.cooldown = DISCIPLE.shootInterval / (shrine ? 1.15 : 1);
  bus.sfx('sword', d.x);
}

function updateArcher(
  world: World,
  d: Disciple,
  dt: number,
  bus: EventBus,
  shrineActive: boolean,
): void {
  void shrineActive;
  if (d.squadId !== null) {
    updateSquadMember(world, d, dt, bus);
    return;
  }
  const speed = roleSpeed(world, 'archer');
  if (tryRetreat(world, d, dt, speed)) return;

  const night =
    world.time.phase === 'night' ||
    world.time.phase === 'dusk' ||
    world.tribulation.active;
  const range = archerRange(world, d);

  if (night) {
    if (d.towerId !== null && !towerAt(world, d.towerId)) d.towerId = null;
    const tower = towerAt(world, d.towerId);
    const targetX = tower ? tower.x : d.postX || safeWallStation(world, d.nightSide ?? sideOf(d.x), 6);
    if (Math.abs(d.x - targetX) > 4) {
      setState(d, 'walk');
      moveTo(d, targetX, speed, dt);
    } else {
      setState(d, 'station');
      d.vx = 0;
    }
    const enemy = d.cooldown <= 0.2 ? nearestEnemyAny(world, d.x, range) : null;
    if (enemy && d.cooldown <= 0) {
      const ey = enemy.flying ? VIEW.groundY - 95 : VIEW.groundY - 10;
      shoot(world, d, enemy.x, ey, enemy.id, bus);
    }
    return;
  }

  // 白日：出塔狩猎
  d.towerId = null;
  d.nightSide = null;
  handInCoins(world, d, bus);

  if (d.carry < DISCIPLE.maxCarry) {
    for (const c of world.coins) {
      if (c.heldBy !== null || !c.settled) continue;
      if (Math.abs(c.x - d.x) < 12) {
        d.carry += c.value;
        c.reservedBy = null;
        const idx = world.coins.indexOf(c);
        if (idx >= 0) world.coins.splice(idx, 1);
        break;
      }
    }
  }

  let prey: World['wildlife'][number] | null = null;
  let bestDist = 430;
  for (const w of world.wildlife) {
    if (w.gone) continue;
    const dist = Math.abs(w.x - d.x);
    if (dist < bestDist) {
      bestDist = dist;
      prey = w;
    }
  }
  if (prey) {
    d.targetX = prey.x - Math.sign(prey.x - d.x) * 150;
    if (Math.abs(d.x - prey.x) > 200) {
      setState(d, 'walk');
      moveTo(d, prey.x, speed, dt);
    } else {
      setState(d, 'aim');
      d.facing = prey.x > d.x ? 1 : -1;
      if (d.cooldown <= 0) {
        const py = VIEW.groundY - (prey.type === 'rabbit' ? 4 : 12);
        shoot(world, d, prey.x, py, prey.id, bus);
      }
    }
    return;
  }

  const idleTarget = Math.abs(world.player.x - d.homeX) < 420 ? world.player.x - 42 : d.homeX;
  if (Math.abs(d.x - idleTarget) > 60) {
    setState(d, 'walk');
    moveTo(d, idleTarget, speed, dt);
  } else {
    setState(d, 'idle');
    d.vx = 0;
  }
}

// ────────────────────────────── 护法小队 ──────────────────────────────

function updateSquadMember(world: World, d: Disciple, dt: number, bus: EventBus): void {
  const sq = world.squads.find((s) => s.id === d.squadId);
  if (!sq) {
    d.squadId = null;
    return;
  }
  const baseSpeed = roleSpeed(world, d.role);
  const portal = getStructure(world, sq.targetPortalId);
  const dir = sq.dir;

  if (!portal || portal.destroyed || sq.state === 'return') {
    sq.state = 'return';
    sq.retreat = true;
    const target = safeWallStation(world, sideOf(d.x), 8);
    setState(d, 'flee');
    const mult = TUNING.aiRules.victoryRetreatSpeedMultiplier;
    if (moveTo(d, target, baseSpeed * mult, dt, 8)) {
      d.squadId = null;
      d.squadIndex = 0;
      d.towerId = null;
      d.nightSide = sideOf(target);
      d.postX = target;
      setState(d, 'station');
      sq.archerIds = sq.archerIds.filter((id) => id !== d.id);
    }
    return;
  }

  const engage = TUNING.aiRules.knightEngagePortalRangePx;
  const anchor = portal.x - dir * engage;
  sq.anchorX = anchor;

  if (d.role === 'archer') {
    const knight = world.disciples.find((k) => k.id === sq.knightId && !k.gone);
    const offsets = TUNING.aiRules.knightSquadFormationOffsetsPx;
    const offset = Math.abs(offsets[Math.min(offsets.length - 1, d.squadIndex + 1)] ?? 30);
    const followX = (knight ? knight.x : anchor) - dir * offset;
    if (Math.abs(d.x - followX) > 5) {
      setState(d, 'march');
      moveTo(d, followX, baseSpeed, dt);
    } else {
      setState(d, 'aim');
      d.vx = 0;
    }
    const range = archerRange(world, d);
    const enemy = d.cooldown <= 0.2 ? nearestEnemyAny(world, d.x, range) : null;
    if (d.cooldown <= 0) {
      if (enemy && Math.abs(enemy.x - d.x) < range) {
        const ey = enemy.flying ? VIEW.groundY - 95 : VIEW.groundY - 10;
        shoot(world, d, enemy.x, ey, enemy.id, bus);
      } else if (Math.abs(d.x - portal.x) <= engage + 60) {
        damageStructure(world, portal, 12, bus);
        spawnVfx(world, 'spark', portal.x - dir * 16, VIEW.groundY - 30, {
          color: '#7CE8D8',
          life: 0.3,
          size: 2,
        });
        d.cooldown = DISCIPLE.shootInterval;
        d.anim += 1;
        bus.sfx('sword', d.x);
      }
    }
    return;
  }

  // 金丹护法：居队首，举盾拦截反扑魔卒
  if (Math.abs(d.x - anchor) > 6) {
    setState(d, 'march');
    moveTo(d, anchor, baseSpeed, dt);
  } else {
    setState(d, 'fight');
    d.vx = 0;
  }
  const enemy = nearestEnemyAny(world, d.x, 70);
  if (d.cooldown <= 0) {
    if (enemy) {
      damageEnemy(world, enemy, 22, bus);
      d.cooldown = 1;
      spawnVfx(world, 'spark', enemy.x, VIEW.groundY - 14, { color: '#E9C46A', life: 0.25, size: 2 });
    } else if (Math.abs(d.x - portal.x) <= engage + 20) {
      damageStructure(world, portal, 22, bus);
      d.cooldown = 1;
      d.anim += 1;
      spawnVfx(world, 'spark', portal.x - dir * 20, VIEW.groundY - 24, { color: '#E9C46A', life: 0.3, size: 3 });
    }
  }

  // 战损止损：4 名御剑全部失散/退化，护法中止攻门撤回补编
  const aliveArchers = sq.archerIds.filter((id) =>
    world.disciples.some((a) => a.id === id && !a.gone && a.squadId === sq.id),
  ).length;
  if (aliveArchers === 0 && sq.initialArchers > 0) {
    sq.state = 'return';
    sq.retreat = false;
    bus.toast('小队御剑尽失，护法中止攻门撤回补编', 'warn');
  }
}

// ────────────────────────────── 金丹护法 ──────────────────────────────

function updateKnight(world: World, d: Disciple, dt: number, bus: EventBus): void {
  if (d.squadId !== null) {
    updateSquadMember(world, d, dt, bus);
    return;
  }
  const speed = roleSpeed(world, 'knight');
  if (tryRetreat(world, d, dt, speed)) return;
  const night =
    world.time.phase === 'night' ||
    world.time.phase === 'dusk' ||
    world.tribulation.active;

  if (!night && d.carry < 5) {
    for (const c of world.coins) {
      if (c.heldBy !== null || !c.settled) continue;
      if (Math.abs(c.x - d.x) < 16) {
        d.carry = Math.min(5, d.carry + c.value);
        c.reservedBy = null;
        const idx = world.coins.indexOf(c);
        if (idx >= 0) world.coins.splice(idx, 1);
        bus.sfx('coin', d.x);
        break;
      }
    }
  }

  const targetX = night ? safeWallStation(world, d.nightSide ?? sideOf(d.homeX || d.x), 12) : d.homeX;
  if (Math.abs(d.x - targetX) > 8) {
    setState(d, 'walk');
    moveTo(d, targetX, speed, dt);
  } else {
    setState(d, night ? 'station' : 'idle');
    d.vx = 0;
  }

  if (night) {
    const enemy = nearestEnemyAny(world, d.x, 54);
    if (enemy && d.cooldown <= 0) {
      damageEnemy(world, enemy, 22, bus);
      d.cooldown = 1;
      spawnVfx(world, 'spark', enemy.x, VIEW.groundY - 14, { color: '#E9C46A', life: 0.25, size: 2 });
    }
  }
}

// ────────────────────────────── 灵植 ──────────────────────────────

function findFarm(world: World, d: Disciple): Structure | null {
  const farms = world.structures.filter((s) => s.kind === 'farm' && s.level > 0 && s.buildTime <= 0);
  let best: Structure | null = null;
  let bestDist = Infinity;
  for (const f of farms) {
    const plots = FARM.plots[f.level] ?? 4;
    const working = world.disciples.filter(
      (o) => !o.gone && o.role === 'farmer' && o.targetId === f.id && o.state === 'work',
    ).length;
    if (working >= plots && d.targetId !== f.id) continue;
    const dist = Math.abs(f.x - d.x);
    if (dist < bestDist) {
      best = f;
      bestDist = dist;
    }
  }
  return best;
}

/** 聚灵幼树覆盖灵田：+15% 产出 */
function saplingBonus(world: World, farm: Structure): number {
  const covered = world.trees.some(
    (t) => !t.chopped && t.variant === 'sapling' && t.growth >= 1 && Math.abs(t.x - farm.x) < 160,
  );
  return covered ? 1.15 : 1;
}

function updateFarmer(world: World, d: Disciple, dt: number, bus: EventBus, winter: boolean): void {
  const speed = roleSpeed(world, 'farmer');
  if (tryRetreat(world, d, dt, speed)) return;
  if (fleeCheck(world, d, dt, speed)) return;

  handInCoins(world, d, bus);

  if (d.carry > 0 && d.carry >= 10) {
    setState(d, 'walk');
    const tx = world.player.x + (d.x < world.player.x ? -30 : 30);
    moveTo(d, tx, speed, dt);
    return;
  }

  const night = world.time.phase === 'night';
  if (winter) {
    if (Math.abs(d.x - HALL_X) > 40) {
      setState(d, 'walk');
      moveTo(d, HALL_X + (d.id % 4) * 12 - 18, speed, dt);
    } else setState(d, 'idle');
    return;
  }
  const farm = findFarm(world, d);
  if (!farm) {
    if (Math.abs(d.x - HALL_X) > 50) {
      setState(d, 'walk');
      moveTo(d, HALL_X + (d.id % 4) * 12 - 18, speed, dt);
    } else setState(d, 'idle');
    return;
  }
  d.targetId = farm.id;
  const row = d.id % 6;
  const tx = farm.x - 24 + row * 9;
  if (Math.abs(d.x - tx) > 6) {
    setState(d, 'toWork');
    moveTo(d, tx, speed, dt);
    return;
  }
  setState(d, 'work');
  d.anim += dt * 6;
  d.work += dt;
  // v0.3 灵脉共鸣：一处及以上阵眼使灵田生长速度 +15%
  const veinGrowth = activeVeinCount(world) >= 1 ? 1 + VEIN.resonanceFarmBonus : 1;
  if (d.work >= FARM.harvestTime / veinGrowth) {
    d.work = 0;
    const yieldN = Math.round((FARM.yields[farm.level] ?? 3) * saplingBonus(world, farm));
    d.carry = Math.min(10, d.carry + yieldN);
    bus.sfx('harvest', farm.x);
    spawnVfx(world, 'ring', farm.x, VIEW.groundY - 12, { color: '#68A357', life: 0.5, size: 5 });
    if (saplingBonus(world, farm) > 1) {
      spawnVfx(world, 'spark', farm.x, VIEW.groundY - 26, { color: '#F4D35E', life: 0.6, size: 2, vy: -16 });
    }
  }
  if (night) {
    if (farm.level >= 2) {
      d.x = farm.x;
    } else {
      setState(d, 'walk');
      moveTo(d, HALL_X + (d.id % 4) * 10 - 15, speed, dt);
    }
  }
}

// ────────────────────────────── 幼树灵气 ──────────────────────────────

let saplingAuraTimer = 0;
function updateSaplingAura(world: World, dt: number): void {
  saplingAuraTimer -= dt;
  if (saplingAuraTimer > 0) return;
  saplingAuraTimer = 6;
  for (const tree of world.trees) {
    if (tree.chopped || tree.variant !== 'sapling') continue;
    if (Math.abs(tree.x - world.cameraX) > 400) continue;
    spawnVfx(world, 'heal', tree.x + (Math.random() - 0.5) * 80, VIEW.groundY - 8, {
      color: '#9FE8D0',
      life: 1.4,
      size: 2,
      vy: -14,
    });
    const farm = world.structures.find(
      (s) => s.kind === 'farm' && s.level > 0 && Math.abs(s.x - tree.x) < 160,
    );
    if (farm) {
      spawnVfx(world, 'spark', farm.x, VIEW.groundY - 30, {
        color: '#F4D35E',
        life: 0.9,
        size: 2,
        vy: -10,
      });
    }
  }
}

// ────────────────────────────── 灵兽生态 ──────────────────────────────

/** 野生灵兽生态（狩猎目标 / 驱赶微操） */
export function updateWildlife(world: World, dt: number, bus: EventBus): void {
  const winter = world.time.season === 'winter';
  const player = world.player;

  for (const w of world.wildlife) {
    if (w.gone) continue;
    w.anim += dt * 4;
    w.timer -= dt;
    if (w.warnTimer > 0) w.warnTimer -= dt;
    const threat = nearestEnemy(world, w.x, 120);

    if (w.type === 'boar') {
      if (w.state === 'telegraph') {
        w.vx = 0;
        if (w.warnTimer <= 0) {
          w.state = 'charge';
          w.timer = 1.5;
        }
        continue;
      }
      if (w.state === 'charge') {
        w.x += w.facing * 155 * dt;
        const wall = world.structures.find(
          (s) => s.kind === 'wall' && s.level > 0 && s.hp > 0 && Math.abs(s.x - w.x) < 18,
        );
        if (wall) {
          damageStructure(world, wall, 18, bus);
          bus.shake(1.4);
          w.state = 'idle';
          w.timer = 1.8;
          w.facing = (w.facing * -1) as -1 | 1;
          continue;
        }
        const target = world.disciples.find(
          (d) => !d.gone && d.role !== 'vagrant' && Math.abs(d.x - w.x) < 14,
        );
        if (target) {
          hitDisciple(world, target, 15, bus);
          w.state = 'idle';
          w.timer = 1.6;
        }
        if (w.timer <= 0) {
          w.state = 'idle';
          w.timer = 1.4;
        }
        continue;
      }
      const target = world.disciples.find(
        (d) => !d.gone && d.role !== 'vagrant' && Math.abs(d.x - w.x) < 150,
      );
      if (target) {
        w.facing = target.x > w.x ? 1 : -1;
        if (w.warnTimer <= 0) {
          w.state = 'telegraph';
          w.warnTimer = 0.55;
          w.timer = 0.55;
          spawnVfx(world, 'splash', w.x + w.facing * 8, VIEW.groundY - 2, {
            color: 'rgba(235,245,255,0.85)',
            life: 0.55,
            size: 2,
            vx: w.facing * 20,
            vy: -10,
          });
        }
      } else {
        if (w.timer <= 0) {
          w.state = 'idle';
          w.timer = 2 + Math.random() * 3;
          w.facing = Math.random() < 0.5 ? -1 : 1;
        }
        w.x += w.facing * 18 * dt;
      }
      continue;
    }

    // 灵鹿：朝掌门前进方向受惊，可被一路驱入哨台射程
    const deerSpook = TUNING.sceneInteraction.deerSpookDetectRangePx;
    if (
      w.type === 'deer' &&
      Math.abs(player.x - w.x) < deerSpook &&
      (player.moveDir !== 0 || w.state === 'flee')
    ) {
      const dir = player.moveDir !== 0 ? player.moveDir : player.facing;
      w.state = 'flee';
      w.facing = dir;
      w.timer = 1.6;
      w.x += dir * 175 * dt;
    } else if (w.type === 'rabbit' && Math.abs(player.x - w.x) < 55) {
      // 灵兔受惊：远离掌门连跳 3 次
      if (w.state !== 'flee') {
        w.state = 'flee';
        w.hops = 3;
        w.timer = 0.42;
        w.facing = player.x > w.x ? -1 : 1;
      }
      w.x += w.facing * 120 * dt;
      if (w.timer <= 0) {
        w.hops -= 1;
        w.timer = 0.42;
        w.facing = (w.facing * -1) as -1 | 1;
        if (w.hops <= 0) {
          w.state = 'hide';
          w.timer = 1.2;
        }
      }
    } else if (threat && Math.abs(threat.x - w.x) < 90) {
      w.state = 'flee';
      w.facing = (w.x >= threat.x ? 1 : -1) as -1 | 1;
      w.x += w.facing * (w.type === 'deer' ? 160 : 110) * dt;
    } else if (w.state === 'flee' && w.timer > 0) {
      w.x += w.facing * 100 * dt;
    } else {
      if (w.timer <= 0) {
        w.timer = 1.5 + Math.random() * 3;
        w.state = w.type === 'rabbit' ? 'hop' : 'idle';
        if (Math.random() < 0.6) w.facing = Math.random() < 0.5 ? -1 : 1;
      }
      w.x += w.facing * (w.type === 'rabbit' ? 12 : 9) * dt;
    }
    if (w.x < -5600) w.x = -5600;
    if (w.x > 5600) w.x = 5600;
  }

  // 维持生态数量
  const alive = world.wildlife.filter((w) => !w.gone);
  const rabbits = alive.filter((w) => w.type === 'rabbit').length;
  const total = alive.length;
  if (winter && rabbits > 0) {
    for (const w of world.wildlife) {
      if (!w.gone && w.type === 'rabbit') w.gone = true;
    }
  }
  if (total < 16 && Math.random() < dt * 0.35) {
    const x = (Math.random() * 2 - 1) * 4600;
    if (Math.abs(x) > 400) {
      const roll = Math.random();
      const season = world.time.season;
      let type: World['wildlife'][number]['type'];
      if (winter) {
        type = roll < 0.45 ? 'boar' : 'deer';
      } else if (season === 'summer') {
        type = roll < 0.45 ? 'rabbit' : 'deer';
      } else if (season === 'autumn') {
        type = roll < 0.3 ? 'rabbit' : 'deer';
      } else {
        type = roll < 0.7 ? 'rabbit' : 'deer';
      }
      makeWildlife(world, type, x);
    }
  }
  world.wildlife = world.wildlife.filter((w) => !w.gone);
}
