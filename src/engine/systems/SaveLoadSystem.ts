import { SAVE_KEY, SAVE_VERSION, VIEW } from '../../config/balance';
import type { World } from '../types';
import { createWorld, refreshSanctuaryTrees } from '../WorldState';

interface SaveEnvelope {
  schemaVersion: number;
  savedAt: number;
  world: World;
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function hasSave(): boolean {
  const s = storage();
  if (!s) return false;
  try {
    return s.getItem(SAVE_KEY) !== null;
  } catch {
    return false;
  }
}

export function clearSave(): void {
  const s = storage();
  if (!s) return;
  try {
    s.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}

export function saveWorld(world: World): boolean {
  const s = storage();
  if (!s) return false;
  try {
    world.schemaVersion = SAVE_VERSION;
    const envelope: SaveEnvelope = { schemaVersion: SAVE_VERSION, savedAt: Date.now(), world };
    s.setItem(SAVE_KEY, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/**
 * v1 → v2 容错迁移：补齐 0.2 新增字段，保证旧存档可继续。
 */
function migrate(world: World, fallback: World): void {
  world.schemaVersion = SAVE_VERSION;
  world.settings = { ...fallback.settings, ...(world.settings ?? {}) };
  world.grass = world.grass ?? [];
  world.slotRefund = world.slotRefund ?? null;
  world.tribulation = world.tribulation ?? { active: false, timer: 0, total: 0, bolts: 0, nextBolt: 0 };
  world.hitstop = world.hitstop ?? 0;
  world.aiWallSignature = world.aiWallSignature ?? '';
  world.aiRebalanceDay = world.aiRebalanceDay ?? 0;
  world.bloodMoonSide = world.bloodMoonSide ?? -1;
  world.crown = world.crown ?? fallback.crown;
  world.boat.fed = world.boat.fed ?? 0;
  world.boat.buildTime = world.boat.buildTime ?? 0;
  world.boat.buildTotal = world.boat.buildTotal ?? 0;
  world.time.calmNight = world.time.calmNight ?? false;
  world.time.bloodMoonNext = world.time.bloodMoonNext ?? false;
  if (world.cameraX === undefined) world.cameraX = world.player.x;
  world.toasts = world.toasts ?? [];
  world.squads = world.squads ?? [];
  world.vfx = world.vfx ?? [];
  world.grass = world.grass ?? [];
  world.player.y = VIEW.groundY;

  const p = world.player;
  p.moveDir = p.moveDir ?? 0;
  p.sprintLocked = p.sprintLocked ?? false;
  p.lastTapDir = p.lastTapDir ?? null;
  p.lastTapAt = p.lastTapAt ?? -10;
  p.grazeTimer = p.grazeTimer ?? 0;
  p.tiredTimer = p.tiredTimer ?? 0;
  p.breathTimer = p.breathTimer ?? 0;
  p.throwHold = p.throwHold ?? 0;
  p.throwCharged = p.throwCharged ?? false;
  p.slotLock = p.slotLock ?? 0;
  p.bufferedThrow = p.bufferedThrow ?? 0;
  p.sanctuaryHold = p.sanctuaryHold ?? 0;
  p.skidTimer = p.skidTimer ?? 0;
  p.focusId = p.focusId ?? null;
  p.bankTimer = p.bankTimer ?? 0;

  world.stats.slotRefunds = world.stats.slotRefunds ?? 0;
  world.stats.discipleDeaths = world.stats.discipleDeaths ?? 0;
  world.stats.rebalances = world.stats.rebalances ?? 0;
  world.stats.sanctuaryChops = world.stats.sanctuaryChops ?? 0;

  for (const s of world.structures) {
    s.warnTimer = s.warnTimer ?? 0;
    s.warnStage = s.warnStage ?? 0;
  }
  for (const t of world.trees) t.sanctuary = t.sanctuary ?? false;
  for (const c of world.coins) {
    c.reservedBy = c.reservedBy ?? null;
    c.magnetToPlayer = c.magnetToPlayer ?? false;
  }
  for (const e of world.enemies) e.flash = e.flash ?? 0;
  for (const w of world.wildlife) {
    w.warnTimer = w.warnTimer ?? 0;
    w.hops = w.hops ?? 0;
  }
  for (const d of world.disciples) {
    d.nightSide = d.nightSide ?? null;
    d.postX = d.postX ?? d.x;
    d.squadIndex = d.squadIndex ?? 0;
    d.taskKey = d.taskKey ?? '';
    d.lastX = d.lastX ?? d.x;
    d.stuckTimer = d.stuckTimer ?? 0;
  }
  for (const sq of world.squads) {
    sq.retreat = sq.retreat ?? false;
    sq.anchorX = sq.anchorX ?? 0;
    sq.initialArchers = sq.initialArchers ?? sq.archerIds.length;
  }
  refreshSanctuaryTrees(world);
}

export function loadWorld(): World | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SaveEnvelope>;
    if (!parsed.world) return null;
    const world = parsed.world as World;
    const fallback = createWorld(world.seed ?? 1);
    migrate(world, fallback);
    world.status = 'paused';
    return world;
  } catch {
    return null;
  }
}

/** 失败后的「传承再起」：保留 50% 建筑残垣 */
export function inheritWorld(old: World): World {
  const world = createWorld(old.seed + 7);
  const oldStructures = new Map(old.structures.map((s) => [s.id, s]));
  for (const s of world.structures) {
    const prev = oldStructures.get(s.id);
    if (!prev) continue;
    if (['wall', 'tower', 'farm'].includes(s.kind) && prev.level > 0) {
      s.level = Math.max(1, Math.floor(prev.level / 2));
      s.hp = s.kind === 'wall' ? 60 : 0;
      s.maxHp = s.kind === 'wall' ? 120 : 0;
    }
  }
  const oldHall = old.structures.find((s) => s.kind === 'hall');
  const newHall = world.structures.find((s) => s.kind === 'hall');
  if (oldHall && newHall) {
    world.hallLit = old.hallLit;
    newHall.level = Math.floor(oldHall.level / 2);
    world.hallLevel = newHall.level;
  }
  world.bag = 8;
  world.bank = Math.floor(old.bank / 2);
  world.stats = { ...old.stats, deaths: old.stats.deaths + 1 };
  world.tutorialDone = true;
  world.guide.active = false;
  world.settings = { ...old.settings };
  return world;
}
