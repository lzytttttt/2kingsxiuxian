/**
 * v0.3 破阵弩车（灵能战车）：天工坊制造、阵修推送、重箭穿透与反攻魔隙。
 * 从 BuildingSystem 拆出的独立战斗子系统。
 */
import { SIEGE, VIEW } from '../../config/balance';
import type { EventBus } from '../EventBus';
import type { Projectile, SiegeUnit, World } from '../types';
import { outerWallX, spawnVfx } from '../WorldState';
import { damageStructure } from './DamageSystem';

export function hasSiegeOnSide(world: World, side: -1 | 1): boolean {
  return world.siegeUnits.some((u) => u.side === side && u.state !== 'destroyed');
}

export function createSiegeUnit(world: World, side: -1 | 1, x: number): SiegeUnit {
  const unit: SiegeUnit = {
    id: `siege_${side < 0 ? 'west' : 'east'}`,
    side,
    x,
    hp: SIEGE.hp,
    maxHp: SIEGE.hp,
    state: 'idle',
    crew: 0,
    fireCooldown: 1.2,
    anim: 0,
    targetX: x,
  };
  world.siegeUnits.push(unit);
  return unit;
}

function activeSquadSide(world: World, side: -1 | 1): World['squads'][number] | null {
  return (
    world.squads.find((sq) => sq.dir === side && sq.state !== 'return') ?? null
  );
}

function nearestPortal(world: World, side: -1 | 1): World['structures'][number] | null {
  const list = world.structures
    .filter((s) => s.kind === 'portal' && !s.destroyed && Math.sign(s.x) === side)
    .sort((a, b) => Math.abs(a.x) - Math.abs(b.x));
  return list[0] ?? null;
}

function crewCount(world: World, unit: SiegeUnit): number {
  let n = 0;
  for (const d of world.disciples) {
    if (d.gone || d.role !== 'builder') continue;
    if (d.taskKey !== `siege:${unit.id}`) continue;
    if (Math.abs(d.x - unit.x) <= 42) n += 1;
  }
  return Math.min(2, n);
}

function fireBolt(world: World, unit: SiegeUnit, targetId: number | null, tx: number, ty: number): void {
  const dx = tx - unit.x;
  const dy = ty - (VIEW.groundY - 30);
  const dist = Math.max(1, Math.hypot(dx, dy));
  const speed = 300;
  const p: Projectile = {
    id: world.nextId++,
    kind: 'siege',
    x: unit.x + unit.side * 26,
    y: VIEW.groundY - 30,
    tx,
    ty,
    vx: (dx / dist) * speed,
    vy: (dy / dist) * speed,
    damage: SIEGE.damage,
    life: 2.2,
    maxLife: 2.2,
    ownerId: 0,
    targetId,
    splash: 55,
    anim: 0,
    pierce: SIEGE.pierce,
    source: 'siege',
  };
  world.projectiles.push(p);
  world.stats.siegeShots += 1;
  spawnVfx(world, 'spark', p.x, p.y, { color: '#E9C46A', life: 0.35, size: 4 });
}

export function updateSiegeUnits(world: World, dt: number, bus: EventBus): void {
  for (const unit of world.siegeUnits) {
    if (unit.state === 'destroyed') continue;
    unit.anim += dt;
    unit.crew = crewCount(world, unit);
    unit.fireCooldown = Math.max(0, unit.fireCooldown - dt);

    const side = unit.side;
    const squad = activeSquadSide(world, side);
    const portal = nearestPortal(world, side);
    const wallX = outerWallX(world, side);
    const baseTarget = wallX !== null ? wallX - side * 92 : unit.x;
    const desired =
      squad && portal
        ? portal.x - side * SIEGE.advanceWithSquad
        : baseTarget;
    unit.targetX = desired;

    const dx = unit.targetX - unit.x;
    if (unit.crew > 0 && Math.abs(dx) > 3) {
      unit.x += Math.sign(dx) * Math.min(Math.abs(dx), SIEGE.speed * dt);
      unit.state = 'pushing';
    } else {
      unit.state = unit.fireCooldown <= 0 ? 'firing' : 'idle';
    }

    if (unit.fireCooldown > 0) continue;

    // 优先轰击射程内魔物，否则配合护法小队攻坚魔隙
    let target: World['enemies'][number] | null = null;
    let bestDist: number = SIEGE.range;
    for (const e of world.enemies) {
      if (e.gone) continue;
      const dist = Math.abs(e.x - unit.x);
      if (dist < bestDist) {
        bestDist = dist;
        target = e;
      }
    }
    if (target) {
      const ty = target.flying ? target.y : VIEW.groundY - 10;
      fireBolt(world, unit, target.id, target.x, ty);
      unit.fireCooldown = SIEGE.fireInterval;
      unit.state = 'firing';
      bus.sfx('crossbow', unit.x);
      continue;
    }
    if (squad && portal && Math.abs(unit.x - portal.x) < 330) {
      damageStructure(world, portal, SIEGE.portalDamage, bus);
      spawnVfx(world, 'spark', portal.x - side * 20, VIEW.groundY - 34, {
        color: '#F4D35E',
        life: 0.5,
        size: 4,
      });
      unit.fireCooldown = SIEGE.fireInterval;
      unit.state = 'firing';
      bus.sfx('crossbow', unit.x);
      continue;
    }
    unit.fireCooldown = 0.35;
  }
}

/** QA / 模拟：直接布设一台弩车（跳过工坊建造） */
export function debugDeploySiege(world: World, side: -1 | 1): SiegeUnit {
  const wallX = outerWallX(world, side);
  const x = wallX !== null ? wallX - side * 92 : side * 650;
  return createSiegeUnit(world, side, x);
}
