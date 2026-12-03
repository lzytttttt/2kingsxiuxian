/**
 * v0.3 建筑核心：火坛 / 阵墙 / 剑塔 / 灵田 / 商铺 / 宝箱 / 灵舟槽位的交互与营造推进。
 * 雷劫、灵舟、探索、弩车已拆至独立子系统；本文件保留通用建造与槽位仲裁。
 */
import {
  BOAT,
  DAY,
  ECON,
  FARM,
  HALL,
  MARROW,
  SHOP,
  TOWER,
  VIEW,
  VEIN,
  WALL,
  levelConfig,
} from '../../config/balance';
import { TUNING } from '../../config/tuning';
import type { EventBus } from '../EventBus';
import type { Disciple, Structure, ToolKind, World } from '../types';
import {
  makeDisciple,
  refreshSanctuaryTrees,
  requiredPortalsDestroyed,
  spawnCoin,
  spawnGrassPatch,
  spawnTool,
  spawnVfx,
} from '../WorldState';
import { updateBoat } from './BoatExpeditionSystem';
import { damageStructure, destroyPortal } from './DamageSystem';
import {
  collectExplorationTargets,
  resolveExplorationAction,
  updateExploration,
} from './ExplorationSystem';
import { makeTarget, PRIORITY, type InteractTarget } from './interact';
import { updateSiegeUnits } from './SiegeSystem';
import {
  canStartGoldenTribulation,
  startGoldenTribulation,
  startTribulation,
  updateThunderTowers,
  updateTribulation,
} from './TribulationSystem';

export type { InteractTarget } from './interact';
export { PRIORITY } from './interact';

export type FeedResult = 'fed' | 'done' | 'none';

function hallOf(world: World): Structure {
  return world.structures.find((s) => s.kind === 'hall')!;
}

let charityTimer = 0;

export function hallBuiltLevel(world: World): number {
  return world.hallLevel;
}

