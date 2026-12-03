import { DAY, ENEMY, THREAT, VIEW } from '../../config/balance';
import type { EventBus } from '../EventBus';
import type { Enemy, EnemyType, Structure, World } from '../types';
import { getStructure, makeEnemy, nearestDisciple, spawnVfx } from '../WorldState';
import { damageStructure } from './DamageSystem';
import { hitDisciple } from './CombatCore';
import { hurtPlayer } from './PlayerSystem';
import { bloodMoonMultiplier, currentThreat } from './TribulationSystem';

const MAX_ENEMIES = 64;

function portalSidePositions(world: World, side: number): Structure[] {
  return world.structures.filter(
    (s) =>
      (s.kind === 'portal' || s.kind === 'cliff') &&
      !s.destroyed &&
      Math.sign(s.x) === Math.sign(side),
  );
}

function spawnFromPortal(world: World, side: number, type: EnemyType): Enemy | null {
  const portals = portalSidePositions(world, side);
  if (portals.length === 0) return null;
  const p = portals[Math.floor(Math.random() * portals.length)]!;
  return spawnEnemyAt(world, p, type);
}

function spawnEnemyAt(world: World, portal: Structure, type: EnemyType): Enemy {
  const off = 12 + Math.random() * 24;
  const e = makeEnemy(world, type, portal.x + Math.sign(portal.x) * off);
  e.fromX = portal.x;
  e.y = VIEW.groundY;
  if (type === 'floater') e.y = VIEW.groundY - 80;
  return e;
}

/** v0.2：裂隙受击反扑预警 + 白日魔气脉动 */
const PORTAL_THRESHOLDS = [0.8, 0.6, 0.4, 0.2];
let portalPulseTimer = 0;

function updatePortalThreats(world: World, dt: number, bus: EventBus): void {
  for (const p of world.structures) {
    if (p.kind !== 'portal' || p.destroyed) continue;
    const ratio = p.maxHp > 0 ? p.hp / p.maxHp : 0;

    if (p.warnStage < PORTAL_THRESHOLDS.length) {
      const next = PORTAL_THRESHOLDS[p.warnStage]!;
      if (ratio <= next + 0.02) {
        p.warnStage += 1;
        p.warnTimer = 1.5;
        bus.toast('魔隙核心转为猩红，即将吐出应急魔卒！', 'warn');
        bus.sfx('bloodMoon', p.x);
      }
    }

    if (p.warnTimer > 0) {
      p.warnTimer -= dt;
      if (p.warnTimer <= 0) {
        p.warnTimer = 0;
        const type: EnemyType = p.warnStage >= 3 ? 'masked' : 'greedling';
        spawnEnemyAt(world, p, type);
        spawnVfx(world, 'ring', p.x, VIEW.groundY - 34, { color: '#FF2A4B', life: 0.7, size: 10 });
        bus.shake(1.8);
        bus.toast('裂隙吐出应急魔卒，护法需补掷灵石护盾', 'bad');
      }
    }
  }

  // 白日蛰伏：掌门疾驰掠过时溢出紫黑魔气粒子
  const p = world.player;
  portalPulseTimer -= dt;
  if (portalPulseTimer <= 0) {
    portalPulseTimer = 2.4;
    if (world.time.phase === 'day' || world.time.phase === 'dawn') {
      for (const portal of world.structures) {
        if (portal.kind !== 'portal' || portal.destroyed) continue;
        if (Math.abs(portal.x - p.x) > 420) continue;
        if (Math.abs(p.vx) < 160 && Math.abs(portal.x - p.x) > 120) continue;
        spawnVfx(world, 'spark', portal.x + (Math.random() - 0.5) * 28, VIEW.groundY - 40, {
          color: '#6B1D3B',
          life: 1.1,
          size: 2,
          vx: (Math.random() - 0.5) * 16,
          vy: -18,
        });
      }
    }
  }
}

