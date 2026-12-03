import { VIEW } from '../../config/balance';
import { TUNING } from '../../config/tuning';
import type { EventBus } from '../EventBus';
import type { DamageSource, Disciple, Enemy, Projectile, ToolKind, Wildlife, World } from '../types';
import { spawnCoin, spawnMarrowDrop, spawnTool, spawnVfx } from '../WorldState';

const ROLE_TOOL: Partial<Record<Disciple['role'], ToolKind>> = {
  archer: 'sword',
  builder: 'hammer',
  farmer: 'hoe',
  knight: 'shield',
};

export function damageWildlife(world: World, w: Wildlife, dmg: number, bus: EventBus): void {
  if (w.gone) return;
  w.hp -= dmg;
  w.state = 'flee';
  w.timer = 1.4;
  spawnVfx(world, 'blood', w.x, VIEW.groundY - 8, { color: '#9B2226', life: 0.35, size: 1.5 });
  if (w.hp <= 0) {
    w.gone = true;
    w.state = 'dead';
    spawnCoin(world, w.x, VIEW.groundY - 12, w.loot);
    bus.sfx('hit', w.x);
    spawnVfx(world, 'dust', w.x, VIEW.groundY - 6, { color: '#EDE6D6', life: 0.5, size: 2 });
  }
}

/** 伤害来源影响镇狱魔将的正面减伤：仅远程投射物被减免 40% */
export function damageEnemy(
  world: World,
  e: Enemy,
  dmg: number,
  bus: EventBus,
  source: DamageSource = 'melee',
): void {
  if (e.gone) return;
  let final = dmg;
  if (e.type === 'crusher' && source === 'projectile' && e.armorReduction > 0) {
    final = dmg * (1 - e.armorReduction);
    spawnVfx(world, 'spark', e.x, VIEW.groundY - 26, { color: '#9CA3AF', life: 0.28, size: 2 });
  }
  e.hp -= final;
  e.flash = TUNING.cameraAndJuice.hitFlashDurationMs / 1000;
  spawnVfx(world, 'blood', e.x, e.flying ? VIEW.groundY - 95 : VIEW.groundY - 14, {
    color: '#FF2A4B',
    life: 0.3,
    size: 1.5,
  });
  bus.sfx('hit', e.x);

  // 铁面魔卒面具碎裂：银灰碎片 + 40ms 微顿帧
  if (e.type === 'masked' && e.hp <= 24 && e.hp > 0) {
    e.type = 'greedling';
    e.maxHp = 24;
    e.hp = 24;
    world.hitstop = Math.max(world.hitstop, TUNING.cameraAndJuice.maskBreakHitstopMs / 1000);
    for (let i = 0; i < 5; i++) {
      spawnVfx(world, 'spark', e.x, VIEW.groundY - 18, {
        color: '#9CA3AF',
        life: 0.6,
        size: 2,
        vx: (Math.random() - 0.5) * 120,
        vy: -40 - Math.random() * 60,
        gravity: 140,
      });
    }
    bus.shake(TUNING.cameraAndJuice.screenShakePresets.maskBreak.amplitudePx, 90);
    bus.rumble(0.35, 90);
    bus.toast('铁面魔卒面具碎裂，退化为噬灵小魔', 'info');
  }

  if (e.hp <= 0) killEnemy(world, e, bus);
}

