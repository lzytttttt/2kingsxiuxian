import {
  BOAT,
  DAY,
  ECON,
  FARM,
  HALL,
  SHOP,
  TOWER,
  VIEW,
  WALL,
  levelConfig,
} from '../../config/balance';
import { TUNING } from '../../config/tuning';
import type { EventBus } from '../EventBus';
import type { Disciple, Structure, ToolKind, World } from '../types';
import {
  addToast,
  makeDisciple,
  makeEnemy,
  refreshSanctuaryTrees,
  requiredPortalsDestroyed,
  spawnCoin,
  spawnGrassPatch,
  spawnTool,
  spawnVfx,
} from '../WorldState';
import { damageEnemy } from './CombatCore';

export interface InteractTarget {
  id: string;
  x: number;
  cost: number;
  label: string;
  action: string;
  instant: boolean;
  enabled: boolean;
  reason: string;
  fed: number;
  kind: 'structure' | 'boat' | 'dock';
  /** v0.2：多目标重叠时的仲裁优先级（越大越优先） */
  priority: number;
  /** v0.2：警示类交互（护庙古树 / 险地） */
  warn: boolean;
  /** v0.2：确认所需长按时长（秒） */
  holdCost: number;
}

export type FeedResult = 'fed' | 'done' | 'none';

function hallOf(world: World): Structure {
  return world.structures.find((s) => s.kind === 'hall')!;
}

let charityTimer = 0;

export function hallBuiltLevel(world: World): number {
  return world.hallLevel;
}

function target(
  id: string,
  x: number,
  cost: number,
  label: string,
  action: string,
  fed: number,
  enabled = true,
  reason = '',
  kind: InteractTarget['kind'] = 'structure',
  instant = false,
  priority = 50,
  warn = false,
  holdCost = 0,
): InteractTarget {
  return { id, x, cost, label, action, instant, enabled, reason, fed, kind, priority, warn, holdCost };
}

/** 交互仲裁优先级：金印 > 主殿/灵舟 > 阵墙/哨台/灵田 > 金符 > 出征阵旗 > 商铺/散修 > 砍树 */
const PRIORITY = {
  hall: 100,
  boat: 95,
  defense: 80,
  talisman: 70,
  banner: 65,
  shop: 55,
  shrine: 52,
  merchant: 50,
  tree: 20,
} as const;

