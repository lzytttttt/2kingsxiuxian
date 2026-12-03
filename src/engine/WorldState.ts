import {
  BOAT,
  DAY,
  ECON,
  ENEMY,
  HALL,
  MARROW,
  MOUNTS,
  PLAYER,
  SAVE_VERSION,
  VEIN,
  VIEW,
  levelConfig,
} from '../config/balance';
import { mulberry32 } from './rng';
import type {
  Coin,
  Disciple,
  DiscipleRole,
  Enemy,
  EnemyType,
  GrassPatch,
  GuideState,
  Hermit,
  MarrowDrop,
  MountHabitat,
  SpiritVeinNode,
  Structure,
  StructureKind,
  Toast,
  ToastKind,
  ToolItem,
  ToolKind,
  Tree,
  Vfx,
  Wildlife,
  WildlifeType,
  World,
} from './types';

export function bagCapFor(hallLevel: number): number {
  return PLAYER.bagBase + hallLevel * PLAYER.bagPerHall;
}

export function makeStructure(
  id: string,
  kind: StructureKind,
  x: number,
  extra: Partial<Structure> = {},
): Structure {
  const singleLevel = kind === 'vault' || kind === 'stable' || kind === 'workshop' || kind === 'merchant';
  return {
    id,
    kind,
    x,
    level: 0,
    maxLevel: kind === 'hall' ? HALL.levels : kind === 'farm' ? 2 : singleLevel ? 1 : 3,
    hp: 0,
    maxHp: 0,
    buildTime: 0,
    buildTotal: 0,
    fed: 0,
    progress: 0,
    talisman: false,
    active: true,
    variant: '',
    stock: 0,
    tool: null,
    shop: null,
    timer: 0,
    requiredForVictory: false,
    destroyed: false,
    sortieReady: false,
    facing: x < 0 ? -1 : 1,
    warnTimer: 0,
    warnStage: 0,
    shieldHp: 0,
    shieldTimer: 0,
    ...extra,
  };
}

function treesNear(world: World, x: number, radius: number): Tree[] {
  return world.trees.filter((t) => !t.chopped && Math.abs(t.x - x) < radius);
}

function addToastInternal(world: World, text: string, kind: ToastKind): void {
  const toast: Toast = { id: world.nextId++, text, kind, ttl: 4.5, maxTtl: 4.5 };
  world.toasts.push(toast);
  if (world.toasts.length > 5) world.toasts.shift();
}

export function addToast(world: World, text: string, kind: ToastKind = 'info'): void {
  addToastInternal(world, text, kind);
}

export function spawnCoin(
  world: World,
  x: number,
  y: number,
  value = 1,
  toss = true,
  settleY = VIEW.groundY,
): Coin {
  const coin: Coin = {
    id: world.nextId++,
    x,
    y,
    vx: toss ? (Math.random() * 2 - 1) * 40 : 0,
    vy: toss ? -70 - Math.random() * 40 : 0,
    value,
    age: 0,
    settled: !toss,
    bounce: 0,
    heldBy: null,
    anim: Math.random() * 4,
    pickupDelay: 0,
    reservedBy: null,
    magnetToPlayer: false,
  };
  if (!toss) coin.y = settleY;
  world.coins.push(coin);
  return coin;
}

export function spawnTool(world: World, x: number, kind: ToolKind): ToolItem {
  const item: ToolItem = {
    id: world.nextId++,
    x,
    y: VIEW.groundY - 10,
    vy: -30,
    kind,
    settled: false,
    age: 0,
    anim: Math.random() * 4,
  };
  world.tools.push(item);
  return item;
}

export function spawnVfx(
  world: World,
  kind: Vfx['kind'],
  x: number,
  y: number,
  opts: Partial<Vfx> = {},
): Vfx {
  const v: Vfx = {
    id: world.nextId++,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    life: 0.6,
    maxLife: 0.6,
    size: 2,
    color: '#F4D35E',
    gravity: 0,
    ...opts,
  };
  v.maxLife = opts.maxLife ?? v.life;
  world.vfx.push(v);
  return v;
}