export function killEnemy(world: World, e: Enemy, bus: EventBus): void {
  e.gone = true;
  e.hp = 0;
  e.state = 'dead';
  e.stateTime = 0;
  world.stats.enemiesKilled += 1;
  spawnVfx(world, 'dust', e.x, VIEW.groundY - 10, { color: '#2B1438', life: 0.5, size: 3 });

  if (e.carryingCoins > 0) {
    for (let i = 0; i < e.carryingCoins; i++) {
      spawnCoin(world, e.x + (Math.random() - 0.5) * 14, VIEW.groundY - 20, 1);
    }
    e.carryingCoins = 0;
  }

  // v0.3：夺回被魔物抢走的极品灵髓
  if (e.carryingMarrow > 0) {
    for (let i = 0; i < e.carryingMarrow; i++) {
      spawnMarrowDrop(world, e.x + (Math.random() - 0.5) * 10, VIEW.groundY - 26);
    }
    e.carryingMarrow = 0;
    bus.toast('夺回被魔物抢走的极品灵髓', 'good');
  }

  // v0.3：营救被摄魂魔蝠抓走的隐士
  if (e.grabHermitId !== null) {
    const hermit = world.hermits.find((h) => h.id === e.grabHermitId);
    if (hermit) {
      hermit.state = 'wandering';
      hermit.x = e.x;
      hermit.y = VIEW.groundY;
      bus.toast('隐士自魔爪脱困，速去接应', 'warn');
      spawnVfx(world, 'ring', e.x, VIEW.groundY - 20, { color: '#E9C46A', life: 0.8, size: 7 });
    }
    e.grabHermitId = null;
  }

  if (e.carryingCrown) {
    e.carryingCrown = false;
    const c = world.crown;
    c.dropped = true;
    c.carrierId = null;
    c.x = e.x;
    c.y = VIEW.groundY - 24;
    c.vy = -30;
    c.settled = false;
    bus.toast('夺印魔物伏诛，护道金印坠落于地', 'good');
    bus.sfx('crownBack', e.x);
  }

  if (e.grabTargetId !== null) {
    const d = world.disciples.find((x) => x.id === e.grabTargetId);
    if (d && !d.gone) {
      d.x = e.x;
      d.y = VIEW.groundY;
      d.state = 'flee';
      d.stateTime = 0;
      d.targetX = 0;
    }
    e.grabTargetId = null;
  }
}

/** 弟子被魔物击中：先吃护罩/护体灵丹，再掉法器 → 退化为外门杂役 */
export function hitDisciple(world: World, d: Disciple, dmg: number, bus: EventBus): void {
  if (d.gone) return;

  // v0.3 玄水护罩
  if (d.shieldHp > 0 && d.shieldTimer > 0) {
    const absorbed = Math.min(d.shieldHp, dmg);
    d.shieldHp -= absorbed;
    dmg -= absorbed;
    spawnVfx(world, 'shield', d.x, VIEW.groundY - 18, { color: '#7CE8D8', life: 0.3, size: 4 });
    if (dmg <= 0) return;
  }

  // v0.3 护体灵丹：抵挡一次缴械 / 击倒
  if (d.pillBuff) {
    d.pillBuff = false;
    spawnVfx(world, 'heal', d.x, VIEW.groundY - 22, { color: '#FFB86B', life: 0.6, size: 4 });
    bus.sfx('hit', d.x);
    bus.toast('护体灵丹碎裂，弟子免于被缴械', 'good');
    return;
  }

  if (d.role === 'knight') {
    if (d.carry > 0) {
      d.carry -= 1;
      spawnVfx(world, 'ring', d.x, VIEW.groundY - 16, { color: '#FFD700', life: 0.5, size: 6 });
      bus.sfx('hit', d.x);
      return;
    }
    d.hp -= dmg;
    if (d.hp > 0) return;
  }

  // 掉落法器并退化为杂役
  const tool = ROLE_TOOL[d.role];
  if (tool) spawnTool(world, d.x, tool);
  if (d.role !== 'peasant' && d.role !== 'vagrant') {
    if (world.time.phase === 'dusk' || world.time.phase === 'night') {
      world.stats.discipleDeaths += 1;
    }
    bus.toast('弟子法器被夺，退为外门杂役', 'warn');
  }
  d.role = 'peasant';
  d.hp = 1;
  d.maxHp = 1;
  d.state = 'flee';
  d.stateTime = 0;
  d.towerId = null;
  d.squadId = null;
  d.carry = 0;
  d.task = null;
  d.targetId = null;
  d.targetX = d.x + (d.x > 0 ? -60 : 60);
  busySquads(world);
}

export function busySquads(world: World): void {
  for (const sq of world.squads) {
    const alive = sq.archerIds.filter((id) => world.disciples.some((d) => d.id === id && !d.gone && d.squadId === sq.id));
    sq.archerIds = alive;
    const knightAlive = world.disciples.some((d) => d.id === sq.knightId && !d.gone && d.role === 'knight');
    if (!knightAlive && sq.state !== 'return') {
      sq.state = 'return';
      sq.retreat = true;
      for (const a of world.disciples) {
        if (a.squadId === sq.id) {
          a.squadId = null;
          a.state = 'flee';
          a.stateTime = 0;
          a.targetX = 0;
        }
      }
    }
  }
  world.squads = world.squads.filter((sq) => sq.state !== 'return' || sq.archerIds.length > 0);
}

