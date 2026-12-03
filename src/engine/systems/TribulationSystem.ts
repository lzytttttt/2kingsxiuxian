/**
 * v0.3 雷劫系统：筑基演出（tier1）与主动金丹雷劫博弈（tier2）。
 * 从 BuildingSystem 拆出；负责天雷导引、劫潮、血月叠加与永久金丹道统结算。
 */
import { THREAT, TRIBULATION, VIEW } from '../../config/balance';
import { TUNING } from '../../config/tuning';
import type { EventBus } from '../EventBus';
import type { EnemyType, Structure, World } from '../types';
import { builtWalls, makeEnemy, spawnVfx } from '../WorldState';
import { hitDisciple } from './CombatCore';
import { damageStructure } from './DamageSystem';

const MAX_TRIBULATION_ENEMIES = 60;

function hallOf(world: World): Structure {
  return world.structures.find((s) => s.kind === 'hall')!;
}

function alivePortals(world: World): Structure[] {
  return world.structures.filter((s) => s.kind === 'portal' && !s.destroyed);
}

function outerWall(world: World): Structure | null {
  const walls = builtWalls(world);
  if (walls.length === 0) return null;
  let best = walls[0]!;
  for (const w of walls) {
    if (Math.abs(w.x) > Math.abs(best.x)) best = w;
  }
  return best;
}

/** 引雷八卦塔或已贴金符的阵墙可将天雷导向魔潮 */
export function hasLightningDefense(world: World): boolean {
  return (
    world.structures.some(
      (s) => s.kind === 'tower' && s.variant === 'thunder' && s.level >= 3 && s.buildTime <= 0,
    ) || world.structures.some((s) => s.kind === 'wall' && s.talisman && s.hp > 0)
  );
}

export function currentThreat(world: World): number {
  const day = world.time.day;
  const portals = alivePortals(world).length;
  return Math.floor(
    THREAT.base +
      THREAT.perDay * day +
      THREAT.perDayQuadratic * day * day +
      THREAT.perPortal * portals,
  );
}

export function bloodMoonMultiplier(world: World): number {
  const list = THREAT.bloodMoonMultipliers;
  const idx = Math.min(list.length - 1, Math.max(0, world.bloodMoonCount));
  return list[idx] ?? 2.25;
}

/** 劫潮威胁：当前夜间威胁 ×1.3（血月叠加时先计入血月倍率） */
export function tribulationWaveBudget(world: World): number {
  const base = currentThreat(world);
  const blood = world.tribulation.overlapBloodMoon ? bloodMoonMultiplier(world) : 1;
  return Math.floor(base * blood * TRIBULATION.waveMultiplier);
}

function pickType(world: World, budget: number): EnemyType {
  const day = world.time.day;
  const opts: { type: EnemyType; weight: number }[] = [{ type: 'greedling', weight: 1 }];
  if (day >= THREAT.maskedUnlockDay) opts.push({ type: 'masked', weight: 3 });
  if (day >= THREAT.floaterUnlockDay) opts.push({ type: 'floater', weight: 6 });
  if (day >= THREAT.breederUnlockDay) opts.push({ type: 'breeder', weight: 14 });
  if (day >= THREAT.crusherUnlockDay) opts.push({ type: 'crusher', weight: 12 });
  const affordable = opts.filter((o) => o.weight <= budget);
  if (affordable.length === 0) return 'greedling';
  return affordable[Math.floor(Math.random() * affordable.length)]!.type;
}