export function makeDisciple(world: World, role: DiscipleRole, x: number): Disciple {
  const maxHp = role === 'knight' ? 100 : 1;
  const d: Disciple = {
    id: world.nextId++,
    role,
    x,
    y: VIEW.groundY,
    vx: 0,
    facing: 1,
    state: 'idle',
    stateTime: 0,
    targetX: x,
    targetId: null,
    task: null,
    carry: 0,
    hp: maxHp,
    maxHp,
    anim: Math.random() * 4,
    towerId: null,
    squadId: null,
    campId: null,
    homeX: x,
    gone: false,
    work: 0,
    cooldown: 0,
    nightSide: null,
    postX: x,
    squadIndex: 0,
    taskKey: '',
    lastX: x,
    stuckTimer: 0,
    shieldHp: 0,
    shieldTimer: 0,
    pillBuff: false,
  };
  world.disciples.push(d);
  return d;
}

export function makeEnemy(world: World, type: EnemyType, x: number): Enemy {
  const cfg = ENEMY[type];
  const hp = cfg.hp;
  const e: Enemy = {
    id: world.nextId++,
    type,
    x,
    y: VIEW.groundY,
    vx: 0,
    facing: x > 0 ? -1 : 1,
    state: 'march',
    stateTime: 0,
    hp,
    maxHp: hp,
    targetX: x > 0 ? 0 : 0,
    targetId: null,
    targetKind: null,
    carryingCrown: false,
    carryingCoins: 0,
    attackCooldown: 0,
    anim: Math.random() * 4,
    flying: type === 'floater',
    gone: false,
    grabTargetId: null,
    carryTimer: 0,
    fromX: x,
    flash: 0,
    carryingMarrow: 0,
    grabHermitId: null,
    spawnCooldown: type === 'breeder' ? 7 : type === 'crusher' ? 6 : 0,
    armorReduction: type === 'crusher' ? 0.4 : 0,
  };
  world.enemies.push(e);
  return e;
}

/** v0.3：掉落极品灵髓（可被妖魔抢夺） */
export function spawnMarrowDrop(world: World, x: number, y = VIEW.groundY - 24): MarrowDrop {
  const drop: MarrowDrop = {
    id: world.nextId++,
    x,
    y,
    vy: -60 - Math.random() * 30,
    age: 0,
    settled: false,
    claimedBy: null,
  };
  world.marrowDrops.push(drop);
  if (world.marrowDrops.length > 12) world.marrowDrops.shift();
  return drop;
}

export function activeVeins(world: World): SpiritVeinNode[] {
  return world.spiritVeins.filter((v) => v.state === 'active');
}

/** 小周天：东西各至少一处灵眼激活 */
export function hasSmallCirculation(world: World): boolean {
  const west = world.spiritVeins.some((v) => v.state === 'active' && v.x < 0);
  const east = world.spiritVeins.some((v) => v.state === 'active' && v.x > 0);
  return west && east;
}

/** 大周天：三处及以上灵眼激活，解锁全图灵脉传送 */
export function hasGreatCirculation(world: World): boolean {
  return activeVeins(world).length >= 3;
}

export function activeVeinCount(world: World): number {
  return activeVeins(world).length;
}

export function getHermit(world: World, id: string | null): Hermit | null {
  if (!id) return null;
  return world.hermits.find((h) => h.id === id) ?? null;
}

export function makeMountHabitats(): MountHabitat[] {
  const configured = levelConfig.mountHabitats ?? [];
  return configured.map((h) => ({
    mountType: h.mountType,
    x: h.x,
    discovered: h.mountType === 'deer',
    fed: 0,
  }));
}