export function fireSword(
  world: World,
  x: number,
  y: number,
  targetId: number,
  damage: number,
  tx: number,
  ty: number,
  ownerId: number,
): void {
  const dx = tx - x;
  const dy = ty - y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const speed = 400;
  const p: Projectile = {
    id: world.nextId++,
    kind: 'sword',
    x,
    y,
    tx,
    ty,
    vx: (dx / dist) * speed,
    vy: (dy / dist) * speed,
    damage,
    life: 1.6,
    maxLife: 1.6,
    ownerId,
    targetId,
    splash: 0,
    anim: 0,
    pierce: 0,
    source: 'projectile',
  };
  world.projectiles.push(p);
  world.vfx.push({
    id: world.nextId++,
    kind: 'spark',
    x,
    y,
    vx: 0,
    vy: 0,
    life: 0.18,
    maxLife: 0.18,
    size: 2,
    color: '#A8E6CF',
    gravity: 0,
  });
}

export function updateProjectiles(world: World, dt: number, bus: EventBus): void {
  for (let i = world.projectiles.length - 1; i >= 0; i--) {
    const p = world.projectiles[i]!;
    p.life -= dt;
    p.anim += dt;

    const enemy = world.enemies.find((e) => e.id === p.targetId && !e.gone);
    const wild = world.wildlife.find((w) => w.id === p.targetId && !w.gone);
    if (enemy) {
      p.tx = enemy.x;
      p.ty = enemy.flying ? VIEW.groundY - 95 : VIEW.groundY - 10;
    } else if (wild) {
      p.tx = wild.x;
      p.ty = VIEW.groundY - (wild.type === 'rabbit' ? 4 : 12);
    }

    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist < (p.kind === 'siege' ? 14 : 10)) {
      if (p.kind === 'siege') {
        // 重箭穿透：落点 55px 内至多 3 名魔物，对噬灵魔母 1.5×
        const hitList = world.enemies
          .filter((e) => !e.gone && Math.abs(e.x - p.tx) <= p.splash)
          .sort((a, b) => Math.abs(a.x - p.tx) - Math.abs(b.x - p.tx))
          .slice(0, Math.max(1, p.pierce));
        for (const e of hitList) {
          damageEnemy(world, e, p.damage * (e.type === 'breeder' ? 1.5 : 1), bus, 'siege');
          spawnVfx(world, 'spark', e.x, e.flying ? VIEW.groundY - 90 : VIEW.groundY - 20, {
            color: '#E9C46A',
            life: 0.35,
            size: 3,
          });
        }
        spawnVfx(world, 'ring', p.tx, p.ty, { color: '#E9C46A', life: 0.5, size: 8 });
        world.projectiles.splice(i, 1);
        continue;
      }
      if (enemy) {
        damageEnemy(world, enemy, p.damage, bus, 'projectile');
        // 飞剑命中：6px 击退 + 2 颗紫黑碎屑
        enemy.x += Math.sign(p.vx || 1) * 6;
        for (let k = 0; k < 2; k++) {
          spawnVfx(world, 'spark', enemy.x, enemy.flying ? VIEW.groundY - 95 : VIEW.groundY - 14, {
            color: k === 0 ? '#2B1438' : '#7A3B8F',
            life: 0.3,
            size: 1,
            vx: (Math.random() - 0.5) * 60,
            vy: -20 - Math.random() * 30,
            gravity: 90,
          });
        }
      } else if (wild) {
        damageWildlife(world, wild, p.damage, bus);
      }
      world.projectiles.splice(i, 1);
      continue;
    }
    const speed = p.kind === 'siege' ? 300 : 430;
    p.x += (dx / Math.max(1, dist)) * speed * dt;
    p.y += (dy / Math.max(1, dist)) * speed * dt;
    p.vx = dx;
    p.vy = dy;

    if (p.life <= 0) world.projectiles.splice(i, 1);
  }
}