/** 收集全图可交互项（每帧重建，轻量） */
export function collectInteractTargets(world: World): InteractTarget[] {
  const out: InteractTarget[] = [];
  const hall = hallOf(world);
  const knights = world.disciples.filter((d) => d.role === 'knight' && !d.gone).length;
  const squadActive = world.squads.some((s) => s.state !== 'return');

  for (const s of world.structures) {
    switch (s.kind) {
      case 'hall': {
        if (s.buildTime > 0) break;
        if (!world.hallLit) {
          out.push(target(s.id, s.x, HALL.lightCost, '点亮聚灵火坛', 'hall_light', s.fed, true, '', 'structure', false, PRIORITY.hall));
        } else if (s.level < HALL.levels) {
          const cost = HALL.upgradeCosts[s.level + 1] ?? 14;
          out.push(
            target(s.id, s.x, cost, `主殿升至 ${HALL.names[s.level + 1]}`, 'hall_upgrade', s.fed, true, '', 'structure', false, PRIORITY.hall),
          );
        }
        break;
      }
      case 'wall': {
        if (s.buildTime > 0) break;
        if (s.level === 0) {
          out.push(
            target(
              s.id,
              s.x,
              WALL.costs[1] ?? 3,
              '营造木栅符墙',
              'wall_build',
              s.fed,
              world.hallLevel >= 1,
              '需先将主殿升至青木山门',
              'structure',
              false,
              PRIORITY.defense,
            ),
          );
        } else if (s.level >= 2 && !s.talisman && s.hp >= s.maxHp) {
          // 青石及以上满血阵墙：先贴镇魔金符（副槽），再考虑继续加固
          out.push(
            target(s.id, s.x, WALL.talismanCost, '贴镇魔金符', 'wall_talisman', 0, true, '', 'structure', false, PRIORITY.talisman),
          );
        } else if (s.level < 3) {
          const cost = WALL.costs[s.level + 1] ?? 6;
          out.push(
            target(
              s.id,
              s.x,
              cost,
              `加固为 ${WALL.names[s.level + 1]}`,
              'wall_build',
              s.fed,
              world.hallLevel >= s.level + 1,
              '需先提升主殿等级',
              'structure',
              false,
              PRIORITY.defense,
            ),
          );
        } else if (!s.talisman) {
          out.push(
            target(s.id, s.x, WALL.talismanCost, '贴镇魔金符', 'wall_talisman', 0, false, '需先用阵修修满墙体', 'structure', false, PRIORITY.talisman),
          );
        }
        break;
      }
      case 'tower': {
        if (s.buildTime > 0) break;
        if (s.level < 3) {
          const cost = TOWER.costs[s.level + 1] ?? 3;
          out.push(
            target(
              s.id,
              s.x,
              cost,
              `营造 ${TOWER.names[s.level + 1]}`,
              'tower_build',
              s.fed,
              world.hallLevel >= s.level + 1,
              '需先提升主殿等级',
              'structure',
              false,
              PRIORITY.defense,
            ),
          );
        }
        break;
      }
      case 'farm': {
        if (s.buildTime > 0) break;
        if (s.level < 2) {
          const cost = FARM.costs[s.level + 1] ?? 5;
          out.push(
            target(
              s.id,
              s.x,
              cost,
              s.level === 0 ? '开垦灵田药圃' : '扩建聚灵药庐',
              'farm_build',
              s.fed,
              world.hallLevel >= 2,
              '需主殿升至聚灵道观',
              'structure',
              false,
              PRIORITY.defense,
            ),
          );
        }
        break;
      }
      case 'shop': {
        if (s.shop === 'bank') {
          if (world.hallLevel >= 2) {
            out.push(target(s.id, s.x, 1, '存入 1 灵石生息', 'bank_deposit', 0, true, '', 'structure', true, PRIORITY.shop));
          }
          break;
        }
        if (s.variant === 'banner') {
          const dir = s.x < 0 ? -1 : 1;
          const portal = nearestAlivePortal(world, dir);
          if (!s.active) break;
          out.push(
            target(
              s.id,
              s.x,
              WALL.sortieCost,
              portal ? '下达出征悬赏令' : '该侧魔隙已净',
              'sortie',
              0,
              !!portal && knights > 0 && !squadActive,
              !portal ? '该方向已无魔隙' : knights === 0 ? '尚无可出征的金丹护法' : '护法小队正在征战中',
              'structure',
              false,
              PRIORITY.banner,
            ),
          );
          break;
        }
        if (s.shop === 'knight') {
          if (world.hallLevel >= 3) {
            out.push(
              target(
                s.id,
                s.x,
                SHOP.toolCost['shield'] ?? 6,
                '招募金丹护法',
                'recruit_knight',
                s.fed,
                knights < 2,
                '护法数量已满',
                'structure',
                false,
                PRIORITY.shop,
              ),
            );
          }
          break;
        }
        if (s.shop === 'hoe') {
          if (world.hallLevel < 2) break;
        }
        if (s.variant === 'danlu') break;
        if (!world.hallLit) break;
        out.push(
          target(s.id, s.x, SHOP.toolCost[s.tool ?? 'sword'] ?? 2, `购置${toolLabel(s.tool)}`, 'shop_buy', s.fed, true, '', 'structure', false, PRIORITY.shop),
        );
        break;
      }
      case 'shrine': {
        if (s.active) break;
        out.push(target(s.id, s.x, ECON.shrineCost, '激活上古剑道碑', 'shrine', s.fed, true, '', 'structure', false, PRIORITY.shrine));
        break;
      }
      case 'merchant': {
        if (s.timer > 0) break;
        out.push(
          target(
            s.id,
            s.x,
            ECON.merchantCost,
            '资助云游散商（次日返还 8）',
            'merchant',
            s.fed,
            s.active,
            '小筑已荒废',
            'structure',
            false,
            PRIORITY.merchant,
          ),
        );
        break;
      }
      default:
        break;
    }
  }

  // 丹炉
  const alchemy = world.structures.find((s) => s.variant === 'danlu');
  if (alchemy && world.hallLevel >= 2) {
    out.push(target(alchemy.id, alchemy.x, ECON.elixirCost, '炼制聚气灵丹', 'elixir', alchemy.fed, true, '', 'structure', false, PRIORITY.shop));
  }

  // 护庙古树：禁止自动标记，靠近后须长按 0.6s 确认
  for (const tree of world.trees) {
    if (tree.chopped || !tree.sanctuary) continue;
    out.push(
      target(
        `tree:${tree.id}`,
        tree.x,
        0,
        '护庙古树 · 长按确认砍伐',
        'tree_sanctuary',
        0,
        true,
        '',
        'structure',
        false,
        PRIORITY.tree,
        true,
        TUNING.sceneInteraction.sanctuaryTreeExtraHoldSec,
      ),
    );
  }

  // 灵舟
  const boat = world.boat;
  if (!boat.activated) {
    if (boat.atDock) {
      const dock = world.structures.find((s) => s.kind === 'dock');
      if (dock) {
        out.push(
          target(dock.id, dock.x, BOAT.launchCost, '启航跨界阵法', 'boat_launch', 0, !boat.activated, '', 'dock', false, PRIORITY.boat),
        );
      }
    } else if (!boat.pushed) {
      if (!boat.keel) {
        out.push(target('boat', boat.x, BOAT.keelCost, '搭建灵舟龙骨', 'boat_keel', boat.fed, true, '', 'boat', false, PRIORITY.boat));
      } else if (!boat.built && boat.buildTime <= 0 && boat.plankCoins < BOAT.plankCost) {
        out.push(target('boat', boat.x, 1, '打造灵木船板', 'boat_planks', boat.fed, true, '', 'boat', false, PRIORITY.boat));
      } else if (boat.built) {
        out.push(
          target(
            'boat',
            boat.x,
            BOAT.pushCost,
            '推舟入海',
            'boat_push',
            0,
            requiredPortalsDestroyed(world),
            '需先摧毁东侧两处魔隙',
            'boat',
            false,
            PRIORITY.boat,
          ),
        );
      }
    }
  }

  return out;
}

function toolLabel(tool: ToolKind | null): string {
  switch (tool) {
    case 'sword':
      return '灵木飞剑';
    case 'hammer':
      return '开山灵锤';
    case 'hoe':
      return '药锄灵镰';
    case 'shield':
      return '护法金盾';
    default:
      return '法器';
  }
}

export function nearestAlivePortal(world: World, dir: number): Structure | null {
  const list = world.structures
    .filter((s) => s.kind === 'portal' && !s.destroyed && Math.sign(s.x) === Math.sign(dir))
    .sort((a, b) => Math.abs(a.x - 0) - Math.abs(b.x - 0));
  return list[0] ?? null;
}

