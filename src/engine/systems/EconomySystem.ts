import { PLAYER, VIEW } from '../../config/balance';
import { TUNING } from '../../config/tuning';
import type { EventBus } from '../EventBus';
import type { World } from '../types';
import { spawnCoin, spawnTool, spawnVfx } from '../WorldState';

/** 灵石物理：二段弹跳（弹性 0.42）、退石磁吸、落地火花、掌门自动拾取 */
export function updateCoins(world: World, dt: number, bus: EventBus): void {
  const p = world.player;
  const cap = world.bagCap;
  const restitution = TUNING.sceneInteraction.coinBounceRestitution;

  for (let i = world.coins.length - 1; i >= 0; i--) {
    const c = world.coins[i]!;
    if (c.heldBy !== null) continue;
    c.age += dt;
    c.anim += dt;
    if (c.pickupDelay > 0) c.pickupDelay -= dt;

    // 退石磁吸：仅对已落地且靠近掌门的返还灵石生效
    if (c.magnetToPlayer && c.settled && Math.abs(c.x - p.x) < 240) {
      const dir = Math.sign(p.x - c.x) || 1;
      c.vx += dir * 520 * dt;
      c.vx = Math.max(-320, Math.min(320, c.vx));
      c.x += c.vx * dt;
      if (Math.abs(c.x - p.x) < 12) c.y = VIEW.groundY - 8;
    }

    if (!c.settled) {
      c.vy += 900 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vx *= 1 - Math.min(0.9, dt * 1.6);
      const floor = VIEW.groundY - 4;
      if (c.y >= floor) {
        c.y = floor;
        if (Math.abs(c.vy) > 55 && c.bounce < 2) {
          c.vy = -Math.abs(c.vy) * restitution;
          c.vx *= 0.55;
          c.bounce += 1;
          spawnVfx(world, 'spark', c.x, floor, {
            color: '#A8E6CF',
            life: 0.25,
            size: 1,
            vx: (Math.random() - 0.5) * 30,
            vy: -20,
          });
        } else {
          c.vy = 0;
          c.vx = 0;
          c.settled = true;
          spawnVfx(world, 'splash', c.x, floor + 1, {
            color: 'rgba(190,230,235,0.55)',
            life: 0.3,
            size: 1,
            vy: -6,
          });
        }
      }
      // 岸边隐形护岸：绝不落水消失
      if (c.x < VIEW.worldMinX + 10) {
        c.x = VIEW.worldMinX + 10;
        c.vx = Math.abs(c.vx) * 0.5;
      }
      if (c.x > VIEW.worldMaxX - 10) {
        c.x = VIEW.worldMaxX - 10;
        c.vx = -Math.abs(c.vx) * 0.5;
      }
    }

    // 掌门拾取
    if (c.settled && c.pickupDelay <= 0 && Math.abs(c.x - p.x) < PLAYER.coinMagnet) {
      if (world.bag < cap) {
        world.bag += c.value;
        world.stats.coinsEarned += c.value;
        c.reservedBy = null;
        bus.sfx('coin', c.x);
        world.coins.splice(i, 1);
        continue;
      }
      // 储物袋满载：灵石留在地面，并播放一次「玉石满溢」提示
      if (c.magnetToPlayer) {
        c.magnetToPlayer = false;
        bus.sfx('purseFull');
      }
    }

    // 清理过旧或过多的灵石
    if (c.age > 480 || world.coins.length > 240) {
      world.coins.splice(i, 1);
    }
  }
}

/** 法器物理与落地 */
export function updateTools(world: World, dt: number): void {
  for (let i = world.tools.length - 1; i >= 0; i--) {
    const t = world.tools[i]!;
    t.age += dt;
    t.anim += dt;
    if (!t.settled) {
      t.vy += 760 * dt;
      t.y += t.vy * dt;
      if (t.y >= VIEW.groundY - 4) {
        t.y = VIEW.groundY - 4;
        t.vy = 0;
        t.settled = true;
      }
    }
    if (t.age > 300) world.tools.splice(i, 1);
  }
}

/** 拾取灵石入袋，超出容量则散落 */
export function addToBag(world: World, amount: number, bus: EventBus): number {
  let added = 0;
  for (let i = 0; i < amount; i++) {
    if (world.bag < world.bagCap) {
      world.bag += 1;
      added += 1;
    } else {
      spawnCoin(world, world.player.x + (Math.random() - 0.5) * 18, VIEW.groundY - 26, 1);
    }
  }
  if (added > 0) {
    world.stats.coinsEarned += added;
    bus.sfx('coin');
  }
  if (added < amount) bus.toast('储物袋已满，多余灵石散落在地', 'warn');
  return added;
}

/** 弟子掉落法器 */
export function dropToolAt(world: World, x: number, kind: 'sword' | 'hammer' | 'hoe' | 'shield'): void {
  spawnTool(world, x, kind);
}
