import type { HermitKind, LevelConfig, MountType, Season } from '../engine/types';
import rawLevel from './level1_config.json';

/** 第一关配置（直接引用文档包 data/level1_config.json） */
export const levelConfig = rawLevel as unknown as LevelConfig;

export const VIEW = {
  width: 480,
  height: 270,
  groundY: 205,
  waterTop: 205,
  worldMinX: levelConfig.worldBounds.minX,
  worldMaxX: levelConfig.worldBounds.maxX,
} as const;

export const DAY = {
  length: levelConfig.timeConfig.dayDurationSec,
  daylight: levelConfig.timeConfig.daylightSec,
  dusk: levelConfig.timeConfig.duskSec,
  night: levelConfig.timeConfig.nightSec,
  dawn: 10,
  daysPerSeason: levelConfig.timeConfig.daysPerSeason,
  bloodMoonInterval: levelConfig.timeConfig.bloodMoonIntervalDays,
} as const;

export const PLAYER = {
  walkSpeed: 145,
  runSpeed: 235,
  skillSpeed: 300,
  staminaMax: 100,
  runDrain: 22,
  walkRegen: 9,
  grazeRegen: 16,
  idleRegen: 30,
  tiredRecoverAt: 35,
  skillCost: 25,
  skillDuration: 2.6,
  skillCooldown: 11,
  interactRange: 62,
  feedInterval: 0.11,
  dropInterval: 0.28,
  bagBase: 12,
  bagPerHall: 4,
  coinMagnet: 14,
  hurtInvuln: 1.6,
} as const;

export const HALL = {
  levels: 3,
  lightCost: 3,
  upgradeCosts: [0, 6, 10, 14],
  names: ['熄灭聚灵火坛', '青木山门', '聚灵道观', '玄石大殿'],
  freeTools: { sword: 2, hammer: 2 },
  buildTime: 7,
  maxHp: [0, 0, 0, 0],
} as const;

export const WALL = {
  costs: [0, 3, 6, 10],
  hp: [0, 120, 320, 700],
  names: ['土堆槽位', '木栅符墙', '青石聚灵墙', '玄铁金刚阵墙'],
  buildTime: [0, 3.5, 4.5, 5.5],
  talismanCost: 3,
  sortieCost: 4,
} as const;

export const TOWER = {
  costs: [0, 3, 6, 9],
  capacity: [0, 1, 2, 3],
  rangeBonus: [0, 0, 0.15, 0.15],
  names: ['石台槽位', '木质望台', '石砌剑阁', '阵法剑塔'],
  buildTime: [0, 3.5, 4.5, 5.5],
} as const;

export const FARM = {
  costs: [0, 5, 8],
  plots: [0, 4, 6],
  yields: [0, 3, 5],
  names: ['灵泉槽位', '灵泉水车', '聚灵药庐'],
  buildTime: [0, 5, 6],
  /** v0.3：110s，抑制中期灵石通胀 */
  harvestTime: 110,
} as const;

export const BOAT = {
  /** v0.3：渡海灵舟总成本 54（12 + 26 + 4 + 12） */
  keelCost: 12,
  plankCost: 26,
  pushCost: 4,
  launchCost: 12,
  buildTime: 9,
  plankWorkTime: 26,
  pushSpeed: 74,
  launchTime: 3.2,
  startX: 950,
  dockX: 5750,
} as const;

export const SHOP = {
  toolCost: { sword: 2, hammer: 3, hoe: 4, shield: 6 } as Record<string, number>,
  maxStock: 5,
  spawnRadius: 26,
} as const;

export const ECON = {
  /** v0.3：日息 6% / 封顶 10，强化备冬储蓄 */
  bankInterest: 0.06,
  bankInterestCap: 10,
  /** v0.3：商贩投入 2 返 8，每日限 1 次 */
  merchantCost: 2,
  merchantReturn: 8,
  merchantDailyLimit: 1,
  chestStones: 10,
  shrineCost: 6,
  shrineBuffDays: 3,
  shrineRangeBonus: 0.15,
  shrineSpeedBonus: 0.15,
  elixirCost: 2,
  elixirDuration: 45,
  vagrantRespawn: 120,
  campMaxVagrants: 2,
  startingBag: 8,
  coinValue: 1,
  bankWithdrawThreshold: 0,
  bankWithdrawAmount: 20,
} as const;

/** v0.3：极品灵髓收支与上限 */
export const MARROW = {
  cap: 3,
  vaultCap: 20,
  chestAmount: 1,
  portalDrop: 1,
  tribulationReward: 1,
  bloodTribulationReward: 2,
} as const;