/**
 * v0.2 磁吸 + 迟滞 + 优先级仲裁：
 * - 进入 28px 才触发，离开 36px 才消失（8px 迟滞防边缘闪烁）；
 * - 同屏多目标时只高亮最高优先级，避免一次投石误触两个槽位。
 */
export function findFocus(world: World, currentId: string | null = null): InteractTarget | null {
  const targets = collectInteractTargets(world);
  const p = world.player;
  const magnet = TUNING.sceneInteraction.slotMagnetRadiusPx;
  const hysteresis = TUNING.sceneInteraction.slotHideHysteresisPx;

  let best: InteractTarget | null = null;
  let bestScore = -Infinity;
  for (const t of targets) {
    const dist = Math.abs(t.x - p.x);
    if (dist > magnet) continue;
    const score = t.priority * 1000 - dist;
    if (score > bestScore) {
      best = t;
      bestScore = score;
    }
  }

  const current = currentId ? targets.find((t) => t.id === currentId) ?? null : null;
  if (current && Math.abs(current.x - p.x) <= hysteresis) {
    if (!best) return current;
    if (best.priority > current.priority) return best;
    return current;
  }
  return best;
}

/** 投喂 1 枚灵石；返回 fed / done / none */
export function feedTarget(world: World, targetId: string, bus: EventBus): FeedResult {
  if (world.bag <= 0) return 'none';
  const targets = collectInteractTargets(world);
  const t = targets.find((x) => x.id === targetId);
  if (!t || !t.enabled) return 'none';
  if (t.action === 'tree_sanctuary') return 'none';

  world.bag -= 1;
  world.stats.coinsSpent += 1;

  if (t.instant) {
    if (t.action === 'bank_deposit') {
      world.bank += 1;
      bus.sfx('coin');
      spawnVfx(world, 'coin', t.x, VIEW.groundY - 30, { color: '#FFD700', life: 0.5 });
      return 'fed';
    }
    return 'fed';
  }

  const struct = world.structures.find((s) => s.id === t.id);
  if (t.kind === 'boat') world.boat.fed += 1;
  else if (struct) struct.fed += 1;

  bus.sfx('coin', t.x);
  spawnVfx(world, 'coin', t.x, VIEW.groundY - 28, { color: '#F4D35E', life: 0.4, size: 2, vy: -30 });

  const fed = t.kind === 'boat' ? world.boat.fed : struct?.fed ?? 0;
  if (fed >= t.cost) {
    resolveAction(world, t, bus);
    return 'done';
  }
  return 'fed';
}

