/**
 * 《灵脉双尊》核心数据类型定义
 * 世界状态为纯数据（可 JSON 序列化），渲染与 React 层只读。
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';
export type GameStatus = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';
export type Facing = -1 | 1;

export type StructureKind =
  | 'hall'
  | 'wall'
  | 'tower'
  | 'farm'
  | 'shop'
  | 'camp'
  | 'merchant'
  | 'shrine'
  | 'chest'
  | 'dock'
  | 'portal'
  | 'cliff';

export type ShopKind = 'sword' | 'hammer' | 'hoe' | 'knight' | 'bank' | 'farm_works';

export type ToolKind = 'sword' | 'hammer' | 'hoe' | 'shield';

export type DiscipleRole = 'vagrant' | 'peasant' | 'builder' | 'archer' | 'farmer' | 'knight';

export type DiscipleState =
  | 'idle'
  | 'walk'
  | 'hunt'
  | 'aim'
  | 'shoot'
  | 'toWork'
  | 'work'
  | 'repair'
  | 'chop'
  | 'build'
  | 'boat'
  | 'station'
  | 'flee'
  | 'march'
  | 'fight'
  | 'push'
  | 'graze'
  | 'dead';

export type EnemyType = 'greedling' | 'masked' | 'floater';
export type EnemyState = 'march' | 'attack' | 'steal' | 'flee' | 'grab' | 'carry' | 'dead';

export type WildlifeType = 'rabbit' | 'deer' | 'boar';

export type ToastKind = 'info' | 'good' | 'warn' | 'bad';

/** 无障碍与视听强度设置（暂停菜单可切换，随存档保存） */
export interface AccessibilitySettings {
  screenShake: boolean;
  bloodFlash: boolean;
  largePrompts: boolean;
}

/** 砍倒古树后蔓延的草甸（灵兔刷新与坐骑食草区域） */
export interface GrassPatch {
  id: number;
  x: number;
  width: number;
  growth: number;
  age: number;
}

/** 中途离开建筑时，等待 1.2 秒后退回的灵石记录 */
export interface SlotRefund {
  id: string;
  x: number;
  fed: number;
  timer: number;
  leaving: boolean;
}

/** 主殿 Lv.3 筑基雷劫演出 */
export interface TribulationState {
  active: boolean;
  timer: number;
  total: number;
  bolts: number;
  nextBolt: number;
}

export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
  ttl: number;
  maxTtl: number;
}

export interface TimeState {
  day: number;
  phase: DayPhase;
  /** 当日已流逝秒数 0..dayLength */
  phaseTime: number;
  dayLength: number;
  season: Season;
  seasonDay: number;
  /** 今夜是否为血煞天劫夜 */
  bloodMoon: boolean;
  /** 下一次入夜是否为血月（毁隙报复 / 五日周期） */
  bloodMoonNext: boolean;
  /** 血月次日风平浪静，当夜不刷怪 */
  calmNight: boolean;
  /** 0=深夜 1=正午，用于渲染光照 */
  light: number;
  elapsed: number;
  timeScale: number;
}

export interface Player {
  x: number;
  y: number;
  vx: number;
  facing: Facing;
  stamina: number;
  staminaMax: number;
  mount: 'idle' | 'walk' | 'run' | 'graze' | 'tired';
  skillTimer: number;
  skillCooldown: number;
  crown: boolean;
  invuln: number;
  dropCooldown: number;
  feedCooldown: number;
  knockback: number;
  elixirTimer: number;
  anim: number;
  /** 当前朝向的交互目标（建筑 id），供渲染气泡提示 */
  focusId: string | null;
  /** 聚宝堂自动取石冷却 */
  bankTimer: number;
  /** v0.2：本帧输入方向 */
  moveDir: -1 | 0 | 1;
  /** v0.2：双击方向键锁定的疾驰态 */
  sprintLocked: boolean;
  lastTapDir: -1 | 1 | null;
  lastTapAt: number;
  /** 停步食草计时 */
  grazeTimer: number;
  /** 力竭锁定剩余秒数 */
  tiredTimer: number;
  /** 低耐力喘息雾气节拍 */
  breathTimer: number;
  /** 投石按住时长（秒） */
  throwHold: number;
  /** 是否已进入长按连投 */
  throwCharged: boolean;
  /** 满槽冷却锁剩余秒数 */
  slotLock: number;
  /** 输入缓冲剩余秒数 */
  bufferedThrow: number;
  /** 护庙古树长按确认计时 */
  sanctuaryHold: number;
  /** 转向扬尘计数 */
  skidTimer: number;
}