export function makeWildlife(world: World, type: WildlifeType, x: number): Wildlife {
  const hp = type === 'rabbit' ? 1 : type === 'deer' ? 24 : 160;
  const loot = type === 'rabbit' ? 1 : type === 'deer' ? 3 : 12;
  const w: Wildlife = {
    id: world.nextId++,
    type,
    x,
    y: VIEW.groundY,
    vx: 0,
    facing: Math.random() < 0.5 ? -1 : 1,
    hp,
    maxHp: hp,
    state: 'idle',
    timer: Math.random() * 2,
    anim: Math.random() * 4,
    gone: false,
    loot,
    warnTimer: 0,
    hops: 0,
  };
  world.wildlife.push(w);
  return w;
}

export function getHall(world: World): Structure {
  return world.structures.find((s) => s.kind === 'hall')!;
}

export function getStructure(world: World, id: string | null): Structure | null {
  if (!id) return null;
  return world.structures.find((s) => s.id === id) ?? null;
}

export function isWinter(world: World): boolean {
  return world.time.season === 'winter';
}

export function requiredPortalIds(): string[] {
  return levelConfig.victoryCondition.requiredDestroyedPortals;
}

export function requiredPortalsDestroyed(world: World): boolean {
  return requiredPortalIds().every((id) => getStructure(world, id)?.destroyed === true);
}

export function aliveRequiredPortals(world: World): Structure[] {
  return requiredPortalIds()
    .map((id) => getStructure(world, id))
    .filter((s): s is Structure => s !== null && !s.destroyed);
}

export function countRole(world: World, role: DiscipleRole): number {
  let n = 0;
  for (const d of world.disciples) if (!d.gone && d.role === role) n++;
  return n;
}

