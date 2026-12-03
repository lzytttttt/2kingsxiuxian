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
  | 'cliff'
  /** v0.3：宗门藏宝阁（极品灵髓跨局仓库） */
  | 'vault'
  /** v0.3：灵兽栏（已解锁坐骑免费切换） */
  | 'stable'
  /** v0.3：天工坊（制造破阵弩车） */
  | 'workshop';

export type ShopKind = 'sword' | 'hammer' | 'hoe' | 'knight' | 'bank' | 'farm_works';

/** v0.3 灵兽坐骑：青风灵鹿 / 赤炎狻猊 / 玄冥灵龟 */
export type MountType = 'deer' | 'lion' | 'turtle';

export type HermitKind = 'array_master' | 'alchemist';

export type SpiritVeinState = 'corrupted' | 'dormant' | 'building' | 'active';

export type SiegeState = 'idle' | 'pushing' | 'firing' | 'destroyed';

/** 伤害来源：镇狱魔将仅减免远程投射物，雷/近战/弩车全额生效 */
export type DamageSource = 'melee' | 'projectile' | 'lightning' | 'siege' | 'aoe';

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

export type EnemyType = 'greedling' | 'masked' | 'floater' | 'breeder' | 'crusher';
export type EnemyState =
  | 'march'
  | 'attack'
  | 'steal'
  | 'flee'
  | 'grab'
  | 'carry'
  | 'charge'
  | 'dead';

export type WildlifeType = 'rabbit' | 'deer' | 'boar';

export type ToastKind = 'info' | 'good' | 'warn' | 'bad';