/** 兼容旧调用：构造交互目标 */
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
  marrowCost = 0,
): InteractTarget {
  return makeTarget(
    id,
    x,
    cost,
    label,
    action,
    fed,
    enabled,
    reason,
    kind,
    instant,
    priority,
    warn,
    holdCost,
    marrowCost,
  );
}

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
          out.push(
            target(s.id, s.x, HALL.lightCost, '点亮聚灵火坛', 'hall_light', s.fed, true, '', 'structure', false, PRIORITY.hall),
          );
        } else if (s.level < HALL.levels) {
          const cost = HALL.upgradeCosts[s.level + 1] ?? 14;
          out.push(
            target(
              s.id,
              s.x,
              cost,
              `主殿升至 ${HALL.names[s.level + 1]}`,
              'hall_upgrade',
              s.fed,
              true,
              '',
              'structure',
              false,
              PRIORITY.hall,
            ),
          );
        } else if (canStartGoldenTribulation(world)) {
          out.push(
            target(
              s.id,
              s.x,
              12,
              '开启金丹雷劫（30s · 高险高报）',
              'tribulation_start',
              s.fed,
              true,
              '',
              'structure',
              false,
              PRIORITY.hall,
            ),
          );
        } else if (world.tribulation.active && world.tribulation.tier === 2) {
          out.push(
            target(
              s.id,
              s.x,
              0,
              `金丹雷劫进行中 · 余 ${Math.ceil(world.tribulation.total - world.tribulation.timer)}s`,
              'tribulation_wait',
              0,
              false,
              '此刻不可再启雷劫',
              'structure',
              false,
              PRIORITY.hall,
            ),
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
            target(
              s.id,
              s.x,
              WALL.talismanCost,
              '贴镇魔金符',
              'wall_talisman',
              0,
              false,
              '需先用阵修修满墙体',
              'structure',
              false,
              PRIORITY.talisman,
            ),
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
          target(
            s.id,
            s.x,
            SHOP.toolCost[s.tool ?? 'sword'] ?? 2,
            `购置${toolLabel(s.tool)}`,
            'shop_buy',
            s.fed,
            true,
            '',
            'structure',
            false,
            PRIORITY.shop,
          ),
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
        if (world.merchantUsedDay === world.time.day) break;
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
    out.push(
      target(alchemy.id, alchemy.x, ECON.elixirCost, '炼制聚气灵丹', 'elixir', alchemy.fed, true, '', 'structure', false, PRIORITY.shop),
    );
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
          target(
            dock.id,
            dock.x,
            BOAT.launchCost,
            '启航跨界阵法',
            'boat_launch',
            0,
            !boat.activated,
            '',
            'dock',
            false,
            PRIORITY.boat,
          ),
        );
      }
    } else if (!boat.pushed) {
      if (!boat.keel) {
        out.push(
          target('boat', boat.x, BOAT.keelCost, '搭建灵舟龙骨', 'boat_keel', boat.fed, true, '', 'boat', false, PRIORITY.boat),
        );
      } else if (!boat.built && boat.buildTime <= 0 && boat.plankCoins < BOAT.plankCost) {
        out.push(
          target('boat', boat.x, 1, '打造灵木船板', 'boat_planks', boat.fed, true, '', 'boat', false, PRIORITY.boat),
        );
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

  // v0.3 灵脉 / 坐骑 / 隐士 / 藏宝阁 / 天工坊
  out.push(...collectExplorationTargets(world));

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
 * v0.2 磁吸 + 迟滞 + 优先级仲裁；v0.3 扩展灵脉/隐士等新目标。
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

/** 投喂 1 枚灵石 / 或触发灵髓类即时交互；返回 fed / done / none */
export function feedTarget(world: World, targetId: string, bus: EventBus): FeedResult {
  const targets = collectInteractTargets(world);
  const t = targets.find((x) => x.id === targetId);
  if (!t || !t.enabled) return 'none';
  if (t.action === 'tree_sanctuary') return 'none';

  // 灵髓 / 免费即时交互：不消耗灵石
  if (t.cost <= 0) {
    const done = resolveAction(world, t, bus);
    return done ? 'done' : 'none';
  }

  if (world.bag <= 0) return 'none';
  world.bag -= 1;
  world.stats.coinsSpent += 1;

  if (t.instant) {
    if (t.action === 'bank_deposit') {
      world.bank += 1;
      bus.sfx('coin');
      spawnVfx(world, 'coin', t.x, VIEW.groundY - 30, { color: '#FFD700', life: 0.5 });
      return 'fed';
    }
    resolveAction(world, t, bus);
    return 'fed';
  }

  const struct = world.structures.find((s) => s.id === t.id);
  if (t.kind === 'boat') world.boat.fed += 1;
  else if (t.kind === 'vein') {
    const vein = world.spiritVeins.find((v) => `vein:${v.id}` === t.id);
    if (vein) vein.fed += 1;
  } else if (t.kind === 'habitat') {
    const habitat = world.habitats.find((h) => `habitat:${h.mountType}` === t.id);
    if (habitat) habitat.fed += 1;
  } else if (struct) struct.fed += 1;

  bus.sfx('coin', t.x);
  spawnVfx(world, 'coin', t.x, VIEW.groundY - 28, { color: '#F4D35E', life: 0.4, size: 2, vy: -30 });

  const fed =
    t.kind === 'boat'
      ? world.boat.fed
      : t.kind === 'vein'
        ? world.spiritVeins.find((v) => `vein:${v.id}` === t.id)?.fed ?? 0
        : t.kind === 'habitat'
          ? world.habitats.find((h) => `habitat:${h.mountType}` === t.id)?.fed ?? 0
          : struct?.fed ?? 0;
  if (fed >= t.cost) {
    resolveAction(world, t, bus);
    return 'done';
  }
  return 'fed';
}

function resolveAction(world: World, t: InteractTarget, bus: EventBus): boolean {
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
      return true;
    }
    case 'hall_upgrade': {
      const hall = hallOf(world);
      hall.level = Math.min(HALL.levels, hall.level + 1);
      hall.fed = 0;
      hall.buildTotal = HALL.buildTime;
      hall.buildTime = HALL.buildTime;
      bus.toast(`${HALL.names[hall.level]} 开工营造`, 'info');
      return true;
    }
    case 'tribulation_start': {
      if (!s) return false;
      s.fed = 0;
      return startGoldenTribulation(world, bus);
    }
    case 'tribulation_wait':
      return false;
    case 'wall_build': {
      if (!s) return false;
      s.level = Math.min(3, s.level + 1);
      s.fed = 0;
      const total = WALL.buildTime[s.level] ?? 4;
      s.buildTotal = total;
      s.buildTime = total;
      s.maxHp = WALL.hp[s.level] ?? 120;
      s.hp = Math.max(s.hp, s.maxHp * 0.25);
      bus.sfx('build', s.x);
      return true;
    }
    case 'tower_build': {
      if (!s) return false;
      s.level = Math.min(3, s.level + 1);
      s.fed = 0;
      const total = TOWER.buildTime[s.level] ?? 4;
      s.buildTotal = total;
      s.buildTime = total;
      bus.sfx('build', s.x);
      return true;
    }
    case 'farm_build': {
      if (!s) return false;
      s.level = Math.min(2, s.level + 1);
      s.fed = 0;
      const total = FARM.buildTime[s.level] ?? 5;
      s.buildTotal = total;
      s.buildTime = total;
      bus.sfx('build', s.x);
      return true;
    }
    case 'shop_buy': {
      if (!s) return false;
      s.fed = 0;
      const tool = s.tool;
      if (tool) {
        spawnTool(world, s.x + (Math.random() - 0.5) * 20, tool);
        bus.sfx('build', s.x);
      }
      return true;
    }
    case 'recruit_knight': {
      if (!s) return false;
      s.fed = 0;
      const homeX = s.x - 40;
      const knight = makeDisciple(world, 'knight', homeX);
      knight.towerId = null;
      knight.homeX = homeX;
      for (let i = 0; i < 5; i++) spawnCoin(world, s.x + (Math.random() - 0.5) * 20, VIEW.groundY - 30, 1);
      bus.sfx('buildDone', s.x);
      bus.toast('金丹护法应召入宗，可率御剑小队出征', 'good');
      world.stats.disciplesRecruited += 1;
      return true;
    }
    case 'sortie': {
      if (!s) return false;
      s.fed = 0;
      startSortie(world, s, bus);
      return true;
    }
    case 'wall_talisman': {
      if (!s) return false;
      s.fed = 0;
      s.talisman = true;
      s.timer = 0;
      bus.sfx('talisman', s.x);
      bus.toast('镇魔金符已贴于阵墙', 'good');
      spawnVfx(world, 'ring', s.x, VIEW.groundY - 28, { color: '#FFD700', life: 0.7, size: 6 });
      return true;
    }
    case 'shrine': {
      if (!s) return false;
      s.fed = 0;
      s.active = true;
      s.level = 1;
      s.timer = ECON.shrineBuffDays;
      bus.sfx('buildDone', s.x);
      bus.toast('剑道碑灵光护佑，御剑弟子射程与攻速提升', 'good');
      return true;
    }
    case 'merchant': {
      if (!s) return false;
      s.fed = 0;
      s.timer = 1;
      world.merchantUsedDay = world.time.day;
      bus.sfx('build', s.x);
      bus.toast('云游散商携本钱入林，次日归来', 'info');
      return true;
    }
    case 'elixir': {
      if (!s) return false;
      s.fed = 0;
      world.player.elixirTimer = ECON.elixirDuration;
      bus.sfx('eat');
      bus.toast('服下聚气灵丹：耐力减耗，回气倍增', 'good');
      spawnVfx(world, 'heal', world.player.x, VIEW.groundY - 20, { color: '#7CE8D8', life: 0.9, size: 3 });
      return true;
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
      return true;
    }
    case 'boat_planks': {
      world.boat.fed = 0;
      if (world.boat.plankCoins >= BOAT.plankCost) return false;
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
      return true;
    }
    case 'boat_push': {
      world.boat.fed = 0;
      world.boat.pushed = true;
      world.boat.pushTimer = 0;
      bus.sfx('build', world.boat.x);
      bus.toast('灵舟离坞，最多 4 名阵修列队推舟', 'good');
      spawnVfx(world, 'dust', world.boat.x, VIEW.groundY - 6, { color: '#8C6239', life: 0.7, size: 4 });
      return true;
    }
    case 'boat_launch': {
      if (world.boat.atDock && !world.boat.activated) {
        world.boat.activated = true;
        world.boat.sailTimer = BOAT.launchTime;
        bus.sfx('victory');
        bus.toast('跨界阵法开启，御舟渡海！', 'good');
        bus.shake(2);
        return true;
      }
      return false;
    }
    case 'bank_deposit':
      return true;
    default:
      return resolveExplorationAction(world, t, bus);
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

export function markTrees(world: World): void {
  const walls = world.structures.filter((s) => s.kind === 'wall' && s.level > 0 && s.hp > 0);
  let minX = Infinity;
  let maxX = -Infinity;
  for (const w of walls) {
    minX = Math.min(minX, w.x);
    maxX = Math.max(maxX, w.x);
  }
  const veinZones = world.spiritVeins.filter((v) => v.state !== 'active').map((v) => v.x);
  for (const t of world.trees) {
    const betweenWalls = walls.length > 0 && t.x > minX - 10 && t.x < maxX + 10;
    const nearVein = veinZones.some((x) => Math.abs(x - t.x) < VEIN.treeClearRadius);
    // 护庙古树禁止自动标记；聚灵幼树保留不砍
    t.marked = !t.chopped && !t.sanctuary && t.variant !== 'sapling' && (betweenWalls || nearVein);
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
  if (Math.random() < 0.5) {
    const rabbits = world.wildlife.filter((w) => !w.gone && w.type === 'rabbit').length;
    if (rabbits < 10) {
      const r = Math.random() < 0.5 ? -1 : 1;
      world.wildlife.push({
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
      });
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
  let actualFed = struct !== undefined ? struct.fed : rec.fed;
  if (struct === undefined && rec.id === 'boat') actualFed = world.boat.fed;
  if (struct === undefined && rec.id.startsWith('vein:')) {
    actualFed = world.spiritVeins.find((v) => `vein:${v.id}` === rec.id)?.fed ?? 0;
  }
  if (struct === undefined && rec.id.startsWith('habitat:')) {
    actualFed = world.habitats.find((h) => `habitat:${h.mountType}` === rec.id)?.fed ?? 0;
  }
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
    count = struct.fed;
    struct.fed = 0;
  } else if (rec.id === 'boat') {
    count = world.boat.fed;
    world.boat.fed = 0;
  } else if (rec.id.startsWith('vein:')) {
    const vein = world.spiritVeins.find((v) => `vein:${v.id}` === rec.id);
    count = vein?.fed ?? 0;
    if (vein) vein.fed = 0;
  } else if (rec.id.startsWith('habitat:')) {
    const habitat = world.habitats.find((h) => `habitat:${h.mountType}` === rec.id);
    count = habitat?.fed ?? 0;
    if (habitat) habitat.fed = 0;
  } else {
    count = rec.fed;
  }
  count = Math.max(0, Math.min(30, Math.floor(count)));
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

export function updateBuildings(world: World, dt: number, bus: EventBus): void {
  const hall = hallOf(world);
  world.hallLevel = hall.level;
  world.bagCap = 12 + hall.level * 4;

  updatePartialRefund(world, dt, bus);
  updateGrass(world, dt);
  updateSanctuaryWarnings(world, dt);
  updateTribulation(world, dt, bus);
  updateThunderTowers(world, dt, bus);
  updateBoat(world, dt, bus);
  updateExploration(world, dt, bus);
  updateSiegeUnits(world, dt, bus);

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

  // 商铺 / 功能建筑开放状态
  for (const s of world.structures) {
    if (s.kind === 'shop') {
      if (s.shop === 'sword' || s.shop === 'hammer') s.active = world.hallLit;
      if (s.shop === 'hoe' || s.shop === 'bank') s.active = world.hallLevel >= 2;
      if (s.shop === 'knight') s.active = world.hallLevel >= 3;
      if (s.variant === 'danlu') s.active = world.hallLevel >= 2;
    }
    if (s.kind === 'stable' || s.kind === 'vault') s.active = world.hallLit;
    if (s.kind === 'workshop') s.active = world.hallLevel >= 3 || world.daoFoundation;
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

  // 石箱 / 灵髓石匣开启
  for (const s of world.structures) {
    if (s.kind !== 'chest' || s.active || s.stock <= 0) continue;
    if (Math.abs(world.player.x - s.x) >= 22) continue;
    if (s.variant === 'marrow') {
      if (world.player.marrow >= MARROW.cap) continue;
      const gain = Math.min(s.stock, MARROW.cap - world.player.marrow);
      world.player.marrow += gain;
      world.stats.marrowCollected += gain;
      s.stock = 0;
      s.active = true;
      const record = world.marrowChests.find((c) => c.id === s.id);
      if (record) record.opened = true;
      bus.sfx('buildDone', s.x);
      bus.toast(`开启灵髓石匣，得 ${gain} 枚极品灵髓`, 'good');
      spawnVfx(world, 'marrow', s.x, VIEW.groundY - 30, { color: '#B388FF', life: 1.0, size: 5, vy: -24 });
      spawnVfx(world, 'ring', s.x, VIEW.groundY - 14, { color: '#B388FF', life: 0.8, size: 8 });
      continue;
    }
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

/** 供 facade 与测试使用 */
export { damageStructure, destroyPortal };