export function createWorld(seed = Math.floor(Math.random() * 1e9)): World {
  const rng = mulberry32(seed);
  const world: World = {
    schemaVersion: SAVE_VERSION,
    seed,
    status: 'playing',
    time: {
      day: 1,
      phase: 'dawn',
      phaseTime: 0,
      dayLength: DAY.length,
      season: 'spring',
      seasonDay: 1,
      bloodMoon: false,
      bloodMoonNext: false,
      calmNight: false,
      light: 1,
      elapsed: 0,
      timeScale: 1,
    },
    player: {
      x: levelConfig.playerSpawn.x,
      y: VIEW.groundY,
      vx: 0,
      facing: 1,
      stamina: PLAYER.staminaMax,
      staminaMax: PLAYER.staminaMax,
      mount: 'idle',
      skillTimer: 0,
      skillCooldown: 0,
      crown: true,
      invuln: 0,
      dropCooldown: 0,
      feedCooldown: 0,
      knockback: 0,
      elixirTimer: 0,
      anim: 0,
      focusId: null,
      bankTimer: 0,
      moveDir: 0,
      sprintLocked: false,
      lastTapDir: null,
      lastTapAt: -10,
      grazeTimer: 0,
      tiredTimer: 0,
      breathTimer: 0,
      throwHold: 0,
      throwCharged: false,
      slotLock: 0,
      bufferedThrow: 0,
      sanctuaryHold: 0,
      skidTimer: 0,
      marrow: 0,
      mountType: 'deer',
      unlockedMounts: ['deer'],
      carryingHermitId: null,
      shieldHp: 0,
      shieldTimer: 0,
      teleportCooldown: 0,
    },
    bag: levelConfig.playerSpawn.initialSpiritStones,
    bagCap: bagCapFor(0),
    bank: 0,
    hallLit: false,
    hallLevel: 0,
    structures: [],
    trees: [],
    coins: [],
    tools: [],
    disciples: [],
    enemies: [],
    wildlife: [],
    projectiles: [],
    vfx: [],
    boat: {
      x: BOAT.startX,
      targetX: BOAT.startX,
      fed: 0,
      keel: false,
      plankCoins: 0,
      built: false,
      pushed: false,
      atDock: false,
      activated: false,
      pushTimer: 0,
      sailTimer: 0,
      anim: 0,
      buildTime: 0,
      buildTotal: 0,
    },
    crown: {
      dropped: false,
      x: 0,
      y: VIEW.groundY,
      vy: 0,
      settled: true,
      carrierId: null,
      anim: 0,
      glow: 0,
      pickupTimer: 0,
    },
    squads: [],
    night: {
      active: false,
      bloodMoon: false,
      westBudget: 0,
      eastBudget: 0,
      westTimer: 0,
      eastTimer: 0,
      spawned: 0,
    },
    guide: {
      step: 0,
      x: 0,
      y: VIEW.groundY - 60,
      targetX: 0,
      targetY: VIEW.groundY - 46,
      alpha: 1,
      timer: 0,
      active: true,
    },
    cameraX: levelConfig.playerSpawn.x,
    cameraShake: 0,
    nextId: 1,
    toasts: [],
    hint: '',
    stats: {
      treesChopped: 0,
      coinsEarned: 0,
      coinsSpent: 0,
      enemiesKilled: 0,
      portalsDestroyed: 0,
      disciplesRecruited: 0,
      daysSurvived: 0,
      deaths: 0,
      slotRefunds: 0,
      discipleDeaths: 0,
      rebalances: 0,
      sanctuaryChops: 0,
      marrowCollected: 0,
      marrowSpent: 0,
      veinsActivated: 0,
      mountsUnlocked: 0,
      hermitsRecruited: 0,
      tribulationsPassed: 0,
      siegeShots: 0,
      pillsBrewed: 0,
    },
    victory: null,
    defeat: null,
    tutorialStep: 0,
    elapsed: 0,
    rng: seed,
    lastSaveDay: 0,
    tutorialDone: false,
    settings: {
      screenShake: true,
      bloodFlash: true,
      largePrompts: false,
      gamepadVibration: true,
    },
    grass: [],
    slotRefund: null,
    tribulation: {
      active: false,
      timer: 0,
      total: 0,
      bolts: 0,
      nextBolt: 0,
      tier: 1,
      overlapBloodMoon: false,
      completedTiers: [],
      redirected: 0,
      wallHits: 0,
    },
    hitstop: 0,
    aiWallSignature: '',
    aiRebalanceDay: 0,
    bloodMoonSide: -1,
    levelId: levelConfig.levelId,
    vault: { marrow: 0 },
    spiritVeins: [],
    marrowChests: [],
    habitats: makeMountHabitats(),
    hermits: [],
    siegeUnits: [],
    pills: [],
    marrowDrops: [],
    daoFoundation: false,
    wallHealTimer: 0,
    merchantUsedDay: 0,
    bloodMoonCount: 0,
  };

  const typeMap: Record<string, StructureKind> = {
    portal_cliff: 'cliff',
    shrine_sword: 'shrine',
    portal_small: 'portal',
    portal_dock: 'portal',
    vagrant_camp: 'camp',
    spirit_chest: 'chest',
    marrow_chest: 'chest',
    farm_slot: 'farm',
    wall_slot: 'wall',
    tower_slot: 'tower',
    sect_hall: 'hall',
    merchant_hut: 'merchant',
    dock_and_lighthouse: 'dock',
    treasure_vault: 'vault',
    mount_stable: 'stable',
    siege_workshop: 'workshop',
  };

  for (const lm of levelConfig.landmarks) {
    const kind = typeMap[lm.type];
    if (!kind) continue;
    const extra: Partial<Structure> = { requiredForVictory: lm.requiredForVictory === true };
    if (kind === 'portal') {
      extra.hp = lm.hp ?? 450;
      extra.maxHp = lm.hp ?? 450;
      extra.variant = lm.type === 'portal_dock' ? 'dock' : 'small';
      extra.level = 1;
      extra.maxLevel = 1;
    }
    if (kind === 'cliff') {
      extra.variant = 'cliff';
      extra.hp = 999999;
      extra.maxHp = 999999;
      extra.level = 1;
      extra.maxLevel = 1;
    }
    if (kind === 'chest') {
      const marrowChest = lm.type === 'marrow_chest';
      extra.stock = marrowChest ? lm.marrow ?? MARROW.chestAmount : lm.stones ?? 10;
      extra.variant = marrowChest ? 'marrow' : 'stones';
      extra.active = false;
      extra.level = 1;
    }
    if (kind === 'camp') {
      extra.variant = 'camp';
      extra.timer = 30 + rng() * 60;
      extra.level = 1;
    }
    if (kind === 'merchant') {
      extra.variant = 'merchant';
      extra.level = 1;
    }
    if (kind === 'shrine') {
      extra.variant = 'sword';
    }
    if (kind === 'farm') {
      extra.maxLevel = 2;
      extra.variant = 'spring';
    }
    if (kind === 'hall') {
      extra.hp = 0;
      extra.maxHp = 0;
    }
    if (kind === 'dock') {
      extra.variant = 'dock';
    }
    if (kind === 'vault') {
      extra.variant = 'vault';
      extra.level = 1;
      extra.maxLevel = 1;
    }
    if (kind === 'stable') {
      extra.variant = 'stable';
      extra.level = 1;
      extra.maxLevel = 1;
    }
    if (kind === 'workshop') {
      extra.variant = 'siege';
      extra.level = 1;
      extra.maxLevel = 1;
      extra.active = false;
    }
    world.structures.push(makeStructure(lm.id, kind, lm.x, extra));
  }

  // v0.3 灵髓石匣（独立记录，供 HUD / 存档 / 探索统计）
  for (const chest of levelConfig.marrowChests ?? []) {
    world.marrowChests.push({
      id: chest.id,
      x: chest.x,
      amount: chest.amount,
      opened: false,
    });
  }

  // v0.3 地脉灵眼：靠近活跃魔隙则被污染，摧毁魔隙后自动净化
  for (const node of levelConfig.spiritVeins ?? []) {
    const corruptor = world.structures.find(
      (s) =>
        s.kind === 'portal' &&
        !s.destroyed &&
        Math.abs(s.x - node.x) <= VEIN.corruptPortalRange,
    );
    world.spiritVeins.push({
      id: node.id,
      x: node.x,
      state: corruptor ? 'corrupted' : 'dormant',
      buildProgress: 0,
      buildTotal: 0,
      fed: 0,
      linkedPortalId: corruptor?.id ?? null,
      pulse: rng() * Math.PI * 2,
    });
  }

  // v0.3 隐士茅庐
  for (const hut of levelConfig.hermitHuts ?? []) {
    world.hermits.push({
      id: `hermit_${hut.kind}`,
      kind: hut.kind,
      x: hut.x,
      y: VIEW.groundY,
      hutX: hut.x,
      state: 'hut',
      assignedBuildingId: null,
      unlocked: false,
      anim: rng() * 4,
    });
  }

  // 主殿周边伴生建筑
  const hall = getHall(world);
  hall.x = 0;
  world.structures.push(
    makeStructure('shop_sword', 'shop', 128, {
      shop: 'sword',
      tool: 'sword',
      variant: 'sword',
      level: 1,
    }),
    makeStructure('shop_hammer', 'shop', -128, {
      shop: 'hammer',
      tool: 'hammer',
      variant: 'hammer',
      level: 1,
    }),
    makeStructure('shop_hoe', 'shop', 226, {
      shop: 'hoe',
      tool: 'hoe',
      variant: 'hoe',
      level: 1,
      active: false,
    }),
    makeStructure('shop_knight', 'shop', 306, {
      shop: 'knight',
      tool: 'shield',
      variant: 'knight',
      level: 1,
      active: false,
    }),
    makeStructure('bank', 'shop', -206, {
      shop: 'bank',
      variant: 'bank',
      level: 1,
      active: false,
    }),
    makeStructure('alchemy', 'shop', -74, {
      variant: 'danlu',
      level: 1,
      active: false,
    }),
    makeStructure('banner_west', 'shop', -452, {
      variant: 'banner',
      level: 1,
    }),
    makeStructure('banner_east', 'shop', 452, {
      variant: 'banner',
      level: 1,
    }),
  );

  // 护庙古树：破庙与小筑左右各一
  for (const s of world.structures) {
    if ((s.kind === 'camp' || s.kind === 'merchant') && s.kind === 'camp') {
      world.trees.push(makeTree(world, s.x - 96, 'pine', s.id));
      world.trees.push(makeTree(world, s.x + 104, 'bamboo', s.id));
    }
    if (s.kind === 'merchant') {
      world.trees.push(makeTree(world, s.x - 88, 'bamboo', s.id));
      world.trees.push(makeTree(world, s.x + 92, 'pine', s.id));
    }
  }

  // 全图古树：约每 86px 一株，避开地标与核心区
  const landmarks = levelConfig.landmarks;
  for (let x = VIEW.worldMinX + 60; x <= VIEW.worldMaxX - 60; x += 84) {
    const jitter = (rng() - 0.5) * 44;
    const tx = x + jitter;
    if (Math.abs(tx) < 90) continue;
    const blocked = landmarks.some((lm) => Math.abs(lm.x - tx) < 78);
    if (blocked) continue;
    const nearTree = world.trees.some((t) => Math.abs(t.x - tx) < 46);
    if (nearTree) continue;
    const roll = rng();
    const variant = roll < 0.45 ? 'pine' : roll < 0.75 ? 'pine_b' : roll < 0.92 ? 'bamboo' : 'bamboo_b';
    world.trees.push(makeTree(world, tx, variant, null));
  }

  world.trees.sort((a, b) => a.x - b.x);
  // v0.2：阵墙内聚灵幼树，向 160px 内灵田提供 +15% 产出
  world.trees.push(makeTree(world, -300, 'sapling', null));
  world.trees.push(makeTree(world, 336, 'sapling', null));
  world.trees.sort((a, b) => a.x - b.x);
  refreshSanctuaryTrees(world);

  // 开局两名徘徊散修（新手引导）
  const v1 = makeDisciple(world, 'vagrant', -205);
  const v2 = makeDisciple(world, 'vagrant', 172);
  v1.campId = 'opening';
  v2.campId = 'opening';
  v1.targetX = -230;
  v2.targetX = 195;

  // 初始灵兽
  for (let i = 0; i < 5; i++) {
    makeWildlife(world, 'rabbit', -1200 + rng() * 2600);
  }
  for (let i = 0; i < 3; i++) {
    makeWildlife(world, 'deer', 2200 + rng() * 1200);
  }

  world.player.x = levelConfig.playerSpawn.x;
  world.cameraX = world.player.x;
  world.guide.targetX = 0;
  world.guide.x = world.player.x + 40;

  return world;
}

