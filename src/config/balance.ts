import type { LevelConfig, Season } from '../engine/types';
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
  yields: [0, 4, 5],
  names: ['灵泉槽位', '灵泉水车', '聚灵药庐'],
  buildTime: [0, 5, 6],
  harvestTime: 96,
} as const;

export const BOAT = {
  keelCost: 10,
  plankCost: 20,
  pushCost: 2,
  launchCost: 10,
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
  bankInterest: 0.08,
  bankInterestCap: 8,
  merchantCost: 1,
  merchantReturn: 8,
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
  bankWithdrawAmount: 10,
} as const;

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
} as const;

export const THREAT = {
  base: 3,
  perDay: 1.4,
  perPortal: 4,
  bloodMoonMultiplier: 2.2,
  weights: { greedling: 1, masked: 3, floater: 6 } as Record<string, number>,
  maskedUnlockDay: 4,
  floaterUnlockDay: 8,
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
/** v0.2 存档结构升级：旧 v1 存档读取时自动补全新增字段 */
export const SAVE_VERSION = 2;