function resolveAction(world: World, t: InteractTarget, bus: EventBus): void {
  const s = world.structures.find((x) => x.id === t.id);
  switch (t.action) {
    case 'hall_light': {
      const hall = hallOf(world);
      world.hallLit = true;
      hall.fed = 0;
      hall.active = true;
      bus.sfx('buildDone');
      bus.toast('聚灵火坛重燃，太虚道统再续', 'good');
      for (let i = 0; i < HALL.freeTools.sword; i++) spawnTool(world, 128 + (i - 0.5) * 16, 'sword');
      for (let i = 0; i < HALL.freeTools.hammer; i++) spawnTool(world, -128 + (i - 0.5) * 16, 'hammer');
      world.tutorialStep = Math.max(world.tutorialStep, 1);
      bus.shake(1.2);
      break;
    }
    case 'hall_upgrade': {
      const hall = hallOf(world);
      hall.level = Math.min(HALL.levels, hall.level + 1);
      hall.fed = 0;
      hall.buildTotal = HALL.buildTime;
      hall.buildTime = HALL.buildTime;
      bus.toast(`${HALL.names[hall.level]} 开工营造`, 'info');
      break;
    }
    case 'wall_build': {
      if (!s) break;
      s.level = Math.min(3, s.level + 1);
      s.fed = 0;
      const total = WALL.buildTime[s.level] ?? 4;
      s.buildTotal = total;
      s.buildTime = total;
      s.maxHp = WALL.hp[s.level] ?? 120;
      s.hp = Math.max(s.hp, s.maxHp * 0.25);
      bus.sfx('build', s.x);
      break;
    }
    case 'tower_build': {
      if (!s) break;
      s.level = Math.min(3, s.level + 1);
      s.fed = 0;
      const total = TOWER.buildTime[s.level] ?? 4;
      s.buildTotal = total;
      s.buildTime = total;
      bus.sfx('build', s.x);
      break;
    }
    case 'farm_build': {
      if (!s) break;
      s.level = Math.min(2, s.level + 1);
      s.fed = 0;
      const total = FARM.buildTime[s.level] ?? 5;
      s.buildTotal = total;
      s.buildTime = total;
      bus.sfx('build', s.x);
      break;
    }
    case 'shop_buy': {
      if (!s) break;
      s.fed = 0;
      const tool = s.tool;
      if (tool) {
        spawnTool(world, s.x + (Math.random() - 0.5) * 20, tool);
        bus.sfx('build', s.x);
      }
      break;
    }
    case 'recruit_knight': {
      if (!s) break;
      s.fed = 0;
      const homeX = s.x - 40;
      const knight = makeDisciple(world, 'knight', homeX);
      knight.towerId = null;
      knight.homeX = homeX;
      for (let i = 0; i < 5; i++) spawnCoin(world, s.x + (Math.random() - 0.5) * 20, VIEW.groundY - 30, 1);
      bus.sfx('buildDone', s.x);
      bus.toast('金丹护法应召入宗，可率御剑小队出征', 'good');
      world.stats.disciplesRecruited += 1;
      break;
    }
    case 'sortie': {
      if (!s) break;
      s.fed = 0;
      startSortie(world, s, bus);
      break;
    }
    case 'wall_talisman': {
      if (!s) break;
      s.fed = 0;
      s.talisman = true;
      s.timer = 0;
      bus.sfx('talisman', s.x);
      bus.toast('镇魔金符已贴于阵墙', 'good');
      spawnVfx(world, 'ring', s.x, VIEW.groundY - 28, { color: '#FFD700', life: 0.7, size: 6 });
      break;
    }
    case 'shrine': {
      if (!s) break;
      s.fed = 0;
      s.active = true;
      s.level = 1;
      s.timer = ECON.shrineBuffDays;
      bus.sfx('buildDone', s.x);
      bus.toast('剑道碑灵光护佑，御剑弟子射程与攻速提升', 'good');
      break;
    }
    case 'merchant': {
      if (!s) break;
      s.fed = 0;
      s.timer = 1;
      bus.sfx('build', s.x);
      bus.toast('云游散商携本钱入林，次日归来', 'info');
      break;
    }
    case 'elixir': {
      if (!s) break;
      s.fed = 0;
      world.player.elixirTimer = ECON.elixirDuration;
      bus.sfx('eat');
      bus.toast('服下聚气灵丹：耐力减耗，回气倍增', 'good');
      spawnVfx(world, 'heal', world.player.x, VIEW.groundY - 20, { color: '#7CE8D8', life: 0.9, size: 3 });
      break;
    }
    case 'boat_keel': {
      world.boat.fed = 0;
      if (!world.boat.keel) {
        world.boat.keel = true;
        world.boat.buildTotal = BOAT.buildTime;
        world.boat.buildTime = BOAT.buildTime;
        bus.sfx('build', world.boat.x);
        bus.toast('灵舟龙骨已立，阵修开始营造', 'good');
      }
      break;
    }
    case 'boat_planks': {
      world.boat.fed = 0;
      if (world.boat.plankCoins >= BOAT.plankCost) break;
      world.boat.plankCoins += 1;
      bus.sfx('build', world.boat.x);
      bus.sfx('forge', world.boat.x);
      spawnVfx(world, 'coin', world.boat.x + (Math.random() - 0.5) * 26, VIEW.groundY - 34, {
        color: '#C79352',
        life: 0.55,
        size: 2,
        vy: -20,
      });
      if (world.boat.plankCoins % 5 === 0) {
        spawnVfx(world, 'spark', world.boat.x, VIEW.groundY - 28, { color: '#F4D35E', life: 0.4, size: 2 });
      }
      if (world.boat.plankCoins >= BOAT.plankCost) {
        world.boat.plankCoins = BOAT.plankCost;
        world.boat.buildTotal = BOAT.plankWorkTime;
        world.boat.buildTime = BOAT.plankWorkTime;
        bus.toast('船板料已备齐，阵修全力装配', 'good');
      }
      break;
    }
    case 'boat_push': {
      world.boat.fed = 0;
      world.boat.pushed = true;
      world.boat.pushTimer = 0;
      bus.sfx('build', world.boat.x);
      bus.toast('灵舟离坞，最多 4 名阵修列队推舟', 'good');
      spawnVfx(world, 'dust', world.boat.x, VIEW.groundY - 6, { color: '#8C6239', life: 0.7, size: 4 });
      break;
    }
    case 'boat_launch': {
      if (world.boat.atDock && !world.boat.activated) {
        world.boat.activated = true;
        world.boat.sailTimer = BOAT.launchTime;
        bus.sfx('victory');
        bus.toast('跨界阵法开启，御舟渡海！', 'good');
        bus.shake(2);
      }
      break;
    }
    case 'bank_deposit':
      break;
    default:
      break;
  }
}

export function startSortie(world: World, banner: Structure, bus: EventBus): void {
  const dir = banner.x < 0 ? -1 : 1;
  const portal = nearestAlivePortal(world, dir);
  if (!portal) return;
  const knight = world.disciples.find(
    (d) => d.role === 'knight' && !d.gone && d.squadId === null && d.hp > 0,
  );
  if (!knight) return;

  const squadId = world.squads.reduce((max, sq) => Math.max(max, sq.id), 0) + 1;
  const archers = world.disciples
    .filter((d) => d.role === 'archer' && !d.gone && d.squadId === null)
    .sort((a, b) => Math.hypot(a.x - knight.x, 0) - Math.hypot(b.x - knight.x, 0))
    .slice(0, 4);
  archers.forEach((a, index) => {
    a.squadId = squadId;
    a.squadIndex = index;
    a.towerId = null;
    a.state = 'march';
    a.stateTime = 0;
    a.targetId = portal.id;
    a.targetX = portal.x;
    a.taskKey = '';
  });
  knight.squadId = squadId;
  knight.state = 'march';
  knight.targetId = portal.id;
  knight.targetX = portal.x;
  knight.taskKey = '';

  const engage = TUNING.aiRules.knightEngagePortalRangePx;
  world.squads.push({
    id: squadId,
    targetPortalId: portal.id,
    dir,
    knightId: knight.id,
    archerIds: archers.map((a) => a.id),
    state: 'march',
    retreat: false,
    anchorX: portal.x - dir * engage,
    initialArchers: archers.length,
  });

  spawnVfx(world, 'ring', banner.x, VIEW.groundY - 18, { color: '#E9C46A', life: 0.8, size: 6 });
  bus.sfx('dusk', banner.x);
  bus.toast(`护法率 ${archers.length} 名御剑弟子出征魔隙`, 'good');
}