export interface Structure {
  id: string;
  kind: StructureKind;
  x: number;
  /** 0 = 空槽/土堆/未建，1..3 = 等级 */
  level: number;
  maxLevel: number;
  hp: number;
  maxHp: number;
  /** 建造剩余工时（秒），0 表示无在建 */
  buildTime: number;
  buildTotal: number;
  /** 当前已投入灵石数 */
  fed: number;
  /** 旗舰/特殊进度（船板等） */
  progress: number;
  talisman: boolean;
  active: boolean;
  variant: string;
  stock: number;
  tool: ToolKind | null;
  shop: ShopKind | null;
  timer: number;
  requiredForVictory: boolean;
  destroyed: boolean;
  /** 已下达出征令的待命点 */
  sortieReady: boolean;
  /** 建筑朝向（-1 西 / 1 东），影响箭塔站位 */
  facing: Facing;
  /** v0.2：护庙/裂隙预警红闪剩余秒数 */
  warnTimer: number;
  /** v0.2：裂隙反扑阈值阶段 0..4 */
  warnStage: number;
}

export interface Tree {
  id: number;
  x: number;
  variant: 'pine' | 'pine_b' | 'bamboo' | 'bamboo_b' | 'sapling';
  chopped: boolean;
  marked: boolean;
  protectedFor: string | null;
  growth: number;
  anim: number;
  /** v0.2：护庙古树（最后一道屏障，禁止自动标记，须长按确认） */
  sanctuary: boolean;
}

export interface Coin {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  age: number;
  settled: boolean;
  bounce: number;
  /** 被魔物持有 */
  heldBy: number | null;
  anim: number;
  /** 落地后暂不可被掌门拾取的时长（投石给出时避免立刻捡回） */
  pickupDelay: number;
  /** v0.2：散修争抢锁，避免多人锁定同一枚灵石 */
  reservedBy: number | null;
  /** v0.2：退石后朝掌门微弱磁吸 */
  magnetToPlayer: boolean;
}

export interface ToolItem {
  id: number;
  x: number;
  y: number;
  vy: number;
  kind: ToolKind;
  settled: boolean;
  age: number;
  anim: number;
}

export interface Disciple {
  id: number;
  role: DiscipleRole;
  x: number;
  y: number;
  vx: number;
  facing: Facing;
  state: DiscipleState;
  stateTime: number;
  targetX: number;
  targetId: string | null;
  task: 'repair' | 'chop' | 'build' | 'boat' | null;
  carry: number;
  hp: number;
  maxHp: number;
  anim: number;
  towerId: string | null;
  squadId: number | null;
  campId: string | null;
  homeX: number;
  gone: boolean;
  /** 工作/建造进度累计 */
  work: number;
  /** 采集冷却 */
  cooldown: number;
  /** v0.2：夜班分配侧翼 */
  nightSide: -1 | 1 | null;
  /** v0.2：夜班驻守坐标（墙内侧 / 哨台） */
  postX: number;
  /** v0.2：护法小队中的编队序号 0..3 */
  squadIndex: number;
  /** v0.2：当前任务键（类型:目标 id），用于并发上限与进度复位 */
  taskKey: string;
  /** v0.2：防卡死采样 */
  lastX: number;
  stuckTimer: number;
}