/** v0.3：地脉灵眼与周天共鸣 */
export const VEIN = {
  activateCost: 8,
  buildTime: 10,
  corruptPortalRange: 620,
  treeClearRadius: 130,
  defenseRange: 1100,
  resonanceFarmBonus: 0.15,
  resonanceStaminaBonus: 0.15,
  dawnHealPerSec: 8,
  dawnHealDuration: 10,
  teleportCost: 1,
  teleportCooldown: 4,
  interactionRange: 58,
} as const;

export interface MountSpec {
  id: MountType;
  name: string;
  title: string;
  speedPxS: number;
  staminaMax: number;
  drainMultiplier: number;
  skillName: string;
  skillDuration: number;
  skillCooldown: number;
  skillStaminaCost: number;
  unlockMarrow: number;
  unlockStones: number;
  habitatX: number;
  description: string;
}

/** v0.3 三种灵兽坐骑（已解锁可在灵兽栏免费切换） */
export const MOUNTS: Record<MountType, MountSpec> = {
  deer: {
    id: 'deer',
    name: '青风灵鹿',
    title: '踏云逐风',
    speedPxS: 235,
    staminaMax: 100,
    drainMultiplier: 0.65,
    skillName: '踏云逐风',
    skillDuration: 2.8,
    skillCooldown: 11,
    skillStaminaCost: 25,
    unlockMarrow: 1,
    unlockStones: 6,
    habitatX: -1550,
    description: '林间奔跑耐力消耗 -35%，技能期间自动吸附沿途灵石',
  },
  lion: {
    id: 'lion',
    name: '赤炎狻猊',
    title: '离火吐息',
    speedPxS: 265,
    staminaMax: 110,
    drainMultiplier: 1,
    skillName: '离火吐息',
    skillDuration: 0.6,
    skillCooldown: 14,
    skillStaminaCost: 20,
    unlockMarrow: 2,
    unlockStones: 8,
    habitatX: 2050,
    description: '平地疾驰极快，技能喷吐灵火灼烧并击退前方魔潮',
  },
  turtle: {
    id: 'turtle',
    name: '玄冥灵龟',
    title: '玄水护罩',
    speedPxS: 200,
    staminaMax: 150,
    drainMultiplier: 0.9,
    skillName: '玄水护罩',
    skillDuration: 4,
    skillCooldown: 16,
    skillStaminaCost: 15,
    unlockMarrow: 2,
    unlockStones: 8,
    habitatX: -3950,
    description: '耐力池 150 且无惧寒冬，技能为周围 240px 友军与阵墙附加护盾',
  },
};

export function mountSpec(type: MountType): MountSpec {
  return MOUNTS[type] ?? MOUNTS.deer;
}

/** v0.3 隐士高人 */
export const HERMIT = {
  recruitMarrow: 2,
  transformCost: 10,
  escortRange: 36,
  kinds: {
    array_master: { name: '阵道隐士', label: '引雷八卦塔', building: 'tower' },
    alchemist: { name: '丹器隐士', label: '聚灵丹炉', building: 'farm' },
  } as Record<HermitKind, { name: string; label: string; building: string }>,
} as const;

/** v0.3 主动金丹雷劫 */
export const TRIBULATION = {
  activeCost: 12,
  activeDuration: 30,
  boltInterval: 6,
  boltDamage: 70,
  boltRadius: 95,
  defenseDamage: 60,
  waveMultiplier: 1.3,
  bloodWaveMultiplier: 1.6,
  archerDamageBonus: 0.25,
} as const;

/** v0.3 破阵弩车 */
export const SIEGE = {
  cost: 10,
  maxPerSide: 1,
  hp: 260,
  speed: 36,
  fireInterval: 2.6,
  range: 360,
  damage: 45,
  breederBonus: 1.5,
  pierce: 3,
  portalDamage: 40,
  crewNeeded: 1,
  advanceWithSquad: 220,
} as const;

/** v0.3 护体灵丹 */
export const PILL = {
  perDay: 2,
  hpBonus: 0.4,
  lifetime: 120,
  pickupRange: 30,
} as const;

export const MOUNT_LABEL: Record<MountType, string> = {
  deer: '青风灵鹿',
  lion: '赤炎狻猊',
  turtle: '玄冥灵龟',
};

