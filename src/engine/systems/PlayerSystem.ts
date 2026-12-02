import { DAY, PLAYER, VIEW } from '../../config/balance';
import { TUNING } from '../../config/tuning';
import type { EventBus } from '../EventBus';
import type { InputManager } from '../InputManager';
import type { Player, World } from '../types';
import {
  canGraze,
  countRole,
  guideTo,
  spawnCoin,
  spawnVfx,
} from '../WorldState';
import { feedTarget, findFocus, type InteractTarget } from './BuildingSystem';

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  if (current > target) return Math.max(target, current - maxDelta);
  return target;
}

function isMoving(p: Player): boolean {
  return Math.abs(p.vx) > 4;
}

/**
 * v0.2 掌门骑乘：加减速惯性、双击疾驰、耐力三段反馈、投石输入状态机。
 * 所有手感参数均读取 src/config/tuning.ts（可在 DevDebugPanel 热调）。
 */
export function updatePlayer(
  world: World,
  dt: number,
  input: InputManager,
  bus: EventBus,
): InteractTarget | null {
  const p = world.player;
  const tune = TUNING;
  const move = tune.movementPhysics;
  const staminaTune = tune.stamina;
  const feel = tune.inputFeel;

  if (p.invuln > 0) p.invuln -= dt;
  if (p.elixirTimer > 0) p.elixirTimer = Math.max(0, p.elixirTimer - dt);
  if (p.skillCooldown > 0) p.skillCooldown = Math.max(0, p.skillCooldown - dt);
  if (p.skillTimer > 0) p.skillTimer = Math.max(0, p.skillTimer - dt);
  if (p.slotLock > 0) p.slotLock = Math.max(0, p.slotLock - dt);
  if (p.bufferedThrow > 0) p.bufferedThrow = Math.max(0, p.bufferedThrow - dt);
  if (p.feedCooldown > 0) p.feedCooldown = Math.max(0, p.feedCooldown - dt);
  if (p.dropCooldown > 0) p.dropCooldown = Math.max(0, p.dropCooldown - dt);
  if (p.skidTimer > 0) p.skidTimer = Math.max(0, p.skidTimer - dt);

  const left = input.isDown('left');
  const right = input.isDown('right');
  const down = input.isDown('down');
  const downPressed = input.wasPressed('down');
  const downReleased = input.wasReleased('down');
  const skillPressed = input.wasPressed('up');
  const elixir = p.elixirTimer > 0;

  // ── 神驹神通：踏云震气 ──
  if (skillPressed && p.skillCooldown <= 0 && p.stamina >= PLAYER.skillCost && p.tiredTimer <= 0) {
    p.skillTimer = PLAYER.skillDuration;
    p.skillCooldown = PLAYER.skillCooldown;
    p.stamina -= PLAYER.skillCost;
    p.sprintLocked = true;
    bus.sfx('coin');
    spawnVfx(world, 'ring', p.x, VIEW.groundY - 12, { color: '#A8E6CF', life: 0.8, size: 8 });
    bus.shake(0.8);
  }

  // ── 方向与双击疾驰 ──
  let dirNum = 0;
  if (left) dirNum -= 1;
  if (right) dirNum += 1;
  const dir = Math.sign(dirNum) as -1 | 0 | 1;
  p.moveDir = dir;

  const tapWindow = feel.doubleTapSprintWindowMs / 1000;
  if (input.wasPressed('left') || input.wasPressed('right')) {
    const tapped: -1 | 1 = input.wasPressed('left') ? -1 : 1;
    if (p.lastTapDir === tapped && world.elapsed - p.lastTapAt <= tapWindow) {
      p.sprintLocked = true;
    }
    p.lastTapDir = tapped;
    p.lastTapAt = world.elapsed;
  }
  if (dir === 0) p.sprintLocked = false;
  if (p.stamina <= 0.5) p.sprintLocked = false;

  const wantsSprint =
    dir !== 0 &&
    p.tiredTimer <= 0 &&
    p.stamina > 0 &&
    (input.isDown('run') || p.sprintLocked) &&
    p.skillTimer <= 0;

  const maxSpeed =
    p.tiredTimer > 0
      ? move.tiredMaxSpeedPxS
      : p.skillTimer > 0
        ? PLAYER.skillSpeed
        : wantsSprint
          ? move.runMaxSpeedPxS
          : move.walkMaxSpeedPxS;

  // ── 加减速 / 转向急停 ──
  if (dir !== 0) p.facing = dir < 0 ? -1 : 1;
  if (dir === 0) {
    p.vx = approach(p.vx, 0, move.decelFrictionPxS2 * dt);
  } else if (p.skillTimer > 0) {
    p.vx = approach(p.vx, dir * PLAYER.skillSpeed, move.accelRunPxS2 * 1.4 * dt);
  } else if (Math.sign(p.vx) !== 0 && Math.sign(p.vx) !== dir) {
    // 反向蹬地：先以 turnDecel 卸掉惯性，再自然进入反向加速
    const before = p.vx;
    p.vx = approach(p.vx, 0, move.turnDecelPxS2 * dt);
    if (Math.abs(before) > 90 && p.skidTimer <= 0) {
      p.skidTimer = 0.22;
      bus.sfx('skid', p.x);
      for (let i = 0; i < 3; i++) {
        spawnVfx(world, 'dust', p.x + (Math.random() - 0.5) * 10, VIEW.groundY - 3, {
          color: '#A98D6B',
          life: 0.45,
          size: 2,
          vx: -dir * (26 + Math.random() * 30),
          vy: -10 - Math.random() * 18,
          gravity: 60,
        });
      }
    }
    if (Math.abs(p.vx) < 120) p.facing = dir < 0 ? -1 : 1;
  } else {
    const target = dir * maxSpeed;
    const accel = wantsSprint ? move.accelRunPxS2 : move.accelWalkPxS2;
    if (Math.abs(p.vx) < Math.abs(target)) p.vx = approach(p.vx, target, accel * dt);
    else p.vx = approach(p.vx, target, move.decelFrictionPxS2 * dt);
  }

  if (p.knockback !== 0) {
    p.x += p.knockback * dt;
    p.knockback *= Math.max(0, 1 - dt * 7);
    if (Math.abs(p.knockback) < 6) p.knockback = 0;
  }
  p.x += p.vx * dt;
  if (p.x < VIEW.worldMinX + 8) {
    p.x = VIEW.worldMinX + 8;
    p.vx = Math.max(0, p.vx);
  }
  if (p.x > VIEW.worldMaxX - 8) {
    p.x = VIEW.worldMaxX - 8;
    p.vx = Math.min(0, p.vx);
  }

  // ── 耐力三段反馈：疾驰 / 食草 / 力竭 ──
  const moving = isMoving(p);
  const sprinting = wantsSprint && moving;
  if (p.tiredTimer > 0) p.tiredTimer = Math.max(0, p.tiredTimer - dt);

  if (sprinting) {
    p.stamina -= staminaTune.sprintDrainPerSec * dt * (elixir ? 0.5 : 1);
    if (p.stamina <= 0) {
      p.stamina = 0;
      p.sprintLocked = false;
      p.tiredTimer = staminaTune.exhaustedLockSec;
      p.mount = 'tired';
      p.grazeTimer = 0;
      bus.sfx('error', p.x);
      bus.toast('踏云青驹力竭，需缓行回气', 'warn');
    }
  } else if (p.stamina < p.staminaMax) {
    const idle = !moving && dir === 0;
    const canEat = idle && p.grazeTimer >= staminaTune.grazeTriggerDelaySec && canGraze(world);
    const regen = canEat
      ? staminaTune.grazeRegenPerSec
      : staminaTune.passiveRegenPerSec * (elixir ? 2 : 1);
    p.stamina = Math.min(p.staminaMax, p.stamina + regen * dt);
  }

  if (!moving && dir === 0) p.grazeTimer += dt;
  else p.grazeTimer = 0;

  // 坐骑状态优先级：力竭 > 食草 > 疾驰 > 行走 > 待机
  if (p.tiredTimer > 0) {
    p.mount = 'tired';
  } else if (!moving && dir === 0 && p.grazeTimer >= staminaTune.grazeTriggerDelaySec && p.stamina < p.staminaMax && canGraze(world)) {
    p.mount = 'graze';
    if (p.breathTimer <= 0) {
      p.breathTimer = 0.5;
      spawnVfx(world, 'heal', p.x, VIEW.groundY - 4, { color: '#BFE8C9', life: 0.5, size: 1, vy: -8 });
    }
  } else if (sprinting || p.skillTimer > 0) {
    p.mount = 'run';
  } else if (moving || dir !== 0) {
    p.mount = 'walk';
  } else {
    p.mount = 'idle';
  }
  if (p.breathTimer > 0) p.breathTimer = Math.max(0, p.breathTimer - dt);

  // 耐力 >30%：马尾与马蹄拖曳淡青灵气微粒
  if ((sprinting || p.skillTimer > 0) && p.stamina > staminaTune.lowWarningThreshold && Math.random() < dt * 26) {
    spawnVfx(world, 'spark', p.x - p.facing * 14, VIEW.groundY - 8, {
      color: '#A8E6CF',
      life: 0.35,
      size: 1,
      vx: -p.facing * 30,
      vy: -12,
    });
  }
  // 10%~30%：口鼻每 0.6s 喷出白色喘息雾
  if (p.stamina > 0 && p.stamina <= staminaTune.lowWarningThreshold) {
    if (p.breathTimer <= 0) {
      p.breathTimer = 0.6;
      spawnVfx(world, 'splash', p.x + p.facing * 10, VIEW.groundY - 17, {
        color: 'rgba(235,245,255,0.8)',
        life: 0.55,
        size: 2,
        vx: p.facing * 16,
        vy: -10,
      });
    }
  }

  p.anim += dt * (Math.abs(p.vx) > 1 ? 8 : 2.4);

  // ── 交互目标（磁吸 + 迟滞） ──
  const focus = findFocus(world, p.focusId);
  p.focusId = focus ? focus.id : null;

  // 护庙古树：长按 0.6s 确认标记，短按只示警
  if (focus && focus.action === 'tree_sanctuary') {
    if (down) {
      p.sanctuaryHold += dt;
      if (p.sanctuaryHold >= TUNING.sceneInteraction.sanctuaryTreeExtraHoldSec && !focus.fed) {
        confirmSanctuaryChop(world, focus, bus);
        p.sanctuaryHold = 0;
        p.throwCharged = true;
        p.feedCooldown = 0.5;
      }
    } else {
      if (downReleased && p.sanctuaryHold < TUNING.sceneInteraction.sanctuaryTreeExtraHoldSec) {
        bus.sfx('error', focus.x);
      }
      p.sanctuaryHold = 0;
    }
  } else if (p.sanctuaryHold > 0) {
    p.sanctuaryHold = 0;
  }

  // ── 投石输入状态机 ──
  if (downPressed) {
    p.throwHold = 0;
    p.throwCharged = false;
  }
  if (down) p.throwHold += dt;

  const shortPress = feel.shortPressMaxMs / 1000;
  if (!p.throwCharged && p.throwHold >= shortPress) {
    p.throwCharged = true;
    p.feedCooldown = feel.rapidDropIntervalMs / 1000;
    if (focus && focus.action !== 'tree_sanctuary') attemptThrow(world, focus, bus, p, 'rapid');
  }

  if (down && p.throwCharged) {
    const interval = feel.rapidDropIntervalMs / 1000;
    if (p.feedCooldown <= 0) {
      if (focus && focus.action !== 'tree_sanctuary') attemptThrow(world, focus, bus, p, 'rapid');
      p.feedCooldown = interval;
    }
  }

  if (downReleased) {
    if (!p.throwCharged && p.throwHold < shortPress) {
      if (focus && focus.action === 'tree_sanctuary') {
        bus.sfx('error', focus.x);
      } else {
        attemptThrow(world, focus, bus, p, 'short');
      }
    }
    p.throwHold = 0;
    p.throwCharged = false;
  }

  // 瞬时点按（按下与松开落在同一逻辑帧）
  if (downPressed && downReleased && !down) {
    if (focus && focus.action === 'tree_sanctuary') bus.sfx('error', focus.x);
    else attemptThrow(world, focus, bus, p, 'short');
  }

  // 输入缓冲：提前 120ms 按下，抵达合法判定帧后立即执行
  if (p.bufferedThrow > 0 && focus && focus.enabled && focus.action !== 'tree_sanctuary') {
    if (attemptThrow(world, focus, bus, p, 'short')) p.bufferedThrow = 0;
  }

  // ── 聚宝堂：身无灵石时自动取石，避免死局 ──
  p.bankTimer = Math.max(0, p.bankTimer - dt);
  if (world.hallLevel >= 2 && world.bank > 0 && world.bag === 0 && p.bankTimer <= 0) {
    const bank = world.structures.find((s) => s.shop === 'bank');
    if (bank && Math.abs(bank.x - p.x) < 46) {
      const amount = Math.min(world.bank, 10);
      world.bank -= amount;
      world.bag += amount;
      p.bankTimer = 1.4;
      bus.sfx('coin', bank.x);
      bus.toast(`自聚宝堂取出 ${amount} 枚灵石`, 'good');
    }
  }

  // ── 拾回道印 ──
  if (!p.crown && world.crown.dropped && world.crown.carrierId === null) {
    world.crown.pickupTimer = Math.max(0, world.crown.pickupTimer - dt);
    if (world.crown.pickupTimer <= 0 && Math.abs(world.crown.x - p.x) < 20) {
      p.crown = true;
      world.crown.dropped = false;
      world.crown.carrierId = null;
      bus.sfx('crownBack');
      bus.toast('护道金印已拾回', 'good');
      spawnVfx(world, 'ring', p.x, VIEW.groundY - 24, { color: '#FFD700', life: 0.8, size: 9 });
    }
  }

  // 道印坠落物理
  const c = world.crown;
  if (c.dropped && c.carrierId === null) {
    c.anim += dt;
    if (!c.settled) {
      c.vy += 620 * dt;
      c.y += c.vy * dt;
      if (c.y >= VIEW.groundY - 5) {
        c.y = VIEW.groundY - 5;
        c.settled = true;
        c.vy = 0;
      }
    }
  }

  updateTutorial(world);
  return focus;
}