/** 劫潮：按预算从东西魔隙吐出魔物（无视昼夜，持续围攻） */
export function spawnTribulationWave(world: World, bus: EventBus, budget: number): number {
  const portals = alivePortals(world);
  if (portals.length === 0) return 0;
  let remaining = budget;
  let spawned = 0;
  let guard = 0;
  while (remaining > 0 && guard < 40 && world.enemies.length < MAX_TRIBULATION_ENEMIES) {
    guard += 1;
    const portal = portals[Math.floor(Math.random() * portals.length)]!;
    const type = pickType(world, remaining);
    const cost = THREAT.weights[type] ?? 1;
    if (cost > remaining && type !== 'greedling') {
      remaining = 0;
      break;
    }
    // 劫潮受灵气波动牵引：远离山门的魔隙会在宗门两翼撕开临时劫云
    const side = Math.sign(portal.x) || 1;
    const spawnX =
      Math.abs(portal.x) < 1600
        ? portal.x + side * (14 + Math.random() * 26)
        : side * (720 + Math.random() * 180);
    const e = makeEnemy(world, type, spawnX);
    e.fromX = portal.x;
    e.y = type === 'floater' ? VIEW.groundY - 80 : VIEW.groundY;
    e.attackCooldown = 0.4;
    remaining -= cost;
    spawned += 1;
    spawnVfx(world, 'ring', spawnX, type === 'floater' ? e.y : VIEW.groundY - 10, {
      color: '#8B3FA8',
      life: 0.7,
      size: 10,
    });
    spawnVfx(world, 'spark', e.x, e.y - 20, { color: '#FF2A4B', life: 0.5, size: 3 });
  }
  if (spawned > 0) {
    bus.sfx('bloodMoon');
    bus.toast(`劫潮涌出 ${spawned} 只魔物，天雷将至`, 'bad');
  }
  return spawned;
}

/** v0.2 筑基雷劫演出：15s / 3 道天雷；v0.3 作为 tier1 保留 */
export function startTribulation(world: World, bus: EventBus): void {
  if (world.tribulation.active) return;
  const completed = world.tribulation.completedTiers ?? [];
  world.tribulation = {
    active: true,
    timer: 0,
    total: 15,
    bolts: 0,
    nextBolt: 1.2,
    tier: 1,
    overlapBloodMoon: false,
    completedTiers: completed,
    redirected: 0,
    wallHits: 0,
  };
  bus.toast('筑基雷劫降临，宗门渡劫升阶！', 'good');
  bus.sfx('thunder');
  bus.shake(1.2);
}

export function canStartGoldenTribulation(world: World): boolean {
  const hall = hallOf(world);
  return (
    world.hallLit &&
    hall.level >= 3 &&
    !world.tribulation.active &&
    !world.tribulation.completedTiers.includes(2)
  );
}

/** 主动金丹雷劫：投入 12 灵石开启 30s 高风险仪式 */
export function startGoldenTribulation(world: World, bus: EventBus): boolean {
  if (!canStartGoldenTribulation(world)) return false;
  const overlap = world.time.bloodMoon || world.time.bloodMoonNext;
  world.tribulation = {
    active: true,
    timer: 0,
    total: TRIBULATION.activeDuration,
    bolts: 0,
    nextBolt: 1.5,
    tier: 2,
    overlapBloodMoon: overlap,
    completedTiers: [...world.tribulation.completedTiers],
    redirected: 0,
    wallHits: 0,
  };
  const totalBudget = tribulationWaveBudget(world);
  spawnTribulationWave(world, bus, Math.floor(totalBudget * 0.35));
  bus.toast('金丹雷劫开启！三十息内守住宗门，天雷将落', 'bad');
  if (overlap) {
    bus.toast('血煞天劫！劫潮与血月叠加，成功后灵髓奖励翻倍', 'bad');
    bus.shake(TUNING.cameraAndJuice.screenShakePresets.bloodMoon.amplitudePx, 600);
  }
  bus.sfx('thunder');
  bus.shake(2.2, 500);
  return true;
}

function strikeEnemyCluster(world: World, bus: EventBus): boolean {
  const center = hallOf(world).x;
  let best: { x: number; score: number } | null = null;
  for (const e of world.enemies) {
    if (e.gone) continue;
    let neighbors = 0;
    for (const o of world.enemies) {
      if (!o.gone && Math.abs(o.x - e.x) < TRIBULATION.boltRadius) neighbors += 1;
    }
    const score = neighbors * 100 - Math.abs(e.x - center) * 0.02;
    if (!best || score > best.score) best = { x: e.x, score };
  }
  if (!best) return false;
  spawnVfx(world, 'lightning', best.x, VIEW.groundY - 90, {
    color: '#CFE8FF',
    life: 1.0,
    size: 46,
  });
  spawnVfx(world, 'ring', best.x, VIEW.groundY - 10, {
    color: '#9EC9E8',
    life: 0.8,
    size: 22,
  });
  let hit = 0;
  for (const e of world.enemies) {
    if (e.gone) continue;
    if (Math.abs(e.x - best.x) <= TRIBULATION.boltRadius) {
      e.attackCooldown = Math.max(e.attackCooldown, 1.5);
      e.flash = 0.1;
      const dmg = TRIBULATION.boltDamage * (e.flying ? 1.5 : 1);
      // 雷属性无视镇狱魔将护甲
      e.hp -= dmg;
      if (e.hp <= 0) {
        e.gone = true;
        e.hp = 0;
        e.state = 'dead';
        world.stats.enemiesKilled += 1;
        spawnVfx(world, 'dust', e.x, VIEW.groundY - 10, { color: '#2B1438', life: 0.5, size: 3 });
      }
      hit += 1;
    }
  }
  bus.sfx('thunder', best.x);
  bus.shake(2.0, 220);
  bus.toast(`天雷导引入阵，劈散 ${hit} 只魔物`, 'good');
  return true;
}

