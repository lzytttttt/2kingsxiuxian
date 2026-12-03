/**
 * v0.2 打磨迭代可热调参数表（v0.3 增加 localStorage 持久化）。
 *
 * 唯一事实来源：docs/0.2-mvppolish/data/tuning_params_v0_2.json
 * 运行时通过 `TUNING` 单例读取；DevDebugPanel 可直接改写并在本局立即生效。
 * v0.3：调参自动写入 localStorage（lingmai_tuning_override_v03），刷新页面仍保留；
 * 「重置」会同时清空覆盖并恢复 JSON 基线。
 */
import { TUNING_STORAGE_KEY } from './balance';
import rawTuning from './tuning_params_v0_2.json';

export interface MovementPhysicsTuning {
  walkMaxSpeedPxS: number;
  runMaxSpeedPxS: number;
  tiredMaxSpeedPxS: number;
  accelWalkPxS2: number;
  accelRunPxS2: number;
  decelFrictionPxS2: number;
  turnDecelPxS2: number;
}

export interface StaminaTuning {
  max: number;
  sprintDrainPerSec: number;
  passiveRegenPerSec: number;
  grazeTriggerDelaySec: number;
  grazeRegenPerSec: number;
  lowWarningThreshold: number;
  exhaustedLockSec: number;
}

export interface InputFeelTuning {
  doubleTapSprintWindowMs: number;
  shortPressMaxMs: number;
  rapidDropIntervalMs: number;
  slotCompleteLockMs: number;
  inputBufferWindowMs: number;
  gamepadDeadzone: number;
  gamepadSprintStickThreshold: number;
}

export interface SceneInteractionTuning {
  slotMagnetRadiusPx: number;
  slotHideHysteresisPx: number;
  partialSlotRefundDelaySec: number;
  partialSlotRefundLeaveDistPx: number;
  sanctuaryTreeExtraHoldSec: number;
  coinBounceRestitution: number;
  purseMaxStones: number;
  purseWarningRatio: number;
  deerSpookDetectRangePx: number;
  talismanWaveTriggerHpRatio: number;
  talismanWaveRadiusPx: number;
  talismanWaveKnockbackPx: number;
  talismanWaveDamage: number;
}

export interface ShakePreset {
  amplitudePx: number;
  durationMs: number;
}

export interface CameraJuiceTuning {
  lookAheadWalkPx: number;
  lookAheadRunPx: number;
  cameraLerpSpeed: number;
  hitFlashDurationMs: number;
  maskBreakHitstopMs: number;
  crownDropHitstopMs: number;
  screenShakePresets: {
    maskBreak: ShakePreset;
    talismanWave: ShakePreset;
    crownDrop: ShakePreset;
    bloodMoon: ShakePreset;
  };
}

export interface BuilderTaskRule {
  weight: number;
  maxWorkers: number;
}

export interface AiRulesTuning {
  stopOuterTasksAtDaySec: number;
  forceRetreatAtDaySec: number;
  outerCancelDistancePx: number;
  retreatSpeedMultiplier: number;
  victoryRetreatSpeedMultiplier: number;
  nightGateSafetyLock: boolean;
  wallRepairSafeInsetPx: number;
  archerRebalanceHysteresisCount: number;
  autoCoinHandinRadiusPx: number;
  stuckDetectionSec: number;
  stuckMinDisplacementPx: number;
  builderTaskWeights: {
    repairOuterWall: BuilderTaskRule;
    boatPushOrKeel: BuilderTaskRule;
    buildWallOrTower: BuilderTaskRule;
    buildFarmOrShop: BuilderTaskRule;
    chopTree: BuilderTaskRule;
  };
  knightSquadFormationOffsetsPx: number[];
  knightEngagePortalRangePx: number;
}

