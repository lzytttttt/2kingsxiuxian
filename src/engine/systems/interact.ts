/**
 * v0.3 交互目标共享类型。
 * 从 BuildingSystem 抽出，避免 BuildingCore / ExplorationSystem 之间循环依赖。
 */
export type InteractKind =
  | 'structure'
  | 'boat'
  | 'dock'
  | 'vein'
  | 'habitat'
  | 'hermit'
  | 'siege'
  | 'vault'
  | 'stable'
  | 'workshop';

export interface InteractTarget {
  id: string;
  x: number;
  /** 需投入的灵石总数 */
  cost: number;
  label: string;
  action: string;
  instant: boolean;
  enabled: boolean;
  reason: string;
  fed: number;
  kind: InteractKind;
  /** v0.2：多目标重叠时的仲裁优先级（越大越优先） */
  priority: number;
  /** v0.2：警示类交互（护庙古树 / 险地） */
  warn: boolean;
  /** v0.2：确认所需长按时长（秒） */
  holdCost: number;
  /** v0.3：额外需要的极品灵髓（可与灵石同时计价） */
  marrowCost: number;
}

export function makeTarget(
  id: string,
  x: number,
  cost: number,
  label: string,
  action: string,
  fed: number,
  enabled = true,
  reason = '',
  kind: InteractKind = 'structure',
  instant = false,
  priority = 50,
  warn = false,
  holdCost = 0,
  marrowCost = 0,
): InteractTarget {
  return {
    id,
    x,
    cost,
    label,
    action,
    instant,
    enabled,
    reason,
    fed,
    kind,
    priority,
    warn,
    holdCost,
    marrowCost,
  };
}

/** 交互仲裁优先级：金印 > 主殿/灵舟 > 阵墙/哨台/灵田 > 灵脉 > 金符 > 阵旗 > 隐士/商铺 */
export const PRIORITY = {
  hall: 100,
  boat: 95,
  defense: 80,
  vein: 76,
  talisman: 70,
  siege: 68,
  banner: 65,
  /** 隐士改造优先于同点位的阵旗出征，避免满级塔/田被阵旗抢占交互 */
  hermit: 72,
  vault: 60,
  stable: 58,
  shop: 55,
  shrine: 52,
  merchant: 50,
  habitat: 48,
  tree: 20,
} as const;