type ThrowMode = 'short' | 'rapid';

function attemptThrow(
  world: World,
  focus: InteractTarget | null,
  bus: EventBus,
  p: Player,
  mode: ThrowMode,
): boolean {
  if (p.slotLock > 0) return false;

  const vagrantNear = world.disciples.some(
    (d) => !d.gone && d.role === 'vagrant' && Math.abs(d.x - p.x) < 90,
  );

  if (focus && !vagrantNear) {
    if (!focus.enabled) {
      if (mode === 'short') bus.sfx('error', focus.x);
      return false;
    }
    const result = feedTarget(world, focus.id, bus);
    if (result !== 'none') {
      if (result === 'done') {
        p.slotLock = TUNING.inputFeel.slotCompleteLockMs / 1000;
        p.feedCooldown = 0;
        p.throwCharged = false;
        bus.sfx('buildDone', focus.x);
        bus.rumble(0.2, 60);
      }
      p.throwCharged = true;
      if (mode === 'short') {
        p.feedCooldown = TUNING.inputFeel.rapidDropIntervalMs / 1000;
      }
      return true;
    }
    return false;
  }

  // 长按连投的后续帧不再向地面倾倒灵石，彻底消除“满槽多丢一枚”
  if (mode === 'rapid') return false;

  if (p.dropCooldown > 0) return false;
  if (world.bag <= 0) {
    bus.sfx('error');
    p.bufferedThrow = 0;
    return false;
  }
  world.bag -= 1;
  const coin = spawnCoin(world, p.x + p.facing * 17, VIEW.groundY - 26, 1);
  coin.vx = p.facing * 46 + p.vx * 0.15;
  coin.pickupDelay = 1.1;
  bus.sfx('coinDropped', p.x);
  p.dropCooldown = PLAYER.dropInterval;
  if (!focus) p.bufferedThrow = TUNING.inputFeel.inputBufferWindowMs / 1000;
  return true;
}