export function beginNight(world: World, bus: EventBus): void {
  const n = world.night;
  n.active = true;
  n.bloodMoon = world.time.bloodMoon;
  n.spawned = 0;
  n.westBudget = 0;
  n.eastBudget = 0;
  n.westTimer = 3 + Math.random() * 2;
  n.eastTimer = 4 + Math.random() * 2;

  if (world.time.calmNight && !world.time.bloodMoon) {
    bus.toast('风平浪静，今夜魔渊不再吐魔', 'good');
    return;
  }

  const day = world.time.day;
  // v0.3 分段温和曲线；血月按轮次 1.75 / 2.0 / 2.25 递进
  const base = currentThreat(world);
  const mult = n.bloodMoon ? bloodMoonMultiplier(world) : 1;
  const total = day === 1 ? 4 : Math.floor(base * mult);
  const budgetWest = total;
  const budgetEast = total;

  n.westBudget = budgetWest;
  n.eastBudget = portalSidePositions(world, 1).length > 0 ? budgetEast : 0;

  // 血月强制铁面魔卒
  if (n.bloodMoon && day >= THREAT.maskedUnlockDay) {
    spawnFromPortal(world, -1, 'masked');
    if (n.eastBudget > 0) spawnFromPortal(world, 1, 'masked');
    n.spawned += 2;
  }

  // 首夜教学：西 2 东 1，仅噬灵小魔
  if (world.stats.daysSurvived === 0 && day === 1) {
    n.westBudget = 2;
    n.eastBudget = 1;
  }

  if (n.bloodMoon) world.bloodMoonCount += 1;

  bus.toast(
    n.bloodMoon
      ? `血煞天劫夜 · 魔潮强度 ${budgetWest}（第 ${world.bloodMoonCount} 轮）`
      : `今夜魔潮强度 ${budgetWest}（东侧 ${n.eastBudget}）`,
    n.bloodMoon ? 'bad' : 'warn',
  );
}

function pickType(world: World, budget: number): EnemyType | null {
  const day = world.time.day;
  const opts: { type: EnemyType; weight: number }[] = [{ type: 'greedling', weight: 1 }];
  if (day >= THREAT.maskedUnlockDay) opts.push({ type: 'masked', weight: 3 });
  if (day >= THREAT.floaterUnlockDay) opts.push({ type: 'floater', weight: 6 });
  if (day >= THREAT.breederUnlockDay) opts.push({ type: 'breeder', weight: 14 });
  if (day >= THREAT.crusherUnlockDay) opts.push({ type: 'crusher', weight: 12 });
  const affordable = opts.filter((o) => o.weight <= budget);
  if (affordable.length === 0) return null;
  const total = affordable.reduce((sum, o) => sum + (o.weight === 1 ? 3 : 1), 0);
  let roll = Math.random() * total;
  for (const o of affordable) {
    roll -= o.weight === 1 ? 3 : 1;
    if (roll <= 0) return o.type;
  }
  return affordable[0]!.type;
}

function spawnTick(world: World, dt: number): void {
  const n = world.night;
  if (!n.active) return;
  if (world.enemies.length >= MAX_ENEMIES) return;
  const aliveWest = portalSidePositions(world, -1).length > 0;
  const aliveEast = portalSidePositions(world, 1).length > 0;

  if (n.westBudget > 0 && aliveWest) {
    n.westTimer -= dt;
    if (n.westTimer <= 0) {
      const type = pickType(world, n.westBudget);
      if (type) {
        const e = spawnFromPortal(world, -1, type);
        if (e) {
          n.westBudget -= THREAT.weights[type] ?? 1;
          n.spawned += 1;
        }
      } else {
        n.westBudget = 0;
      }
      const budgetNow = Math.max(1, n.westBudget);
      n.westTimer = Math.min(9, Math.max(3, 46 / budgetNow)) * (0.75 + Math.random() * 0.5);
    }
  }
  if (n.eastBudget > 0 && aliveEast) {
    n.eastTimer -= dt;
    if (n.eastTimer <= 0) {
      const type = pickType(world, n.eastBudget);
      if (type) {
        const e = spawnFromPortal(world, 1, type);
        if (e) {
          n.eastBudget -= THREAT.weights[type] ?? 1;
          n.spawned += 1;
        }
      } else {
        n.eastBudget = 0;
      }
      const budgetNow = Math.max(1, n.eastBudget);
      n.eastTimer = Math.min(9, Math.max(3, 46 / budgetNow)) * (0.75 + Math.random() * 0.5);
    }
  }
}