function strikeDefense(world: World, bus: EventBus): void {
  const wall = outerWall(world);
  if (wall) {
    damageStructure(world, wall, TRIBULATION.defenseDamage, bus);
    spawnVfx(world, 'lightning', wall.x, VIEW.groundY - 80, {
      color: '#CFE8FF',
      life: 0.9,
      size: 40,
    });
    bus.sfx('thunder', wall.x);
    bus.shake(2.4, 260);
    bus.toast('天雷无阵可导，最外层阵墙承受 60 点轰击', 'bad');
    return;
  }
  // 无墙：天雷劈向最近的守军（若也无人则只造成气机震慑）
  let target: World['disciples'][number] | null = null;
  let bestDist = 420;
  for (const d of world.disciples) {
    if (d.gone || d.role === 'vagrant') continue;
    const dist = Math.abs(d.x - world.player.x);
    if (dist < bestDist) {
      target = d;
      bestDist = dist;
    }
  }
  spawnVfx(world, 'lightning', (target?.x ?? world.player.x), VIEW.groundY - 80, {
    color: '#CFE8FF',
    life: 0.9,
    size: 44,
  });
  bus.sfx('thunder');
  bus.shake(2.6, 300);
  if (target) {
    hitDisciple(world, target, 30, bus);
    bus.toast('天雷击中无阵守护的弟子！', 'bad');
  } else {
    bus.toast('天雷击穿山门，气机震荡', 'bad');
    world.hitstop = Math.max(world.hitstop, 0.06);
  }
}

function finishGoldenTribulation(world: World, bus: EventBus): void {
  const t = world.tribulation;
  t.active = false;
  if (world.status === 'defeat') return;
  if (!t.completedTiers.includes(2)) t.completedTiers.push(2);
  world.daoFoundation = true;
  world.stats.tribulationsPassed += 1;
  const finalReward = t.overlapBloodMoon ? 2 : 1;
  const space = Math.max(0, 3 - world.player.marrow);
  const carried = Math.min(space, finalReward);
  world.player.marrow += carried;
  world.vault.marrow += finalReward - carried;
  world.stats.marrowCollected += finalReward;
  bus.sfx('victory');
  bus.shake(1.8, 500);
  bus.toast(
    `金丹雷劫已渡！道统晋升，御剑伤害 +25%，解锁天工坊与破阵弩车（灵髓 +${finalReward}）`,
    'good',
  );
  for (const d of world.disciples) {
    if (!d.gone) {
      spawnVfx(world, 'heal', d.x, VIEW.groundY - 30, {
        color: '#7CE8D8',
        life: 0.9,
        size: 3,
        vy: -18,
      });
    }
  }
}