/** 破墙 / 魔隙受击 / 摧毁 */
export function damageStructure(world: World, s: Structure, damage: number, bus: EventBus): void {
  if (s.kind === 'cliff') return;
  if (s.kind !== 'portal' && s.level <= 0) return;
  if (s.kind === 'portal' && s.destroyed) return;

  s.hp -= damage;
  spawnVfx(world, 'spark', s.x + (Math.random() - 0.5) * 20, VIEW.groundY - 20 - Math.random() * 30, {
    color: s.kind === 'portal' ? '#9B2226' : '#D9A441',
    life: 0.35,
    size: 2,
  });

  // 镇魔金符引爆：110px 金色震波，击退 68px 并造成 40 范围伤害
  const scene = TUNING.sceneInteraction;
  if (s.talisman && s.hp > 0 && s.hp <= s.maxHp * scene.talismanWaveTriggerHpRatio) {
    s.talisman = false;
    bus.sfx('talismanWave', s.x);
    bus.shake(TUNING.cameraAndJuice.screenShakePresets.talismanWave.amplitudePx, 180);
    bus.rumble(0.7, 180);
    spawnVfx(world, 'ring', s.x, VIEW.groundY - 30, { color: '#FFD700', life: 0.9, size: 22 });
    for (let i = 0; i < 8; i++) {
      spawnVfx(world, 'spark', s.x, VIEW.groundY - 28, {
        color: '#FFE9A8',
        life: 0.45,
        size: 2,
        vx: (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 90),
        vy: -30 - Math.random() * 50,
        gravity: 80,
      });
    }
    for (const e of world.enemies) {
      if (e.gone) continue;
      if (Math.abs(e.x - s.x) < scene.talismanWaveRadiusPx) {
        e.x += Math.sign(e.x - s.x || 1) * scene.talismanWaveKnockbackPx;
        e.flash = 0.08;
        e.attackCooldown = Math.max(e.attackCooldown, 0.8);
        damageEnemy(world, e, scene.talismanWaveDamage, bus);
      }
    }
    world.hitstop = Math.max(world.hitstop, 0.04);
    bus.toast('镇魔金符引爆，震退近身魔物', 'good');
  }

  if (s.hp <= 0) {
    if (s.kind === 'portal') destroyPortal(world, s, bus);
    else if (s.kind === 'wall') {
      s.hp = 0;
      s.level = 0;
      s.buildTime = 0;
      s.buildTotal = 0;
      s.fed = 0;
      s.talisman = false;
      bus.toast('阵墙被攻破！', 'bad');
      bus.shake(2.2);
      spawnVfx(world, 'dust', s.x, VIEW.groundY - 10, { color: '#8C6239', life: 1.2, size: 8 });
    }
  }
}

export function destroyPortal(world: World, s: Structure, bus: EventBus): void {
  if (s.destroyed) return;
  s.destroyed = true;
  s.hp = 0;
  s.level = 0;
  s.buildTime = 0;
  s.variant = 'ruin';
  world.stats.portalsDestroyed += 1;
  world.time.bloodMoonNext = true;
  bus.sfx('portalBreak', s.x);
  bus.shake(3.5);
  spawnVfx(world, 'ring', s.x, VIEW.groundY - 30, { color: '#E63946', life: 1.2, size: 16 });
  for (let i = 0; i < 10; i++) {
    spawnVfx(world, 'spark', s.x + (Math.random() - 0.5) * 50, VIEW.groundY - Math.random() * 60, {
      color: i % 2 === 0 ? '#E63946' : '#2B1438',
      life: 0.8 + Math.random() * 0.6,
      size: 3,
      vx: (Math.random() - 0.5) * 60,
      vy: -40 - Math.random() * 60,
      gravity: 90,
    });
  }
  bus.toast(`魔隙已被摧毁，血煞天劫夜将至`, 'good');
  for (const sq of world.squads) {
    if (sq.targetPortalId === s.id) {
      sq.state = 'return';
      sq.retreat = true;
    }
  }
  for (const d of world.disciples) {
    if (d.squadId !== null) {
      d.state = 'flee';
      d.stateTime = 0;
      d.taskKey = '';
    }
  }
}