function makeTree(
  world: World,
  x: number,
  variant: Tree['variant'],
  protectedFor: string | null,
): Tree {
  return {
    id: world.nextId++,
    x,
    variant,
    chopped: false,
    marked: false,
    protectedFor,
    growth: 1,
    anim: Math.random() * 6,
    sanctuary: false,
  };
}

/**
 * v0.2 护庙古树：破庙 ±180 / 散商小筑 ±160 范围内，仅存的最后一棵被伐将令建筑荒废。
 * 这里把每座受保护建筑「最近的一棵」标记为 sanctuary：禁止自动标记，须掌门长按 0.6s 确认。
 */
export function refreshSanctuaryTrees(world: World): void {
  for (const t of world.trees) t.sanctuary = false;
  const protectors = world.structures.filter(
    (s) => (s.kind === 'camp' || s.kind === 'merchant') && s.active,
  );
  for (const b of protectors) {
    const candidates = world.trees.filter((t) => t.protectedFor === b.id && !t.chopped);
    if (candidates.length === 0) continue;
    candidates.sort((a, c) => Math.abs(a.x - b.x) - Math.abs(c.x - b.x));
    candidates[0]!.sanctuary = true;
  }
  for (const t of world.trees) {
    if (t.sanctuary) t.marked = false;
  }
}