function findBlockingWall(world: World, e: Enemy): Structure | null {
  const dir = Math.sign(0 - e.x) || 1;
  let best: Structure | null = null;
  let bestDist = Infinity;
  for (const s of world.structures) {
    if (s.kind !== 'wall' || s.level <= 0 || s.hp <= 0) continue;
    const ahead = (s.x - e.x) * dir;
    if (ahead <= 0 || ahead > 700) continue;
    if (ahead < bestDist) {
      best = s;
      bestDist = ahead;
    }
  }
  return best;
}

function findGroundCoin(world: World, x: number, radius: number) {
  let best: World['coins'][number] | null = null;
  let bestDist = radius;
  for (const c of world.coins) {
    if (c.heldBy !== null || !c.settled) continue;
    const dist = Math.abs(c.x - x);
    if (dist < bestDist) {
      best = c;
      bestDist = dist;
    }
  }
  return best;
}

function fleeToPortal(world: World, e: Enemy, dt: number, speed: number): void {
  const targetX = e.fromX;
  const dir = Math.sign(targetX - e.x) || 1;
  e.facing = dir > 0 ? 1 : -1;
  e.x += dir * speed * dt;
  e.state = 'flee';
  e.anim += dt * 10;
  if (Math.abs(e.x - targetX) < 26 || Math.abs(e.x) > 5750) {
    if (e.carryingCrown) {
      triggerDefeat(world, e);
      return;
    }
    if (e.grabHermitId !== null) {
      const hermit = world.hermits.find((h) => h.id === e.grabHermitId);
      if (hermit) {
        hermit.state = 'captured';
        hermit.x = hermit.hutX;
        hermit.y = VIEW.groundY;
        e.grabHermitId = null;
        world.toasts.push({
          id: world.nextId++,
          text: '隐士被掳入魔渊，本局失去该高人',
          kind: 'bad',
          ttl: 5,
          maxTtl: 5,
        });
        if (world.toasts.length > 5) world.toasts.shift();
      }
    }
    if (e.carryingCoins > 0) {
      spawnVfx(world, 'dust', e.x, VIEW.groundY - 10, { color: '#2B1438', life: 0.4, size: 2 });
      e.carryingCoins = 0;
    }
    if (e.carryingMarrow > 0) {
      e.carryingMarrow = 0;
      spawnVfx(world, 'dust', e.x, VIEW.groundY - 10, { color: '#5B2C6F', life: 0.5, size: 3 });
    }
    e.gone = true;
  }
}

function triggerDefeat(world: World, e: Enemy): void {
  if (world.status === 'defeat' || world.status === 'victory') return;
  world.status = 'defeat';
  world.defeat = {
    day: world.time.day,
    reason: '护道金印被魔物夺入魔渊，道统倾覆',
    elapsed: world.elapsed,
  };
  world.crown.carrierId = null;
  world.crown.dropped = false;
  e.gone = true;
}

function moveToward(e: Enemy, targetX: number, speed: number, dt: number): boolean {
  const dx = targetX - e.x;
  if (Math.abs(dx) < 4) return true;
  e.facing = dx > 0 ? 1 : -1;
  e.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
  e.anim += dt * 9;
  return false;
}

function attackPlayer(world: World, e: Enemy, bus: EventBus): void {
  if (e.attackCooldown > 0) return;
  e.attackCooldown = (ENEMY[e.type]?.interval ?? 1.1) * 1.4;
  e.state = 'attack';
  e.stateTime = 0;
  hurtPlayer(world, bus, e.x);
}