/** 无障碍与视听强度设置（暂停菜单可切换，随存档保存） */
export interface AccessibilitySettings {
  screenShake: boolean;
  bloodFlash: boolean;
  largePrompts: boolean;
  /** v0.3：手柄震动总开关（无手柄时自动跳过） */
  gamepadVibration: boolean;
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

/** 雷劫状态：tier1 = 主殿 Lv3 筑基演出；tier2 = 主动金丹雷劫博弈 */
export interface TribulationState {
  active: boolean;
  timer: number;
  total: number;
  bolts: number;
  nextBolt: number;
  tier: 1 | 2;
  /** 与血月/血月前夜重叠：劫潮增强，成功奖励翻倍 */
  overlapBloodMoon: boolean;
  /** 已完成渡劫的层级：1=筑基，2=金丹 */
  completedTiers: number[];
  /** tier2 统计：天雷被雷塔/金符导引次数 */
  redirected: number;
  /** tier2 统计：直接轰击防线的次数 */
  wallHits: number;
}

/** v0.3 地脉灵眼（灵脉节点） */
export interface SpiritVeinNode {
  id: string;
  x: number;
  state: SpiritVeinState;
  /** 施工剩余秒数 */
  buildProgress: number;
  buildTotal: number;
  fed: number;
  /** 污染来源魔隙 id（用于文案与净化判定） */
  linkedPortalId: string | null;
  pulse: number;
}

/** v0.3 野外灵髓石匣（极品灵髓，不可再生） */
export interface MarrowChest {
  id: string;
  x: number;
  amount: number;
  opened: boolean;
}

/** v0.3 灵兽栖息地 */
export interface MountHabitat {
  mountType: MountType;
  x: number;
  discovered: boolean;
  /** 契约已投入灵石（与灵髓门槛共同结算） */
  fed: number;
}

/** v0.3 隐士高人 */
export interface Hermit {
  id: string;
  kind: HermitKind;
  x: number;
  y: number;
  hutX: number;
  state: 'hut' | 'riding' | 'wandering' | 'captured' | 'assigned';
  assignedBuildingId: string | null;
  /** 传承再起后保留的已结识状态（再次迎请免灵髓） */
  unlocked: boolean;
  anim: number;
}

/** v0.3 破阵弩车（灵能战车） */
export interface SiegeUnit {
  id: string;
  side: -1 | 1;
  x: number;
  hp: number;
  maxHp: number;
  state: SiegeState;
  /** 当前推算车阵修人数（由 AI 任务板实时统计） */
  crew: number;
  fireCooldown: number;
  anim: number;
  targetX: number;
}

/** v0.3 护体灵丹（聚灵丹炉逐日炼制的地面拾取物） */
export interface Pill {
  id: number;
  x: number;
  y: number;
  age: number;
  settled: boolean;
}

/** v0.3 掉落的极品灵髓（可被妖魔抢夺，也可被掌门拾回） */
export interface MarrowDrop {
  id: number;
  x: number;
  y: number;
  vy: number;
  age: number;
  settled: boolean;
  claimedBy: number | null;
}

/** v0.3 宗门藏宝阁（跨局永久保留的极品灵髓） */
export interface VaultState {
  marrow: number;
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
  /** v0.3：随身携带的极品灵髓（上限 3） */
  marrow: number;
  /** v0.3：当前坐骑 */
  mountType: MountType;
  /** v0.3：已解锁坐骑（在灵兽栏免费切换） */
  unlockedMounts: MountType[];
  /** v0.3：马背上搭载的隐士 id */
  carryingHermitId: string | null;
  /** v0.3：玄水护罩剩余吸收量 / 持续时间 */
  shieldHp: number;
  shieldTimer: number;
  /** v0.3：灵脉传送冷却 */
  teleportCooldown: number;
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
  /** v0.3：玄水护罩吸收量 / 剩余时间（阵墙） */
  shieldHp: number;
  shieldTimer: number;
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
  task: 'repair' | 'chop' | 'build' | 'boat' | 'vein' | 'siege' | null;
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
  /** v0.3：玄水护罩（金丹护法 / 前线弟子） */
  shieldHp: number;
  shieldTimer: number;
  /** v0.3：护体灵丹（抵挡一次被缴械/击倒） */
  pillBuff: boolean;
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
  /** v0.3：携带的极品灵髓（击杀可夺回） */
  carryingMarrow: number;
  /** v0.3：摄魂魔蝠抓走的隐士 id */
  grabHermitId: string | null;
  /** v0.3：噬灵魔母产卵冷却（秒） */
  spawnCooldown: number;
  /** v0.3：镇狱魔将正面远程减伤（0..1） */
  armorReduction: number;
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
  kind: 'sword' | 'shock' | 'siege';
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
  /** v0.3：弩车重箭可穿透的剩余目标数 */
  pierce: number;
  /** v0.3：伤害来源（镇狱魔将减伤判定） */
  source: DamageSource;
}

export interface Vfx {
  id: number;
  kind:
    | 'spark'
    | 'coin'
    | 'ring'
    | 'lightning'
    | 'dust'
    | 'blood'
    | 'heal'
    | 'splash'
    | 'flame'
    | 'shield'
    | 'marrow';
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
  /** v0.3：拾取极品灵髓数量 */
  marrowCollected: number;
  /** v0.3：消耗极品灵髓数量（坐骑 / 隐士） */
  marrowSpent: number;
  /** v0.3：激活灵脉数量 */
  veinsActivated: number;
  /** v0.3：解锁坐骑数量 */
  mountsUnlocked: number;
  /** v0.3：迎请隐士数量 */
  hermitsRecruited: number;
  /** v0.3：金丹渡劫成功次数 */
  tribulationsPassed: number;
  /** v0.3：破阵弩车射击次数 */
  siegeShots: number;
  /** v0.3：聚灵丹炉炼制护体灵丹数量 */
  pillsBrewed: number;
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
  /** v0.3：当前洞天 id（为第二重洞天预留） */
  levelId: string;
  /** v0.3：宗门藏宝阁 */
  vault: VaultState;
  /** v0.3：地脉灵眼 */
  spiritVeins: SpiritVeinNode[];
  /** v0.3：野外灵髓石匣 */
  marrowChests: MarrowChest[];
  /** v0.3：灵兽栖息地 */
  habitats: MountHabitat[];
  /** v0.3：隐士高人 */
  hermits: Hermit[];
  /** v0.3：破阵弩车 */
  siegeUnits: SiegeUnit[];
  /** v0.3：护体灵丹 */
  pills: Pill[];
  /** v0.3：掉落的极品灵髓 */
  marrowDrops: MarrowDrop[];
  /** v0.3：金丹道统（渡劫成功永久增益，解锁弩车工坊） */
  daoFoundation: boolean;
  /** v0.3：黎明灵脉共鸣为阵墙回血的剩余时间 */
  wallHealTimer: number;
  /** v0.3：云游散商当日是否已资助（每日限 1 次） */
  merchantUsedDay: number;
  /** v0.3：累计血月夜数（决定血月倍率梯度） */
  bloodMoonCount: number;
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
  /** v0.3 灵髓与灵兽 */
  marrow: number;
  marrowCap: number;
  vaultMarrow: number;
  mountType: MountType;
  mountName: string;
  mountSkillReady: boolean;
  carryingHermit: string | null;
  /** v0.3 灵脉 */
  veinsActive: number;
  veinsTotal: number;
  veinsTeleportReady: boolean;
  /** v0.3 金丹道统 / 雷劫 */
  daoFoundation: boolean;
  tribulationActive: boolean;
  tribulationTier: number;
  tribulationRemaining: number;
  tribulationOverlap: boolean;
  /** v0.3 弩车 */
  siegeUnits: number;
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
  /** v0.3 */
  activeVeins: number;
  marrow: number;
  siegeUnits: number;
  enemies: number;
}

export interface LevelConfig {
  levelId: string;
  name: string;
  /** v0.3：洞天主题（第二重洞天预留） */
  theme?: 'qingyun' | 'fire_abyss' | 'frost_sea';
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
  /** v0.3 灵脉节点 */
  spiritVeins?: { id: string; x: number }[];
  /** v0.3 灵髓石匣 */
  marrowChests?: { id: string; x: number; amount: number }[];
  /** v0.3 灵兽栖息地 */
  mountHabitats?: { mountType: MountType; x: number }[];
  /** v0.3 隐士茅庐 */
  hermitHuts?: { kind: HermitKind; x: number }[];
  /** v0.3 季节覆写（地火旱季 / 霜海长冬，第二重洞天预留） */
  seasonOverrides?: { summerDays?: number; winterPenalty?: number };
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
  /** v0.3：灵髓石匣数量 */
  marrow?: number;
  protectedTreeRadius?: number;
  keelCost?: number;
  plankTotalCost?: number;
  launchCost?: number;
  initialLevel?: number;
  destructibleInMvp?: boolean;
  requiredForVictory?: boolean;
}