export interface TuningConfig {
  schemaVersion: string;
  iteration: string;
  movementPhysics: MovementPhysicsTuning;
  stamina: StaminaTuning;
  inputFeel: InputFeelTuning;
  sceneInteraction: SceneInteractionTuning;
  cameraAndJuice: CameraJuiceTuning;
  aiRules: AiRulesTuning;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const DEFAULTS: TuningConfig = clone(rawTuning as unknown as TuningConfig);

/** 运行时热调参数（DevDebugPanel 直接读写） */
export const TUNING: TuningConfig = clone(DEFAULTS);

const SECTIONS: (keyof TuningConfig)[] = [
  'movementPhysics',
  'stamina',
  'inputFeel',
  'sceneInteraction',
  'cameraAndJuice',
  'aiRules',
];

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function isNumberRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** v0.3：读取 localStorage 覆盖值（仅接受数值字段，避免脏数据破坏手感） */
function applyStoredOverrides(): void {
  const s = storage();
  if (!s) return;
  try {
    const raw = s.getItem(TUNING_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<Record<keyof TuningConfig, unknown>>;
    for (const section of SECTIONS) {
      const src = parsed[section];
      if (!isNumberRecord(src)) continue;
      const dst = TUNING[section] as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(src)) {
        if (typeof value === 'number' && Number.isFinite(value) && typeof dst[key] === 'number') {
          dst[key] = value;
        }
      }
    }
  } catch {
    /* 忽略损坏的覆盖数据 */
  }
}

applyStoredOverrides();

export function defaultTuning(): TuningConfig {
  return clone(DEFAULTS);
}

/** v0.3：把当前热调结果写入 localStorage */
export function persistTuning(): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(TUNING_STORAGE_KEY, JSON.stringify(TUNING));
  } catch {
    /* 浏览器隐私模式可能禁用 localStorage */
  }
}

export function hasStoredTuning(): boolean {
  const s = storage();
  if (!s) return false;
  try {
    return s.getItem(TUNING_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function resetTuning(): void {
  const fresh = clone(DEFAULTS);
  Object.assign(TUNING, fresh);
  TUNING.movementPhysics = fresh.movementPhysics;
  TUNING.stamina = fresh.stamina;
  TUNING.inputFeel = fresh.inputFeel;
  TUNING.sceneInteraction = fresh.sceneInteraction;
  TUNING.cameraAndJuice = fresh.cameraAndJuice;
  TUNING.aiRules = fresh.aiRules;
  const s = storage();
  if (s) {
    try {
      s.removeItem(TUNING_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
}

export function exportTuningJson(): string {
  return JSON.stringify(TUNING, null, 2);
}

/** 供调试面板显示的扁平字段定义 */
export interface TuningSliderSpec {
  section: 'movementPhysics' | 'inputFeel' | 'cameraAndJuice' | 'aiRules' | 'sceneInteraction';
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
}

export const TUNING_SLIDERS: TuningSliderSpec[] = [
  { section: 'movementPhysics', key: 'walkMaxSpeedPxS', label: '巡航极速', min: 80, max: 220, step: 1 },
  { section: 'movementPhysics', key: 'runMaxSpeedPxS', label: '疾驰极速', min: 140, max: 340, step: 1 },
  { section: 'movementPhysics', key: 'accelRunPxS2', label: '疾驰加速度', min: 300, max: 1800, step: 10 },
  { section: 'movementPhysics', key: 'decelFrictionPxS2', label: '松键摩擦', min: 200, max: 1600, step: 10 },
  { section: 'movementPhysics', key: 'turnDecelPxS2', label: '转向急停', min: 400, max: 3000, step: 10 },
  { section: 'inputFeel', key: 'shortPressMaxMs', label: '短按阈值', min: 80, max: 320, step: 10 },
  { section: 'inputFeel', key: 'rapidDropIntervalMs', label: '连投间隔', min: 80, max: 320, step: 10 },
  { section: 'inputFeel', key: 'slotCompleteLockMs', label: '满槽锁', min: 100, max: 900, step: 10 },
  { section: 'sceneInteraction', key: 'slotMagnetRadiusPx', label: '槽位磁吸', min: 16, max: 56, step: 1 },
  { section: 'cameraAndJuice', key: 'lookAheadWalkPx', label: '步行前瞻', min: 0, max: 100, step: 1 },
  { section: 'cameraAndJuice', key: 'lookAheadRunPx', label: '疾驰前瞻', min: 0, max: 140, step: 1 },
  { section: 'cameraAndJuice', key: 'cameraLerpSpeed', label: '镜头阻尼', min: 1, max: 12, step: 0.1 },
  { section: 'aiRules', key: 'stopOuterTasksAtDaySec', label: '停派远征(s)', min: 80, max: 160, step: 1 },
  { section: 'aiRules', key: 'forceRetreatAtDaySec', label: '强制回撤(s)', min: 100, max: 180, step: 1 },
];