export interface Enemy {
  id: number;
  type: EnemyType;
  x: number;
  y: number;
  vx: number;
  facing: Facing;
  state: EnemyState;
  stateTime: number;
  hp: number;
  maxHp: number;
  targetX: number;
  targetId: string | null;
  targetKind: 'wall' | 'tower' | 'disciple' | 'player' | 'crown' | 'hall' | 'portal' | null;
  carryingCrown: boolean;
  carryingCoins: number;
  attackCooldown: number;
  anim: number;
  flying: boolean;
  gone: boolean;
  grabTargetId: number | null;
  carryTimer: number;
  fromX: number;
  /** v0.2：受击纯白闪烁剩余秒数 */
  flash: number;
}

export interface Wildlife {
  id: number;
  type: WildlifeType;
  x: number;
  y: number;
  vx: number;
  facing: Facing;
  hp: number;
  maxHp: number;
  state: 'idle' | 'hop' | 'flee' | 'charge' | 'telegraph' | 'hide' | 'dead';
  timer: number;
  anim: number;
  gone: boolean;
  loot: number;
  /** v0.2：寒霜妖猪刨地前摇 / 灵兔受惊连跳计时 */
  warnTimer: number;
  hops: number;
}

export interface Projectile {
  id: number;
  kind: 'sword' | 'shock';
  x: number;
  y: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  damage: number;
  life: number;
  maxLife: number;
  ownerId: number;
  targetId: number | null;
  splash: number;
  anim: number;
}

export interface Vfx {
  id: number;
  kind: 'spark' | 'coin' | 'ring' | 'lightning' | 'dust' | 'blood' | 'heal' | 'splash';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
}

export interface BoatState {
  x: number;
  targetX: number;
  fed: number;
  keel: boolean;
  plankCoins: number;
  built: boolean;
  pushed: boolean;
  atDock: boolean;
  activated: boolean;
  pushTimer: number;
  sailTimer: number;
  anim: number;
  buildTime: number;
  buildTotal: number;
}

export interface Squad {
  id: number;
  targetPortalId: string;
  dir: Facing;
  knightId: number;
  archerIds: number[];
  state: 'march' | 'fight' | 'return';
  /** v0.2：毁隙胜利撤退（+25% 移速） */
  retreat: boolean;
  /** v0.2：接敌前的集结点，护法居最前锋 */
  anchorX: number;
  /** v0.2：出征时编入的御剑数，用于战损止损判定 */
  initialArchers: number;
}

export interface NightState {
  active: boolean;
  bloodMoon: boolean;
  westBudget: number;
  eastBudget: number;
  westTimer: number;
  eastTimer: number;
  spawned: number;
}

export interface GuideState {
  step: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  alpha: number;
  timer: number;
  active: boolean;
}

export interface CrownDrop {
  dropped: boolean;
  x: number;
  y: number;
  vy: number;
  settled: boolean;
  carrierId: number | null;
  anim: number;
  glow: number;
  pickupTimer: number;
}

export interface Stats {
  treesChopped: number;
  coinsEarned: number;
  coinsSpent: number;
  enemiesKilled: number;
  portalsDestroyed: number;
  disciplesRecruited: number;
  daysSurvived: number;
  deaths: number;
  /** v0.2 遥测：中途退石触发次数 */
  slotRefunds: number;
  /** v0.2 遥测：黄昏/夜间被降级为杂役的弟子数 */
  discipleDeaths: number;
  /** v0.2 遥测：两翼调防次数 */
  rebalances: number;
  /** v0.2 遥测：长按确认砍伐护庙古树次数 */
  sanctuaryChops: number;
}

export interface VictoryInfo {
  day: number;
  elapsed: number;
  disciples: number;
  portalsDestroyed: number;
  coinsEarned: number;
}

export interface DefeatInfo {
  day: number;
  reason: string;
  elapsed: number;
}