export function confirmSanctuaryChop(world: World, focus: InteractTarget, bus: EventBus): void {
  const treeId = Number(focus.id.split(':')[1]);
  const tree = world.trees.find((t) => t.id === treeId);
  if (!tree || tree.chopped) return;
  tree.marked = true;
  world.stats.sanctuaryChops += 1;
  bus.sfx('hit', tree.x);
  bus.toast('长按确认：护庙古树已标记，阵修将前往砍伐', 'warn');
  spawnVfx(world, 'ring', tree.x, VIEW.groundY - 22, { color: '#E63946', life: 0.8, size: 7 });
  const camp = tree.protectedFor ? world.structures.find((s) => s.id === tree.protectedFor) : null;
  if (camp) camp.warnTimer = 1.2;
}

export function dropCrown(world: World, bus: EventBus, x: number): void {
  const c = world.crown;
  c.dropped = true;
  c.x = x;
  c.y = VIEW.groundY - 30;
  c.vy = -40;
  c.settled = false;
  c.carrierId = null;
  c.anim = 0;
  c.glow = 0;
  c.pickupTimer = 1.4;
  world.hitstop = Math.max(world.hitstop, TUNING.cameraAndJuice.crownDropHitstopMs / 1000);
  bus.sfx('crownLost');
  bus.toast('护道金印被震落！速速拾回', 'bad');
  bus.shake(TUNING.cameraAndJuice.screenShakePresets.crownDrop.amplitudePx, 220);
  bus.rumble(0.7, 180);
}