export function markTrees(world: World): void {
  const walls = world.structures.filter((s) => s.kind === 'wall' && s.level > 0 && s.hp > 0);
  if (walls.length === 0) {
    for (const t of world.trees) t.marked = false;
    return;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  for (const w of walls) {
    minX = Math.min(minX, w.x);
    maxX = Math.max(maxX, w.x);
  }
  for (const t of world.trees) {
    // 护庙古树禁止自动标记，必须由掌门在树旁长按确认；聚灵幼树保留不砍
    t.marked =
      !t.chopped &&
      !t.sanctuary &&
      t.variant !== 'sapling' &&
      t.x > minX - 10 &&
      t.x < maxX + 10;
  }
}

export function chopTree(world: World, treeId: number, bus: EventBus): void {
  const tree = world.trees.find((t) => t.id === treeId);
  if (!tree || tree.chopped) return;
  tree.chopped = true;
  tree.marked = false;
  world.stats.treesChopped += 1;
  spawnCoin(world, tree.x, VIEW.groundY - 30, 1);
  spawnVfx(world, 'dust', tree.x, VIEW.groundY - 20, { color: '#2B523F', life: 0.8, size: 5 });
  bus.sfx('hit', tree.x);
  // v0.2：树桩化作木屑，地面草甸向左右以 12px/s 蔓延
  spawnGrassPatch(world, tree.x);
  bus.sfx('graze', tree.x);
  if (tree.protectedFor) {
    const camp = world.structures.find((s) => s.id === tree.protectedFor);
    if (camp) camp.warnTimer = 1.4;
    if (camp && camp.kind === 'camp') {
      const guards = world.trees.filter((t) => t.protectedFor === camp.id && !t.chopped);
      if (guards.length < 1) {
        camp.active = false;
        camp.variant = 'ruin';
        bus.toast('护庙古树被伐，散修破庙荒废', 'bad');
      }
    }
    if (camp && camp.kind === 'merchant') {
      const guards = world.trees.filter((t) => t.protectedFor === camp.id && !t.chopped);
      if (guards.length < 1) {
        camp.active = false;
        bus.toast('护屋古树被伐，云游散商小筑荒废', 'bad');
      }
    }
  }
  refreshSanctuaryTrees(world);
  markTrees(world);
  // 砍树后生草甸，灵兔出现
  if (Math.random() < 0.5) {
    const rabbits = world.wildlife.filter((w) => !w.gone && w.type === 'rabbit').length;
    if (rabbits < 10) {
      const r = Math.random() < 0.5 ? -1 : 1;
      const w = {
        id: world.nextId++,
        type: 'rabbit' as const,
        x: tree.x + r * (30 + Math.random() * 40),
        y: VIEW.groundY,
        vx: 0,
        facing: (r > 0 ? -1 : 1) as -1 | 1,
        hp: 1,
        maxHp: 1,
        state: 'idle' as const,
        timer: 1,
        anim: 0,
        gone: false,
        loot: 1,
        warnTimer: 0,
        hops: 0,
      };
      world.wildlife.push(w);
    }
  }
}

export function completeConstruction(world: World, s: Structure, bus: EventBus): void {
  s.buildTime = 0;
  s.buildTotal = 0;
  if (s.kind === 'wall') {
    s.hp = s.maxHp;
    bus.sfx('buildDone', s.x);
    bus.toast(`${WALL.names[s.level]} 营造完成`, 'good');
    markTrees(world);
  } else if (s.kind === 'tower') {
    bus.sfx('buildDone', s.x);
    bus.toast(`${TOWER.names[s.level]} 营造完成`, 'good');
  } else if (s.kind === 'farm') {
    bus.sfx('buildDone', s.x);
    bus.toast(`${FARM.names[s.level]} 落成，可遣灵植弟子耕作`, 'good');
  } else if (s.kind === 'hall') {
    bus.sfx('buildDone', s.x);
    bus.toast(`${HALL.names[s.level]} 落成`, 'good');
    if (s.level === 3) {
      startTribulation(world, bus);
    }
  }
}

/** 主殿 Lv.3 筑基雷劫：15 秒内 3 道天雷 + 全屏震屏 + 弟子青光箭头 */
export function startTribulation(world: World, bus: EventBus): void {
  world.tribulation = {
    active: true,
    timer: 0,
    total: 15,
    bolts: 0,
    nextBolt: 1.2,
  };
  bus.toast('筑基雷劫降临，宗门渡劫升阶！', 'good');
  bus.sfx('thunder');
  bus.shake(1.2);
}

export function updateTribulation(world: World, dt: number, bus: EventBus): void {
  const t = world.tribulation;
  if (!t.active) return;
  t.timer += dt;
  const hall = hallOf(world);
  if (t.bolts < 3 && t.timer >= t.nextBolt) {
    t.bolts += 1;
    t.nextBolt = t.timer + 4.4;
    const offset = [-26, 8, 34][t.bolts - 1] ?? 0;
    spawnVfx(world, 'lightning', hall.x + offset, VIEW.groundY - 86, {
      color: '#CFE8FF',
      life: 1.15,
      size: 40,
    });
    spawnVfx(world, 'ring', hall.x + offset, VIEW.groundY - 8, {
      color: '#9EC9E8',
      life: 0.7,
      size: 12,
    });
    bus.sfx('thunder', hall.x);
    bus.shake(TUNING.cameraAndJuice.screenShakePresets.talismanWave.amplitudePx, 180);
    bus.rumble(0.5, 140);
    world.hitstop = Math.max(world.hitstop, 0.02);
  }
  if (t.timer >= t.total) {
    t.active = false;
    bus.toast('筑基雷劫已渡，门人移速永久 +8%', 'good');
    for (const d of world.disciples) {
      if (!d.gone) {
        spawnVfx(world, 'heal', d.x, VIEW.groundY - 30, { color: '#7CE8D8', life: 0.9, size: 3, vy: -18 });
      }
    }
    spawnVfx(world, 'ring', hall.x, VIEW.groundY - 10, { color: '#7CE8D8', life: 1.4, size: 26 });
  }
}

/** v0.2：未满槽位中途离开 1.2s，已投入灵石按抛物线退回，绝不吞币 */
export function updatePartialRefund(world: World, dt: number, bus: EventBus): void {
  const p = world.player;
  const targets = collectInteractTargets(world);
  const focus = targets.find((t) => t.id === p.focusId) ?? null;
  const scene = TUNING.sceneInteraction;

  if (!world.slotRefund) {
    if (focus && focus.fed > 0) {
      world.slotRefund = { id: focus.id, x: focus.x, fed: focus.fed, timer: 0, leaving: false };
    }
    return;
  }

  const rec = world.slotRefund;
  const struct = world.structures.find((s) => s.id === rec.id);
  const actualFed =
    struct !== undefined
      ? struct.fed
      : rec.id === 'boat'
        ? world.boat.fed
        : rec.fed;
  if (focus && focus.id === rec.id) {
    rec.fed = focus.fed;
    rec.x = focus.x;
  } else {
    rec.fed = actualFed;
  }

  if (rec.fed <= 0) {
    world.slotRefund = null;
    return;
  }

  // 48px 缓冲区内允许玩家微调位置补齐，不启动退款计时
  if (Math.abs(p.x - rec.x) <= scene.partialSlotRefundLeaveDistPx) {
    rec.timer = 0;
    rec.leaving = false;
    return;
  }

  rec.leaving = true;
  rec.timer += dt;
  if (rec.timer >= scene.partialSlotRefundDelaySec) {
    refundSlot(world, rec, bus);
    world.slotRefund = null;
  }
}

function refundSlot(world: World, rec: NonNullable<World['slotRefund']>, bus: EventBus): void {
  const struct = world.structures.find((s) => s.id === rec.id);
  let count = 0;
  if (struct) {
    // 目标仍存在：以实际 fed 为准，已完工/已清零则不产生幽灵退币
    count = struct.fed;
    struct.fed = 0;
  } else if (rec.id === 'boat') {
    count = world.boat.fed;
    world.boat.fed = 0;
  } else {
    // 目标被摧毁：按离开时记录的投入退回
    count = rec.fed;
  }
  count = Math.max(0, Math.min(20, Math.floor(count)));
  if (count <= 0) return;

  for (let i = 0; i < count; i++) {
    const coin = spawnCoin(world, rec.x + (Math.random() - 0.5) * 18, VIEW.groundY - 26, 1);
    coin.vx = (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 60) + (world.player.x - rec.x) * 0.6;
    coin.vy = -120 - Math.random() * 70;
    coin.pickupDelay = 0.7 + i * 0.03;
    coin.magnetToPlayer = true;
  }
  world.stats.slotRefunds += 1;
  bus.sfx('coinDropped', rec.x);
  bus.toast(`槽位未满：${count} 枚灵石已退回地面`, 'info');
  spawnVfx(world, 'ring', rec.x, VIEW.groundY - 22, { color: '#F4D35E', life: 0.6, size: 5 });
}

/** 砍树草甸蔓延 */
export function updateGrass(world: World, dt: number): void {
  for (const patch of world.grass) {
    patch.age += dt;
    if (patch.width < 64) patch.width = Math.min(64, patch.width + dt * 24);
    patch.growth += dt;
  }
  if (world.grass.length > 0 && world.grass[0]!.age > 180) {
    world.grass = world.grass.filter((g) => g.age <= 180);
  }
}

/** 护庙古树警戒：掌门靠近时破庙屋顶红光闪烁 / 熄火烟雾 */
function updateSanctuaryWarnings(world: World, dt: number): void {
  for (const s of world.structures) {
    if (s.kind !== 'camp' && s.kind !== 'merchant') continue;
    const nearSanctuary = world.trees.some(
      (t) =>
        t.sanctuary &&
        !t.chopped &&
        t.protectedFor === s.id &&
        Math.abs(t.x - world.player.x) < 120 &&
        Math.abs(s.x - world.player.x) < 320,
    );
    if (nearSanctuary) s.warnTimer = 0.45;
    else s.warnTimer = Math.max(0, s.warnTimer - dt);
  }
}

let boatFxTimer = 0;
function updateBoatFx(world: World, dt: number): void {
  const b = world.boat;
  if (!b.built && !b.pushed) return;
  boatFxTimer -= dt;
  if (boatFxTimer > 0) return;
  boatFxTimer = 0.55;
  if (b.pushed && !b.atDock) {
    spawnVfx(world, 'splash', b.x - 18, VIEW.groundY - 4, {
      color: 'rgba(200,235,235,0.8)',
      life: 0.6,
      size: 2,
      vx: -20,
      vy: -12,
    });
  } else if (b.atDock) {
    spawnVfx(world, 'splash', b.x + (Math.random() - 0.5) * 46, VIEW.groundY + 2, {
      color: 'rgba(190,230,235,0.65)',
      life: 0.8,
      size: 2,
      vy: -6,
    });
  }
}

export function updateBuildings(world: World, dt: number, bus: EventBus): void {
  const hall = hallOf(world);
  world.hallLevel = hall.level;
  world.bagCap = 12 + hall.level * 4;

  updatePartialRefund(world, dt, bus);
  updateGrass(world, dt);
  updateSanctuaryWarnings(world, dt);
  updateTribulation(world, dt, bus);
  updateBoatFx(world, dt);

  // 穷途救济：灵石彻底枯竭时，火坛余烬会凝出一枚灵石，避免硬性死局
  if (world.bag === 0 && world.bank === 0 && world.coins.length === 0) {
    charityTimer += dt;
    if (charityTimer > 22) {
      charityTimer = 0;
      spawnCoin(world, hall.x + 30, VIEW.groundY - 28, 1);
      bus.toast('聚灵火坛余烬凝出一枚灵石', 'info');
    }
  } else {
    charityTimer = 0;
  }

  // 商铺开放状态
  for (const s of world.structures) {
    if (s.kind === 'shop') {
      if (s.shop === 'sword' || s.shop === 'hammer') s.active = world.hallLit;
      if (s.shop === 'hoe' || s.shop === 'bank') s.active = world.hallLevel >= 2;
      if (s.shop === 'knight') s.active = world.hallLevel >= 3;
      if (s.variant === 'danlu') s.active = world.hallLevel >= 2;
    }
  }

  // 建筑营造（由阵修弟子的工作状态驱动）
  for (const s of world.structures) {
    if (s.buildTime > 0) {
      let workers = 0;
      for (const d of world.disciples) {
        if (!d.gone && d.role === 'builder' && d.state === 'build' && d.targetId === s.id) workers++;
      }
      if (workers > 0) {
        s.buildTime -= dt * workers * 0.9;
        if (s.buildTime <= 0) completeConstruction(world, s, bus);
      }
    }
    if (s.kind === 'wall' && s.hp > 0 && s.hp < s.maxHp) {
      let repairers = 0;
      for (const d of world.disciples) {
        if (!d.gone && d.role === 'builder' && d.state === 'repair' && d.targetId === s.id) repairers++;
      }
      if (repairers > 0) s.hp = Math.min(s.maxHp, s.hp + dt * repairers * 14);
    }
  }

  // 灵舟营造
  if (world.boat.buildTime > 0) {
    let workers = 0;
    for (const d of world.disciples) {
      if (!d.gone && d.role === 'builder' && d.state === 'boat') workers++;
    }
    if (workers > 0) {
      world.boat.buildTime -= dt * workers * 0.9;
      if (world.boat.buildTime <= 0) {
        world.boat.buildTime = 0;
        world.boat.built = true;
        bus.sfx('buildDone', world.boat.x);
        bus.toast('渡海灵舟修复完成，可推舟入海', 'good');
      }
    }
  }

  // 推舟
  if (world.boat.pushed && !world.boat.atDock) {
    let pushers = 0;
    for (const d of world.disciples) {
      if (!d.gone && d.role === 'builder' && d.state === 'push' && Math.abs(d.x - world.boat.x) < 90) {
        pushers += 1;
      }
    }
    if (pushers > 0) {
      const speed = BOAT.pushSpeed * (0.68 + Math.min(3, pushers) * 0.1);
      world.boat.x = Math.min(BOAT.dockX, world.boat.x + speed * dt);
      if (world.boat.x >= BOAT.dockX) {
        world.boat.atDock = true;
        bus.toast('灵舟抵达云海渡口，投入 10 灵石即可启航', 'good');
        bus.sfx('buildDone', BOAT.dockX);
      }
    }
  }

  if (world.boat.activated) {
    world.boat.sailTimer -= dt;
    world.boat.anim += dt;
  }

  // 石箱开启
  for (const s of world.structures) {
    if (s.kind === 'chest' && !s.active && s.stock > 0) {
      if (Math.abs(world.player.x - s.x) < 22) {
        s.active = true;
        const stones = s.stock;
        s.stock = 0;
        bus.sfx('buildDone', s.x);
        bus.toast(`开启灵石宝箱，得 ${stones} 枚下品灵石`, 'good');
        for (let i = 0; i < stones; i++) {
          spawnCoin(world, s.x + (Math.random() - 0.5) * 26, VIEW.groundY - 24, 1);
        }
        spawnVfx(world, 'ring', s.x, VIEW.groundY - 14, { color: '#D4A373', life: 0.7, size: 7 });
      }
    }
  }

  // 破庙刷新散修
  for (const s of world.structures) {
    if (s.kind !== 'camp' || !s.active) continue;
    const campVagrants = world.disciples.filter((d) => !d.gone && d.role === 'vagrant' && d.campId === s.id).length;
    if (campVagrants < ECON.campMaxVagrants) {
      s.timer -= dt;
      if (s.timer <= 0) {
        s.timer = ECON.vagrantRespawn;
        const vagrant = makeDisciple(world, 'vagrant', s.x + (Math.random() * 2 - 1) * 26);
        vagrant.campId = s.id;
        vagrant.homeX = s.x;
        vagrant.state = 'walk';
        vagrant.targetX = s.x + (Math.random() * 2 - 1) * 60;
        spawnVfx(world, 'dust', vagrant.x, VIEW.groundY - 6, { color: '#8D7B68', life: 0.6, size: 3 });
      }
    } else {
      s.timer = Math.max(s.timer, 20);
    }
  }
}

export function interactableFor(world: World, id: string): InteractTarget | null {
  return collectInteractTargets(world).find((t) => t.id === id) ?? null;
}

export const LEVEL_VICTORY_PORTALS = levelConfig.victoryCondition.requiredDestroyedPortals;

export function countEnemiesNear(world: World, x: number, radius: number): number {
  let n = 0;
  for (const e of world.enemies) {
    if (!e.gone && Math.abs(e.x - x) < radius) n++;
  }
  return n;
}

export function nearbyBuilder(world: World, s: Structure): Disciple | null {
  let best: Disciple | null = null;
  let bestDist = Infinity;
  for (const d of world.disciples) {
    if (d.gone || d.role !== 'builder' || d.state === 'build') continue;
    const dist = Math.abs(d.x - s.x);
    if (dist < bestDist) {
      best = d;
      bestDist = dist;
    }
  }
  return best;
}

export const DAY_SECONDS = DAY.length;