export interface World {
  schemaVersion: number;
  seed: number;
  status: GameStatus;
  time: TimeState;
  player: Player;
  bag: number;
  bagCap: number;
  bank: number;
  hallLit: boolean;
  hallLevel: number;
  structures: Structure[];
  trees: Tree[];
  coins: Coin[];
  tools: ToolItem[];
  disciples: Disciple[];
  enemies: Enemy[];
  wildlife: Wildlife[];
  projectiles: Projectile[];
  vfx: Vfx[];
  boat: BoatState;
  crown: CrownDrop;
  squads: Squad[];
  night: NightState;
  guide: GuideState;
  cameraX: number;
  cameraShake: number;
  nextId: number;
  toasts: Toast[];
  hint: string;
  stats: Stats;
  victory: VictoryInfo | null;
  defeat: DefeatInfo | null;
  tutorialStep: number;
  elapsed: number;
  rng: number;
  lastSaveDay: number;
  tutorialDone: boolean;
  /** v0.2 新增状态 */
  settings: AccessibilitySettings;
  grass: GrassPatch[];
  slotRefund: SlotRefund | null;
  tribulation: TribulationState;
  /** 临时顿帧（秒），命中面具碎裂 / 金印坠地时短暂冻结逻辑 */
  hitstop: number;
  /** 夜班调度缓存签名（不参与玩法，仅用于触发重算） */
  aiWallSignature: string;
  /** v0.2：最近一次两翼配平的日期 */
  aiRebalanceDay: number;
  /** 今夜血月主攻方向（用于两翼威胁权重） */
  bloodMoonSide: -1 | 1;
}

/** React HUD 低频快照 */
export interface HudSnapshot {
  status: GameStatus;
  day: number;
  season: Season;
  seasonName: string;
  phase: DayPhase;
  phaseLabel: string;
  phaseProgress: number;
  secondsLeftInPhase: number;
  bloodMoonTonight: boolean;
  stones: number;
  bagCap: number;
  bank: number;
  hallLevel: number;
  hallLit: boolean;
  hasCrown: boolean;
  crownDropped: boolean;
  hint: string;
  toasts: Toast[];
  victory: VictoryInfo | null;
  defeat: DefeatInfo | null;
  disciples: {
    vagrant: number;
    peasant: number;
    builder: number;
    archer: number;
    farmer: number;
    knight: number;
  };
  enemiesAlive: number;
  portalsLeft: number;
  boatStage: string;
  boatProgress: number;
  tutorialStep: number;
  speed: number;
  saveExists: boolean;
  muted: boolean;
  stats: Stats;
  /** v0.2 */
  stamina: number;
  staminaMax: number;
  tired: boolean;
  bagWarning: boolean;
  settings: AccessibilitySettings;
}

/** 开发遥测（仅本地，不上传） */
export interface Telemetry {
  fps: number;
  p99FrameMs: number;
  avgFrameMs: number;
  entityCount: number;
  slotRefunds: number;
  discipleDeaths: number;
  rebalances: number;
}

export interface LevelConfig {
  levelId: string;
  name: string;
  worldBounds: { minX: number; maxX: number; groundY: number };
  timeConfig: {
    dayDurationSec: number;
    daylightSec: number;
    duskSec: number;
    nightSec: number;
    daysPerSeason: number;
    bloodMoonIntervalDays: number;
  };
  playerSpawn: { x: number; initialSpiritStones: number; mountId: string };
  landmarks: LandmarkConfig[];
  victoryCondition: {
    requiredDestroyedPortals: string[];
    boatLaunchedAtDock: boolean;
  };
}

export interface LandmarkConfig {
  id: string;
  type: string;
  x: number;
  hp?: number;
  cost?: number;
  buffDays?: number;
  stones?: number;
  protectedTreeRadius?: number;
  keelCost?: number;
  plankTotalCost?: number;
  launchCost?: number;
  initialLevel?: number;
  destructibleInMvp?: boolean;
  requiredForVictory?: boolean;
}
