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
 * v1 → v2 → v3 容错迁移：补齐各版本新增字段，保证旧存档可继续。
 * v3 重点：灵髓 / 坐骑 / 灵脉 / 隐士 / 弩车 / 金丹道统 / 藏宝阁。
 */
function migrate(world: World, fallback: World): void {
  world.schemaVersion = SAVE_VERSION;
  world.settings = { ...fallback.settings, ...(world.settings ?? {}) };
  world.grass = world.grass ?? [];
  world.slotRefund = world.slotRefund ?? null;
  world.tribulation = world.tribulation ?? { ...fallback.tribulation };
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

  // ── v0.3 玩家状态 ──
  p.marrow = p.marrow ?? 0;
  p.mountType = p.mountType ?? 'deer';
  p.unlockedMounts = p.unlockedMounts ?? ['deer'];
  if (!p.unlockedMounts.includes('deer')) p.unlockedMounts.unshift('deer');
  if (!p.unlockedMounts.includes(p.mountType)) p.mountType = 'deer';
  p.carryingHermitId = p.carryingHermitId ?? null;
  p.shieldHp = p.shieldHp ?? 0;
  p.shieldTimer = p.shieldTimer ?? 0;
  p.teleportCooldown = p.teleportCooldown ?? 0;

  world.stats.slotRefunds = world.stats.slotRefunds ?? 0;
  world.stats.discipleDeaths = world.stats.discipleDeaths ?? 0;
  world.stats.rebalances = world.stats.rebalances ?? 0;
  world.stats.sanctuaryChops = world.stats.sanctuaryChops ?? 0;
  world.stats.marrowCollected = world.stats.marrowCollected ?? 0;
  world.stats.marrowSpent = world.stats.marrowSpent ?? 0;
  world.stats.veinsActivated = world.stats.veinsActivated ?? 0;
  world.stats.mountsUnlocked = world.stats.mountsUnlocked ?? 0;
  world.stats.hermitsRecruited = world.stats.hermitsRecruited ?? 0;
  world.stats.tribulationsPassed = world.stats.tribulationsPassed ?? 0;
  world.stats.siegeShots = world.stats.siegeShots ?? 0;
  world.stats.pillsBrewed = world.stats.pillsBrewed ?? 0;

  // ── v0.3 世界状态 ──
  world.levelId = world.levelId ?? fallback.levelId;
  world.vault = world.vault ?? { ...fallback.vault };
  world.spiritVeins = world.spiritVeins ?? fallback.spiritVeins.map((v) => ({ ...v }));
  world.marrowChests = world.marrowChests ?? fallback.marrowChests.map((c) => ({ ...c }));
  world.habitats = world.habitats ?? fallback.habitats.map((h) => ({ ...h }));
  world.hermits = world.hermits ?? fallback.hermits.map((h) => ({ ...h }));
  world.siegeUnits = world.siegeUnits ?? [];
  world.pills = world.pills ?? [];
  world.marrowDrops = world.marrowDrops ?? [];
  world.daoFoundation = world.daoFoundation ?? false;
  world.wallHealTimer = world.wallHealTimer ?? 0;
  world.merchantUsedDay = world.merchantUsedDay ?? 0;
  world.bloodMoonCount = world.bloodMoonCount ?? 0;
  world.tribulation.tier = world.tribulation.tier ?? 1;
  world.tribulation.overlapBloodMoon = world.tribulation.overlapBloodMoon ?? false;
  world.tribulation.completedTiers =
    world.tribulation.completedTiers ?? (world.hallLevel >= 3 ? [1] : []);
  world.tribulation.redirected = world.tribulation.redirected ?? 0;
  world.tribulation.wallHits = world.tribulation.wallHits ?? 0;

  // 旧档补齐 v0.3 新增建筑（藏宝阁 / 灵兽栏 / 天工坊 / 灵髓石匣）
  for (const s of fallback.structures) {
    const isNew =
      s.kind === 'vault' ||
      s.kind === 'stable' ||
      s.kind === 'workshop' ||
      (s.kind === 'chest' && s.variant === 'marrow');
    if (!isNew) continue;
    if (world.structures.some((x) => x.id === s.id)) continue;
    world.structures.push(JSON.parse(JSON.stringify(s)) as World['structures'][number]);
  }

  for (const s of world.structures) {
    s.warnTimer = s.warnTimer ?? 0;
    s.warnStage = s.warnStage ?? 0;
    s.shieldHp = s.shieldHp ?? 0;
    s.shieldTimer = s.shieldTimer ?? 0;
    if (s.kind === 'chest' && !s.variant) s.variant = 'stones';
  }
  for (const t of world.trees) t.sanctuary = t.sanctuary ?? false;
  for (const c of world.coins) {
    c.reservedBy = c.reservedBy ?? null;
    c.magnetToPlayer = c.magnetToPlayer ?? false;
  }
  for (const e of world.enemies) {
    e.flash = e.flash ?? 0;
    e.carryingMarrow = e.carryingMarrow ?? 0;
    e.grabHermitId = e.grabHermitId ?? null;
    e.spawnCooldown = e.spawnCooldown ?? 0;
    e.armorReduction = e.armorReduction ?? (e.type === 'crusher' ? 0.4 : 0);
  }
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
    d.shieldHp = d.shieldHp ?? 0;
    d.shieldTimer = d.shieldTimer ?? 0;
    d.pillBuff = d.pillBuff ?? false;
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

/** 失败后的「传承再起」：保留 50% 建筑残垣 + 藏宝阁灵髓 / 坐骑 / 灵脉 / 隐士道统 */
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
      s.variant = prev.variant === 'thunder' || prev.variant === 'cauldron' ? '' : s.variant;
    }
  }
  const oldHall = old.structures.find((s) => s.kind === 'hall');
  const newHall = world.structures.find((s) => s.kind === 'hall');
  if (oldHall && newHall) {
    world.hallLit = old.hallLit;
    newHall.level = Math.floor(oldHall.level / 2);
    world.hallLevel = newHall.level;
  }

  // v0.3：跨局保留灵髓、坐骑与已结识隐士（隐士回到茅庐，可免费再请）
  world.vault.marrow = old.vault?.marrow ?? 0;
  world.player.marrow = Math.min(old.player.marrow ?? 0, 3);
  world.player.unlockedMounts = [...(old.player.unlockedMounts ?? ['deer'])];
  world.player.mountType = old.player.mountType ?? 'deer';
  world.daoFoundation = old.daoFoundation ?? false;
  world.tribulation.completedTiers = [...(old.tribulation?.completedTiers ?? [])];
  for (const hermit of world.hermits) {
    const prev = old.hermits?.find((h) => h.id === hermit.id);
    if (!prev) continue;
    hermit.unlocked = prev.unlocked || prev.state === 'assigned' || prev.state === 'riding';
    hermit.state = prev.state === 'captured' ? 'captured' : 'hut';
    hermit.assignedBuildingId = null;
  }
  // 已激活灵脉视为永久灵脉神坛，传承保留
  for (const vein of world.spiritVeins) {
    const prev = old.spiritVeins?.find((v) => v.id === vein.id);
    if (prev?.state === 'active') {
      vein.state = 'active';
      vein.buildProgress = 0;
      vein.buildTotal = 0;
      vein.fed = 0;
    }
  }
  // 已开启的灵髓石匣不随轮回重生
  for (const chest of world.marrowChests) {
    const prev = old.marrowChests?.find((c) => c.id === chest.id);
    if (prev?.opened) chest.opened = true;
  }
  for (const s of world.structures) {
    if (s.kind === 'chest' && s.variant === 'marrow' && s.stock > 0) {
      const prev = old.structures.find((x) => x.id === s.id);
      if (prev?.active) {
        s.active = true;
        s.stock = 0;
      }
    }
  }

  world.bag = 8;
  world.bank = Math.floor(old.bank / 2);
  world.stats = { ...old.stats, deaths: old.stats.deaths + 1 };
  world.tutorialDone = true;
  world.guide.active = false;
  world.settings = { ...old.settings };
  return world;
}