/** 砍倒古树后沿地面蔓延的草甸（12 px/s，最宽 64px） */
export function spawnGrassPatch(world: World, x: number): GrassPatch {
  const patch: GrassPatch = {
    id: world.nextId++,
    x,
    width: 0,
    growth: 0,
    age: 0,
  };
  world.grass.push(patch);
  if (world.grass.length > 80) world.grass.shift();
  return patch;
}

/** 非冬季草地均可食草（砍树草甸只是可视化强调） */
export function canGraze(world: World): boolean {
  return world.time.season !== 'winter';
}

export function guideTo(world: World, x: number): void {
  world.guide.targetX = x;
  world.guide.targetY = VIEW.groundY - 46;
  world.guide.active = true;
  world.guide.alpha = 1;
}

export function updateGuide(world: World, dt: number): void {
  const g: GuideState = world.guide;
  if (!g.active) return;
  g.x += (g.targetX - g.x) * Math.min(1, dt * 1.6);
  g.y = VIEW.groundY - 58 + Math.sin(world.elapsed * 1.8) * 5;
  g.timer += dt;
  if (g.timer > 22) {
    g.alpha = Math.max(0, 1 - (g.timer - 22) / 6);
    if (g.alpha <= 0) g.active = false;
  }
}

export function nearbyTrees(world: World, x: number, radius: number): Tree[] {
  return treesNear(world, x, radius);
}