function updateFloater(world: World, e: Enemy, dt: number, bus: EventBus): void {
  const speed = ENEMY.floater.speed;

  // v0.3：抓走马背上的隐士
  if (e.grabHermitId !== null) {
    const hermit = world.hermits.find((h) => h.id === e.grabHermitId);
    if (!hermit) {
      e.grabHermitId = null;
      e.state = 'march';
      return;
    }
    const dir = Math.sign(e.fromX - e.x) || 1;
    e.facing = dir > 0 ? 1 : -1;
    e.x += dir * speed * 0.85 * dt;
    e.y = VIEW.groundY - 82 + Math.sin(world.elapsed * 3) * 4;
    hermit.state = 'captured';
    hermit.x = e.x;
    hermit.y = e.y + 4;
    e.state = 'carry';
    e.anim += dt * 9;
    if (Math.abs(e.x - e.fromX) < 34) {
      hermit.state = 'captured';
      hermit.x = hermit.hutX;
      hermit.y = VIEW.groundY;
      e.grabHermitId = null;
      e.gone = true;
      bus.toast('摄魂魔蝠将隐士掳入魔渊', 'bad');
    }
    return;
  }

  if (e.grabTargetId !== null) {
    const d = world.disciples.find((x) => x.id === e.grabTargetId);
    if (!d || d.gone) {
      e.grabTargetId = null;
      e.state = 'march';
      return;
    }
    const dir = Math.sign(e.fromX - e.x) || 1;
    e.facing = dir > 0 ? 1 : -1;
    e.x += dir * speed * 0.9 * dt;
    e.y = VIEW.groundY - 78 + Math.sin(world.elapsed * 3) * 4;
    d.x = e.x;
    d.y = e.y + 4;
    e.state = 'carry';
    e.anim += dt * 8;
    if (Math.abs(e.x - e.fromX) < 34) {
      d.gone = true;
      d.state = 'dead';
      d.stateTime = 0;
      busySquadsLocal(world);
      e.grabTargetId = null;
      e.gone = true;
      bus.toast('摄魂魔蝠将弟子掳入魔渊', 'bad');
    }
    return;
  }

  // v0.3：优先抢夺掌门护送的隐士
  const carriedHermit = world.hermits.find(
    (h) => h.id === world.player.carryingHermitId && h.state === 'riding',
  );
  e.y = VIEW.groundY - 80 + Math.sin(world.elapsed * 2.4 + e.id) * 6;
  if (carriedHermit) {
    moveToward(e, world.player.x, speed, dt);
    e.state = 'grab';
    if (Math.abs(e.x - world.player.x) < 16) {
      e.grabHermitId = carriedHermit.id;
      carriedHermit.state = 'captured';
      carriedHermit.x = e.x;
      world.player.carryingHermitId = null;
      e.stateTime = 0;
      bus.sfx('hurt', e.x);
      bus.shake(2.0);
      bus.toast('摄魂魔蝠抓走了隐士！截杀魔蝠可营救', 'bad');
      spawnVfx(world, 'spark', e.x, e.y, { color: '#6B1D3B', life: 0.5, size: 4 });
    }
    return;
  }

  // 寻找可掳走的弟子（优先无屋顶哨台上的御剑弟子）
  let target: World['disciples'][number] | null = null;
  let bestWeight = 800;
  for (const d of world.disciples) {
    if (d.gone || d.role === 'vagrant' || d.role === 'knight') continue;
    let weight = Math.abs(d.x - e.x);
    if (d.towerId) {
      const t = getStructure(world, d.towerId);
      if (t && t.level >= 3) continue;
      weight -= 160;
    }
    if (weight < bestWeight) {
      bestWeight = weight;
      target = d;
    }
  }

  e.y = VIEW.groundY - 80 + Math.sin(world.elapsed * 2.4 + e.id) * 6;
  if (target) {
    moveToward(e, target.x, speed, dt);
    e.state = 'grab';
    if (Math.abs(e.x - target.x) < 12) {
      e.grabTargetId = target.id;
      e.stateTime = 0;
      bus.sfx('hurt', e.x);
      spawnVfx(world, 'spark', e.x, e.y, { color: '#6B1D3B', life: 0.4, size: 3 });
    }
  } else {
    moveToward(e, Math.sign(0 - e.x) * 380, speed * 0.7, dt);
    e.state = 'march';
  }
}

function busySquadsLocal(world: World): void {
  for (const sq of world.squads) {
    sq.archerIds = sq.archerIds.filter((id) =>
      world.disciples.some((d) => d.id === id && !d.gone && d.squadId === sq.id),
    );
  }
}

function findMarrowDrop(world: World, x: number, radius: number) {
  let best: World['marrowDrops'][number] | null = null;
  let bestDist = radius;
  for (const d of world.marrowDrops) {
    if (d.claimedBy !== null || !d.settled) continue;
    const dist = Math.abs(d.x - x);
    if (dist < bestDist) {
      best = d;
      bestDist = dist;
    }
  }
  return best;
}

