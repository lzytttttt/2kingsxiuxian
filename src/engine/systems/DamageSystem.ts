/**
 * v0.3 伤害与结构摧毁（从 BuildingSystem 拆出的低层模块）。
 * 被 BuildingCore / CombatWaveSystem / SiegeSystem / DiscipleAISystem 共用，避免循环依赖。
 */
import { VIEW } from '../../config/balance';
import { TUNING } from '../../config/tuning';
import type { EventBus } from '../EventBus';
import type { Structure, World } from '../types';
import { spawnMarrowDrop, spawnVfx } from '../WorldState';
import { damageEnemy } from './CombatCore';

/** 破墙 / 魔隙受击 / 摧毁；玄水护罩优先吸收伤害 */
export function damageStructure(world: World, s: Structure, damage: number, bus: EventBus): void {
  if (s.kind === 'cliff') return;
  if (s.kind !== 'portal' && s.level <= 0) return;
  if (s.kind === 'portal' && s.destroyed) return;

  let incoming = damage;
  if (s.shieldHp > 0 && s.shieldTimer > 0) {
    const absorbed = Math.min(s.shieldHp, incoming);
    s.shieldHp -= absorbed;
    incoming -= absorbed;
    if (absorbed > 0) {
      spawnVfx(world, 'shield', s.x, VIEW.groundY - 28, {
        color: '#7CE8D8',
        life: 0.35,
        size: 5,
      });
    }
    if (s.shieldHp <= 0) s.shieldHp = 0;
  }
  s.hp -= incoming;
  spawnVfx(world, 'spark', s.x + (Math.random() - 0.5) * 20, VIEW.groundY - 20 - Math.random() * 30, {
    color: s.kind === 'portal' ? '#9B2226' : '#D9A441',
    life: 0.35,
    size: 2,
  });

  // 镇魔金符引爆：110px 金色震波，击退 68px 并造成 40 范围伤害
  const scene = TUNING.sceneInteraction;
  if (s.talisman && s.hp > 0 && s.hp <= s.maxHp * scene.talismanWaveTriggerHpRatio) {
    s.talisman = false;
    bus.sfx('talismanWave', s.x);
    bus.shake(TUNING.cameraAndJuice.screenShakePresets.talismanWave.amplitudePx, 180);
    bus.rumble(0.7, 180);
    spawnVfx(world, 'ring', s.x, VIEW.groundY - 30, { color: '#FFD700', life: 0.9, size: 22 });
    for (let i = 0; i < 8; i++) {
      spawnVfx(world, 'spark', s.x, VIEW.groundY - 28, {
        color: '#FFE9A8',
        life: 0.45,
        size: 2,
        vx: (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 90),
        vy: -30 - Math.random() * 50,
        gravity: 80,
      });
    }
    for (const e of world.enemies) {
      if (e.gone) continue;
      if (Math.abs(e.x - s.x) < scene.talismanWaveRadiusPx) {
        e.x += Math.sign(e.x - s.x || 1) * scene.talismanWaveKnockbackPx;
        e.flash = 0.08;
        e.attackCooldown = Math.max(e.attackCooldown, 0.8);
        damageEnemy(world, e, scene.talismanWaveDamage, bus, 'aoe');
      }
    }
    world.hitstop = Math.max(world.hitstop, 0.04);
    bus.toast('镇魔金符引爆，震退近身魔物', 'good');
  }

  if (s.hp <= 0) {
    if (s.kind === 'portal') destroyPortal(world, s, bus);
    else if (s.kind === 'wall') {
      s.hp = 0;
      s.level = 0;
      s.buildTime = 0;
      s.buildTotal = 0;
      s.fed = 0;
      s.talisman = false;
      s.shieldHp = 0;
      bus.toast('阵墙被攻破！', 'bad');
      bus.shake(2.2);
      spawnVfx(world, 'dust', s.x, VIEW.groundY - 10, { color: '#8C6239', life: 1.2, size: 8 });
    }
  }
}

export function destroyPortal(world: World, s: Structure, bus: EventBus): void {
  if (s.destroyed) return;
  s.destroyed = true;
  s.hp = 0;
  s.level = 0;
  s.buildTime = 0;
  s.variant = 'ruin';
  world.stats.portalsDestroyed += 1;

  // v0.3：摧毁非码头魔隙额外掉落 1 枚极品灵髓
  if (s.kind === 'portal' && !s.id.includes('dock')) {
    spawnMarrowDrop(world, s.x, VIEW.groundY - 30);
    bus.toast('魔隙核心崩解，坠出一枚极品灵髓', 'good');
  }

  world.time.bloodMoonNext = true;
  bus.sfx('portalBreak', s.x);
  bus.shake(3.5);
  spawnVfx(world, 'ring', s.x, VIEW.groundY - 30, { color: '#E63946', life: 1.2, size: 16 });
  for (let i = 0; i < 10; i++) {
    spawnVfx(world, 'spark', s.x + (Math.random() - 0.5) * 50, VIEW.groundY - Math.random() * 60, {
      color: i % 2 === 0 ? '#E63946' : '#2B1438',
      life: 0.8 + Math.random() * 0.6,
      size: 3,
      vx: (Math.random() - 0.5) * 60,
      vy: -40 - Math.random() * 60,
      gravity: 90,
    });
  }
  bus.toast('魔隙已被摧毁，血煞天劫夜将至', 'good');
  for (const sq of world.squads) {
    if (sq.targetPortalId === s.id) {
      sq.state = 'return';
      sq.retreat = true;
    }
  }
  for (const d of world.disciples) {
    if (d.squadId !== null) {
      d.state = 'flee';
      d.stateTime = 0;
      d.taskKey = '';
    }
  }
}