/** 掌门受击：先撞落灵石，袋空则震落道印 */
export function hurtPlayer(world: World, bus: EventBus, fromX: number): void {
  const p = world.player;
  if (p.invuln > 0) return;
  p.invuln = PLAYER.hurtInvuln;
  p.knockback = Math.sign(p.x - fromX || 1) * 260;
  bus.sfx('hurt');
  bus.shake(2.4);

  if (world.bag > 0) {
    const spill = Math.min(world.bag, 5);
    world.bag -= spill;
    for (let i = 0; i < spill; i++) {
      const coin = spawnCoin(world, p.x, VIEW.groundY - 24, 1);
      coin.vx = (Math.random() * 2 - 1) * 90;
      coin.vy = -110 - Math.random() * 50;
    }
    bus.toast('魔物撞散了储物袋，灵石散落一地', 'warn');
  } else if (p.crown) {
    p.crown = false;
    dropCrown(world, bus, p.x);
  }
}

export function updateTutorial(world: World): void {
  const step = world.tutorialStep;
  const builders = countRole(world, 'builder');
  const archers = countRole(world, 'archer');
  const wallsBuilt = world.structures.filter((s) => s.kind === 'wall' && s.level > 0).length;

  if (step === 0 && world.hallLit) {
    world.tutorialStep = 1;
    const vagrant = world.disciples.find((d) => !d.gone && d.role === 'vagrant');
    guideTo(world, vagrant ? vagrant.x : -205);
  } else if (step === 1 && (builders > 0 || archers > 0)) {
    world.tutorialStep = 2;
    guideTo(world, world.hallLevel < 1 ? -2100 : -520);
  } else if (step === 2) {
    if (world.hallLevel < 1) {
      guideTo(world, world.bag >= 6 ? 0 : -2100);
    } else if (wallsBuilt >= 1) {
      world.tutorialStep = 3;
      guideTo(world, 520);
    } else {
      guideTo(world, -520);
    }
  } else if (step === 3) {
    if (wallsBuilt >= 2) {
      world.tutorialStep = 4;
      world.tutorialDone = true;
      world.guide.active = false;
    } else {
      guideTo(world, 520);
    }
  }

  if (!world.tutorialDone && world.time.day >= 2 && step >= 3) {
    world.tutorialStep = 4;
    world.tutorialDone = true;
    world.guide.active = false;
  }

  if (world.tutorialDone && world.guide.active && world.guide.timer > 30) {
    world.guide.active = false;
  }
  if (world.time.phase === 'night' && world.time.day === 1 && world.tutorialStep < 3) {
    world.guide.active = false;
  }
  if (world.time.day > DAY.daysPerSeason) {
    world.tutorialDone = true;
  }
}