/** v0.3 噬灵魔母：每 7s 产 2 只小妖 */
function updateBreeder(world: World, e: Enemy, dt: number, bus: EventBus): void {
  e.spawnCooldown -= dt;
  if (e.spawnCooldown > 0) return;
  e.spawnCooldown = ENEMY.breeder.spawnInterval;
  if (world.enemies.length > MAX_ENEMIES - 2) return;
  for (let i = 0; i < ENEMY.breeder.spawnCount; i++) {
    const spawn = makeEnemy(world, 'greedling', e.x + (i === 0 ? -14 : 14) + (Math.random() - 0.5) * 6);
    spawn.fromX = e.fromX;
    spawn.state = 'march';
    spawn.attackCooldown = 0.5;
    spawnVfx(world, 'spark', spawn.x, VIEW.groundY - 12, {
      color: '#6B1D3B',
      life: 0.6,
      size: 3,
    });
  }
  spawnVfx(world, 'ring', e.x, VIEW.groundY - 18, { color: '#7A3B8F', life: 0.7, size: 8 });
  bus.sfx('spawn', e.x);
}

/** v0.3 镇狱魔将：蓄力冲锋撞墙并震落守军 */
function updateCrusherCharge(world: World, e: Enemy, dt: number, bus: EventBus): boolean {
  if (e.state !== 'charge') return false;
  const dir = Math.sign(e.targetX - e.x) || 1;
  e.facing = dir > 0 ? 1 : -1;
  e.x += dir * ENEMY.crusher.chargeSpeed * dt;
  e.anim += dt * 14;
  const hitWall =
    Math.abs(e.targetX - e.x) < 16 ||
    world.structures.some(
      (s) => s.kind === 'wall' && s.level > 0 && s.hp > 0 && Math.abs(s.x - e.x) < 26,
    ) ||
    e.stateTime > 2.4;
  if (!hitWall) return true;

  const wall = world.structures.find(
    (s) => s.kind === 'wall' && s.level > 0 && s.hp > 0 && Math.abs(s.x - e.x) < 40,
  );
  if (wall) {
    damageStructure(world, wall, ENEMY.crusher.chargeDamage, bus);
    let dismounted = 0;
    for (const d of world.disciples) {
      if (d.gone || !d.towerId) continue;
      const tower = getStructure(world, d.towerId);
      if (tower && Math.abs(tower.x - wall.x) < 120) {
        d.towerId = null;
        d.state = 'flee';
        d.stateTime = 0;
        d.targetX = d.x - Math.sign(wall.x) * 46;
        dismounted += 1;
      }
    }
    spawnVfx(world, 'ring', wall.x, VIEW.groundY - 20, { color: '#E63946', life: 0.8, size: 12 });
    bus.shake(3.0);
    bus.rumble(0.8, 220);
    bus.toast(
      `镇狱魔将撞阵：阵墙 -${ENEMY.crusher.chargeDamage}${dismounted > 0 ? `，${dismounted} 名御剑被震落` : ''}`,
      'bad',
    );
  }
  e.state = 'march';
  e.stateTime = 0;
  e.spawnCooldown = ENEMY.crusher.chargeInterval;
  e.attackCooldown = 1.0;
  return true;
}

