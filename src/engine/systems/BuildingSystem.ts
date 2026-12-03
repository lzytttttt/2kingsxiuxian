/**
 * v0.3 兼容门面：
 * BuildingSystem 已按 03_技术架构扩展与代码改造清单 拆分：
 * - BuildingCore.ts            火坛/阵墙/剑塔/灵田/商铺/宝箱/营造推进
 * - TribulationSystem.ts       筑基/金丹雷劫、天雷导引、劫潮
 * - BoatExpeditionSystem.ts    灵舟营造/推舟/启航
 * - ExplorationSystem.ts       灵脉/灵髓/坐骑/隐士/藏宝阁/灵丹
 * - SiegeSystem.ts             天工坊破阵弩车
 * - DamageSystem.ts            结构受击与魔隙摧毁
 * 本文件仅做稳定 API 转出，避免外部调用方大面积改动。
 */
export {
  collectInteractTargets,
  feedTarget,
  findFocus,
  interactableFor,
  startSortie,
  markTrees,
  chopTree,
  completeConstruction,
  updateBuildings,
  updatePartialRefund,
  updateGrass,
  countEnemiesNear,
  nearbyBuilder,
  hallBuiltLevel,
  nearestAlivePortal,
  LEVEL_VICTORY_PORTALS,
  DAY_SECONDS,
  type FeedResult,
} from './BuildingCore';
export type { InteractTarget } from './interact';
export { PRIORITY } from './interact';
export { damageStructure, destroyPortal } from './DamageSystem';
export {
  startTribulation,
  updateTribulation,
  startGoldenTribulation,
  canStartGoldenTribulation,
  updateThunderTowers,
} from './TribulationSystem';
export { boatProgressRatio, updateBoat } from './BoatExpeditionSystem';
export {
  collectExplorationTargets,
  updateExploration,
  tryTeleport,
  applyMount,
  spawnPillsForCauldrons,
  debugActivateVein,
} from './ExplorationSystem';
export { updateSiegeUnits, debugDeploySiege } from './SiegeSystem';