export const DISCIPLE = {
  walkSpeed: {
    vagrant: 42,
    peasant: 46,
    builder: 70,
    archer: 78,
    farmer: 65,
    knight: 72,
  } as Record<string, number>,
  buildDps: 0.42,
  repairHps: 14,
  chopTime: 5.5,
  harvestWork: 8,
  huntRange: 330,
  shootRange: 260,
  shootInterval: 1.4,
  lumberCarry: 4,
  maxCarry: 6,
} as const;

export const ENEMY = {
  greedling: {
    hp: 24,
    speed: 92,
    damage: 10,
    interval: 1.1,
    width: 10,
  },
  masked: {
    hp: 84,
    speed: 82,
    damage: 16,
    interval: 1.2,
    width: 12,
  },
  floater: {
    hp: 110,
    speed: 68,
    damage: 0,
    interval: 2.5,
    width: 14,
  },
  /** v0.3 噬灵魔母：每 7s 产 2 只小妖，拆墙 45 */
  breeder: {
    hp: 420,
    speed: 38,
    damage: 45,
    interval: 2.6,
    width: 26,
    spawnInterval: 7,
    spawnCount: 2,
  },
  /** v0.3 镇狱魔将：正面远程减伤 40%，蓄力冲锋震落守军 */
  crusher: {
    hp: 280,
    speed: 72,
    damage: 32,
    interval: 2.2,
    width: 18,
    armor: 0.4,
    chargeInterval: 9,
    chargeSpeed: 190,
    chargeDamage: 58,
  },
} as const;

export const THREAT = {
  /** v0.3 分段温和曲线：2.5 + 1.1*day + 0.03*day^2 + 3.2*activePortals */
  base: 2.5,
  perDay: 1.1,
  perDayQuadratic: 0.03,
  perPortal: 3.2,
  /** 血月倍率按轮次递进：第 1 次 1.75，第 2 次 2.0，第 3 次及以后 2.25 */
  bloodMoonMultipliers: [1.75, 2.0, 2.25],
  weights: { greedling: 1, masked: 3, floater: 6, breeder: 14, crusher: 12 } as Record<string, number>,
  maskedUnlockDay: 4,
  floaterUnlockDay: 8,
  breederUnlockDay: 12,
  crusherUnlockDay: 18,
  firstNightCap: 4,
} as const;

export const SEASONS: { id: Season; name: string; subtitle: string; start: number }[] = [
  { id: 'spring', name: '青阳春', subtitle: '灵草丰茂 · 生机盎然', start: 1 },
  { id: 'summer', name: '炎灵夏', subtitle: '灵鹿成群 · 魔潮渐盛', start: 13 },
  { id: 'autumn', name: '金煞秋', subtitle: '魔气凝重 · 存石备冬', start: 25 },
  { id: 'winter', name: '寒溟冬', subtitle: '大雪封山 · 灵田冰封', start: 37 },
];

export const SEASON_BY_ID = (id: Season) => SEASONS.find((s) => s.id === id) ?? SEASONS[0]!;

export const PHASE_LABEL: Record<string, string> = {
  dawn: '破晓',
  day: '白昼',
  dusk: '黄昏',
  night: '魔潮夜',
};

export const ROLE_LABEL: Record<string, string> = {
  vagrant: '散修',
  peasant: '杂役',
  builder: '阵修',
  archer: '御剑',
  farmer: '灵植',
  knight: '护法',
};

export const TOOL_LABEL: Record<string, string> = {
  sword: '灵木飞剑',
  hammer: '开山灵锤',
  hoe: '药锄灵镰',
  shield: '护法金盾',
};

export const SHOP_LABEL: Record<string, string> = {
  sword: '制符剑坊',
  hammer: '炼器工坊',
  hoe: '灵农坊',
  knight: '执法剑修堂',
  bank: '聚宝堂',
  farm_works: '灵农坊',
};

export const COLORS = {
  gold: '#F4D35E',
  goldDeep: '#D9A441',
  crown: '#FFD700',
  cyan: '#7CE8D8',
  jade: '#5FA8A3',
  ink: '#12182B',
  blood: '#E63946',
  demon: '#2B1438',
  demonEye: '#FF2A4B',
  paper: '#EDE6D6',
  grass: '#4A7C59',
  tree: '#2B523F',
  water: '#2E5A66',
  stone: '#6C757D',
  wood: '#8C6239',
  amber: '#D9822B',
} as const;

export const SAVE_KEY = 'lingmai_save_v1';
/** v0.3 存档结构升级：v1/v2 存档读取时自动补全新增字段 */
export const SAVE_VERSION = 3;

/** v0.3 热调覆盖键（刷新后保留 F1 调参） */
export const TUNING_STORAGE_KEY = 'lingmai_tuning_override_v03';