export function updateEnemies(world: World, dt: number, bus: EventBus): void {
  const phase = world.time.phase;
  const tribulation = world.tribulation.active;
  const isNight = phase === 'night';
  // 劫潮期间即使白昼，魔物也持续围攻
  const hostile = isNight || tribulation;

  updatePortalThreats(world, dt, bus);
  if (isNight) spawnTick(world, dt);

  for (const e of world.enemies) {
    if (e.gone) {
      e.stateTime += dt;
      continue;
    }
    e.stateTime += dt;
    e.anim += dt;
    if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
    e.attackCooldown = Math.max(0, e.attackCooldown - dt);
    if (e.type === 'crusher') e.spawnCooldown = Math.max(0, e.spawnCooldown - dt);
    const speed = ENEMY[e.type]?.speed ?? 80;

    if (!hostile) {
      if (e.grabTargetId !== null) {
        const d = world.disciples.find((x) => x.id === e.grabTargetId);
        if (d && !d.gone) d.x = e.x;
      }
      if (e.grabHermitId !== null) {
        const hermit = world.hermits.find((h) => h.id === e.grabHermitId);
        if (hermit) {
          hermit.x = e.x;
          hermit.y = e.y;
        }
      }
      fleeToPortal(world, e, dt, speed * 1.2);
      continue;
    }

    if (e.flying) {
      updateFloater(world, e, dt, bus);
      continue;
    }

    if (e.type === 'breeder') updateBreeder(world, e, dt, bus);

    // 夺印撤离
    if (e.carryingCrown) {
      fleeToPortal(world, e, dt, speed * 1.15);
      if (world.crown.carrierId === e.id) {
        world.crown.x = e.x;
        world.crown.y = VIEW.groundY - 22;
      }
      if (world.status === 'defeat') return;
      continue;
    }

    if (e.carryingCoins > 0 || e.carryingMarrow > 0) {
      fleeToPortal(world, e, dt, speed * 1.1);
      continue;
    }

    // 抢夺道印
    const crown = world.crown;
    if (crown.dropped && crown.carrierId === null) {
      if (Math.abs(crown.x - e.x) < 10) {
        e.carryingCrown = true;
        crown.carrierId = e.id;
        e.state = 'steal';
        e.stateTime = 0;
        e.facing = crown.x > e.x ? 1 : -1;
        bus.toast('护道金印被魔物夺得！速速截杀夺回', 'bad');
        bus.sfx('crownLost', e.x);
        bus.shake(2.5);
        continue;
      }
      moveToward(e, crown.x, speed, dt);
      e.state = 'steal';
      continue;
    }

    // 顺手牵羊：拾取地上灵石
    const coin = findGroundCoin(world, e.x, 120);
    if (coin) {
      if (Math.abs(coin.x - e.x) < 8) {
        e.carryingCoins += coin.value;
        const idx = world.coins.indexOf(coin);
        if (idx >= 0) world.coins.splice(idx, 1);
        e.state = 'steal';
        e.stateTime = 0;
        continue;
      }
      moveToward(e, coin.x, speed, dt);
      e.state = 'steal';
      continue;
    }

    // v0.3：抢夺极品灵髓
    const marrow = findMarrowDrop(world, e.x, 140);
    if (marrow) {
      if (Math.abs(marrow.x - e.x) < 9) {
        e.carryingMarrow += 1;
        marrow.claimedBy = e.id;
        const idx = world.marrowDrops.indexOf(marrow);
        if (idx >= 0) world.marrowDrops.splice(idx, 1);
        e.state = 'steal';
        e.stateTime = 0;
        bus.toast('魔物抢走了极品灵髓！截杀可夺回', 'bad');
        continue;
      }
      moveToward(e, marrow.x, speed, dt);
      e.state = 'steal';
      continue;
    }

    // 攻击掌门
    const p = world.player;
    if (Math.abs(p.x - e.x) < 22) {
      attackPlayer(world, e, bus);
      e.facing = p.x > e.x ? 1 : -1;
      continue;
    }

    // 攻击弟子
    const d = nearestDisciple(world, e.x, 24);
    if (d) {
      if (e.attackCooldown <= 0) {
        hitDisciple(world, d, ENEMY[e.type]?.damage ?? 10, bus);
        e.attackCooldown = ENEMY[e.type]?.interval ?? 1.1;
        e.state = 'attack';
        e.stateTime = 0;
        e.facing = d.x > e.x ? 1 : -1;
      }
      continue;
    }

    // 镇狱魔将蓄力冲锋
    if (e.type === 'crusher') {
      if (updateCrusherCharge(world, e, dt, bus)) continue;
      const ahead = findBlockingWall(world, e);
      if (ahead && e.spawnCooldown <= 0 && Math.abs(ahead.x - e.x) < 250) {
        const side = Math.sign(ahead.x) || 1;
        e.state = 'charge';
        e.stateTime = 0;
        e.spawnCooldown = ENEMY.crusher.chargeInterval;
        e.targetX = ahead.x + side * 16;
        e.facing = Math.sign(e.targetX - e.x) > 0 ? 1 : -1;
        spawnVfx(world, 'dust', e.x, VIEW.groundY - 6, { color: '#7A3B8F', life: 0.7, size: 6 });
        bus.toast('镇狱魔将蓄力冲锋，注意守军被震落！', 'warn');
        bus.sfx('hurt', e.x);
        continue;
      }
    }

    // 攻击阵墙
    const wall = findBlockingWall(world, e);
    if (wall) {
      const side = Math.sign(wall.x) || 1;
      const attackX = wall.x + side * 16;
      const dirToWall = Math.sign(attackX - e.x) || 1;
      if (Math.abs(e.x - attackX) < 8) {
        e.state = 'attack';
        e.stateTime = 0;
        e.facing = dirToWall > 0 ? -1 : 1;
        if (e.attackCooldown <= 0) {
          damageStructure(world, wall, ENEMY[e.type]?.damage ?? 10, bus);
          e.attackCooldown = ENEMY[e.type]?.interval ?? 1.1;
          if (e.type === 'breeder') bus.shake(1.2);
        }
      } else {
        moveToward(e, attackX, speed, dt);
        e.state = 'march';
      }
      continue;
    }

    // 无阻挡：向山门推进
    const targetX = e.x > 0 ? 26 : -26;
    if (Math.abs(e.x - targetX) > 6) {
      moveToward(e, targetX, speed, dt);
      e.state = 'march';
    } else {
      const target = nearestDisciple(world, e.x, 160);
      if (target) moveToward(e, target.x, speed, dt);
      else if (Math.abs(p.x - e.x) < 200) moveToward(e, p.x, speed, dt);
      e.state = 'march';
    }
  }

  world.enemies = world.enemies.filter((e) => !e.gone || e.stateTime < 1.2);
}