export function createGuideStep(world: World): void {
  switch (world.tutorialStep) {
    case 0:
      guideTo(world, 0);
      break;
    case 1:
      guideTo(world, -205);
      break;
    case 2:
      guideTo(world, -520);
      break;
    default:
      world.guide.active = false;
  }
}

export function totalLootOnGround(world: World): number {
  let n = 0;
  for (const c of world.coins) n += c.value;
  return n;
}

export function nearestEnemy(world: World, x: number, radius: number): Enemy | null {
  let best: Enemy | null = null;
  let bestDist = radius;
  for (const e of world.enemies) {
    if (e.gone || e.flying) continue;
    const d = Math.abs(e.x - x);
    if (d < bestDist) {
      best = e;
      bestDist = d;
    }
  }
  return best;
}

export function nearestEnemyAny(world: World, x: number, radius: number): Enemy | null {
  let best: Enemy | null = null;
  let bestDist = radius;
  for (const e of world.enemies) {
    if (e.gone) continue;
    const d = Math.abs(e.x - x);
    if (d < bestDist) {
      best = e;
      bestDist = d;
    }
  }
  return best;
}

export function nearestDisciple(
  world: World,
  x: number,
  radius: number,
  filter?: (d: Disciple) => boolean,
): Disciple | null {
  let best: Disciple | null = null;
  let bestDist = radius;
  for (const d of world.disciples) {
    if (d.gone || d.role === 'vagrant') continue;
    if (filter && !filter(d)) continue;
    const dist = Math.abs(d.x - x);
    if (dist < bestDist) {
      best = d;
      bestDist = dist;
    }
  }
  return best;
}

export function builtWalls(world: World): Structure[] {
  return world.structures.filter((s) => s.kind === 'wall' && s.level > 0 && s.hp > 0);
}

export function outerWallX(world: World, side: -1 | 1): number | null {
  const walls = builtWalls(world).filter((w) => Math.sign(w.x) === side);
  if (walls.length === 0) return null;
  let best = walls[0]!;
  for (const w of walls) {
    if (side > 0 ? w.x > best.x : w.x < best.x) best = w;
  }
  return best.x;
}

export function towerCapacity(tower: Structure): number {
  if (tower.kind !== 'tower' || tower.buildTime > 0) return 0;
  return [0, 1, 2, 3][tower.level] ?? 0;
}

export { treesNear };

