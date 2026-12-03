/**
 * v0.3 渡海灵舟：四阶段营造 / 推舟 / 启航与跨洞天打包预留。
 * 从 BuildingSystem 拆出；v0.4 将在此实现第二重洞天的弟子与藏宝阁继承。
 */
import { BOAT, VIEW } from '../../config/balance';
import type { EventBus } from '../EventBus';
import type { World } from '../types';
import { spawnVfx } from '../WorldState';

let boatFxTimer = 0;

/** 灵舟总进度（用于 HUD；总成本 54） */
export function boatProgressRatio(world: World): number {
  const b = world.boat;
  const total = BOAT.keelCost + BOAT.plankCost + BOAT.pushCost + BOAT.launchCost;
  const done =
    (b.keel ? BOAT.keelCost : 0) +
    Math.min(BOAT.plankCost, b.plankCoins) +
    (b.built ? 0 : 0) +
    (b.pushed ? BOAT.pushCost : 0) +
    (b.activated ? BOAT.launchCost : 0);
  return Math.max(0, Math.min(1, done / total));
}

export function updateBoat(world: World, dt: number, bus: EventBus): void {
  const boat = world.boat;

  // 船板装配（由阵修的 boat 状态驱动）
  if (boat.buildTime > 0) {
    let workers = 0;
    for (const d of world.disciples) {
      if (!d.gone && d.role === 'builder' && d.state === 'boat') workers++;
    }
    if (workers > 0) {
      boat.buildTime -= dt * workers * 0.9;
      if (boat.buildTime <= 0) {
        boat.buildTime = 0;
        boat.built = true;
        bus.sfx('buildDone', boat.x);
        bus.toast('渡海灵舟修复完成，可推舟入海', 'good');
      }
    }
  }

  // 推舟
  if (boat.pushed && !boat.atDock) {
    let pushers = 0;
    for (const d of world.disciples) {
      if (!d.gone && d.role === 'builder' && d.state === 'push' && Math.abs(d.x - boat.x) < 90) {
        pushers += 1;
      }
    }
    if (pushers > 0) {
      const speed = BOAT.pushSpeed * (0.68 + Math.min(3, pushers) * 0.1);
      boat.x = Math.min(BOAT.dockX, boat.x + speed * dt);
      if (boat.x >= BOAT.dockX) {
        boat.atDock = true;
        bus.toast('灵舟抵达云海渡口，投入 12 灵石即可启航', 'good');
        bus.sfx('buildDone', BOAT.dockX);
      }
    }
  }

  if (boat.activated) {
    boat.sailTimer -= dt;
    boat.anim += dt;
  }

  updateBoatFx(world, dt);
}

function updateBoatFx(world: World, dt: number): void {
  const b = world.boat;
  if (!b.built && !b.pushed) return;
  boatFxTimer -= dt;
  if (boatFxTimer > 0) return;
  boatFxTimer = 0.55;
  if (b.pushed && !b.atDock) {
    spawnVfx(world, 'splash', b.x - 18, VIEW.groundY - 4, {
      color: 'rgba(200,235,235,0.8)',
      life: 0.6,
      size: 2,
      vx: -20,
      vy: -12,
    });
  } else if (b.atDock) {
    spawnVfx(world, 'splash', b.x + (Math.random() - 0.5) * 46, VIEW.groundY + 2, {
      color: 'rgba(190,230,235,0.65)',
      life: 0.8,
      size: 2,
      vy: -6,
    });
  }
}