/** 黎明：残余魔物逃回魔渊；被抓隐士脱困，灵髓掉落在地 */
export function dawnRetreat(world: World): void {
  world.night.active = false;
  world.night.westBudget = 0;
  world.night.eastBudget = 0;
  for (const e of world.enemies) {
    if (e.gone) continue;
    e.state = 'flee';
    e.carryingCoins = 0;
    if (e.carryingMarrow > 0) {
      const drops = e.carryingMarrow;
      e.carryingMarrow = 0;
      for (let i = 0; i < drops; i++) {
        world.marrowDrops.push({
          id: world.nextId++,
          x: e.x,
          y: VIEW.groundY - 20,
          vy: -40,
          age: 0,
          settled: false,
          claimedBy: null,
        });
      }
    }
    if (e.grabTargetId !== null) {
      const d = world.disciples.find((x) => x.id === e.grabTargetId);
      if (d && !d.gone) {
        d.x = e.x;
        d.y = VIEW.groundY;
      }
      e.grabTargetId = null;
    }
    if (e.grabHermitId !== null) {
      const hermit = world.hermits.find((h) => h.id === e.grabHermitId);
      if (hermit && hermit.state === 'captured') {
        hermit.state = 'wandering';
        hermit.x = e.x;
        hermit.y = VIEW.groundY;
      }
      e.grabHermitId = null;
    }
  }
}

export function checkOutcome(world: World, bus: EventBus): void {
  if (world.status !== 'playing' && world.status !== 'paused') return;

  if (world.boat.activated && world.boat.sailTimer <= 0) {
    world.status = 'victory';
    world.victory = {
      day: world.time.day,
      elapsed: world.elapsed,
      disciples: world.disciples.filter((d) => !d.gone && d.role !== 'vagrant').length,
      portalsDestroyed: world.stats.portalsDestroyed,
      coinsEarned: world.stats.coinsEarned,
    };
    bus.sfx('victory');
    bus.toast('御舟渡海 · 初境圆满', 'good');
  }
}

export function tickBoat(world: World, dt: number): void {
  if (world.boat.activated && world.boat.sailTimer > 0) {
    world.boat.sailTimer = Math.max(0, world.boat.sailTimer - dt);
  }
}

export function nightRemaining(world: World): number {
  return Math.max(0, DAY.length - world.time.phaseTime);
}