export function updateTribulation(world: World, dt: number, bus: EventBus): void {
  const t = world.tribulation;
  if (!t.active) return;
  t.timer += dt;

  if (t.tier === 1) {
    const hall = hallOf(world);
    if (t.bolts < 3 && t.timer >= t.nextBolt) {
      t.bolts += 1;
      t.nextBolt = t.timer + 4.4;
      const offset = [-26, 8, 34][t.bolts - 1] ?? 0;
      spawnVfx(world, 'lightning', hall.x + offset, VIEW.groundY - 86, {
        color: '#CFE8FF',
        life: 1.15,
        size: 40,
      });
      spawnVfx(world, 'ring', hall.x + offset, VIEW.groundY - 8, {
        color: '#9EC9E8',
        life: 0.7,
        size: 12,
      });
      bus.sfx('thunder', hall.x);
      bus.shake(TUNING.cameraAndJuice.screenShakePresets.talismanWave.amplitudePx, 180);
      bus.rumble(0.5, 140);
      world.hitstop = Math.max(world.hitstop, 0.02);
    }
    if (t.timer >= t.total) {
      t.active = false;
      if (!t.completedTiers.includes(1)) t.completedTiers.push(1);
      bus.toast('筑基雷劫已渡，门人移速永久 +8%', 'good');
      for (const d of world.disciples) {
        if (!d.gone) {
          spawnVfx(world, 'heal', d.x, VIEW.groundY - 30, {
            color: '#7CE8D8',
            life: 0.9,
            size: 3,
            vy: -18,
          });
        }
      }
      spawnVfx(world, 'ring', hall.x, VIEW.groundY - 10, {
        color: '#7CE8D8',
        life: 1.4,
        size: 26,
      });
    }
    return;
  }

  // ── tier2 金丹雷劫 ──
  if (world.status !== 'playing' && world.status !== 'paused') {
    t.active = false;
    return;
  }
  // 防线尽毁或魔物闯入山门：道基受创，渡劫失败（不发奖励，不记完成）
  const breached = world.enemies.some((e) => !e.gone && !e.flying && Math.abs(e.x) < 90);
  if (t.timer > 2 && (builtWalls(world).length === 0 || breached)) {
    t.active = false;
    bus.sfx('defeat');
    bus.shake(3.2);
    bus.toast('魔潮闯入山门，金丹雷劫失败：道基受创，需重整防线再渡', 'bad');
    spawnVfx(world, 'lightning', hallOf(world).x, VIEW.groundY - 80, {
      color: '#B388FF',
      life: 1.2,
      size: 52,
    });
    return;
  }
  const strikes = Math.floor(TRIBULATION.activeDuration / TRIBULATION.boltInterval);
  if (t.bolts < strikes && t.timer >= t.nextBolt) {
    t.bolts += 1;
    t.nextBolt = t.timer + TRIBULATION.boltInterval;
    const remainingBudget = tribulationWaveBudget(world);
    spawnTribulationWave(world, bus, Math.max(1, Math.floor(remainingBudget * 0.15)));
    if (hasLightningDefense(world)) {
      t.redirected += 1;
      if (!strikeEnemyCluster(world, bus)) {
        bus.toast('天雷入阵，魔潮暂退，雷光散入阵眼', 'info');
      }
    } else {
      t.wallHits += 1;
      strikeDefense(world, bus);
    }
  }
  if (t.timer >= t.total) {
    finishGoldenTribulation(world, bus);
  }
}

/** 引雷八卦塔：每 2.4s 自动劈击最近魔物（浮空 1.5×） */
export function updateThunderTowers(world: World, dt: number, bus: EventBus): void {
  for (const tower of world.structures) {
    if (tower.kind !== 'tower' || tower.variant !== 'thunder' || tower.level < 3 || tower.buildTime > 0) {
      continue;
    }
    tower.timer -= dt;
    if (tower.timer > 0) continue;
    let target: World['enemies'][number] | null = null;
    let bestDist = 330;
    for (const e of world.enemies) {
      if (e.gone) continue;
      const dist = Math.abs(e.x - tower.x);
      if (dist < bestDist) {
        target = e;
        bestDist = dist;
      }
    }
    if (!target) {
      tower.timer = 0.4;
      continue;
    }
    tower.timer = 2.4;
    const dmg = 26 * (target.flying ? 1.5 : 1);
    target.hp -= dmg;
    target.flash = 0.08;
    target.attackCooldown = Math.max(target.attackCooldown, 0.5);
    spawnVfx(world, 'lightning', target.x, VIEW.groundY - (target.flying ? 95 : 20), {
      color: '#BFE3FF',
      life: 0.35,
      size: 18,
    });
    spawnVfx(world, 'spark', target.x, target.flying ? target.y : VIEW.groundY - 18, {
      color: '#E8F6FF',
      life: 0.3,
      size: 3,
    });
    if (target.hp <= 0) {
      target.gone = true;
      target.hp = 0;
      target.state = 'dead';
      world.stats.enemiesKilled += 1;
      spawnVfx(world, 'dust', target.x, VIEW.groundY - 10, { color: '#2B1438', life: 0.5, size: 3 });
    }
    bus.sfx('thunder', tower.x);
  }
}

export function tribulationActive(world: World): boolean {
  return world.tribulation.active;
}
