import { DAY, ECON, HALL, SEASONS, SEASON_BY_ID, VEIN, VIEW, WALL } from '../../config/balance';
import type { EventBus } from '../EventBus';
import type { Season, World } from '../types';
import { builtWalls, hasSmallCirculation, spawnCoin } from '../WorldState';
import { spawnPillsForCauldrons } from './ExplorationSystem';

export interface TimeEvents {
  newDay: boolean;
  enteredDusk: boolean;
  enteredNight: boolean;
  seasonChanged: boolean;
}

export function seasonForDay(day: number): Season {
  const idx = Math.floor(((day - 1) % (DAY.daysPerSeason * 4)) / DAY.daysPerSeason);
  return SEASONS[idx]?.id ?? 'spring';
}

export function seasonDayForDay(day: number): number {
  return ((day - 1) % DAY.daysPerSeason) + 1;
}

export function phaseLabel(phase: string): string {
  return phase === 'dawn' ? '破晓' : phase === 'day' ? '白昼' : phase === 'dusk' ? '黄昏' : '魔潮夜';
}

function updateLight(t: World['time']): void {
  const p = t.phaseTime;
  if (p < DAY.dawn) t.light = 0.16 + (p / DAY.dawn) * 0.84;
  else if (p < 132) t.light = 1;
  else if (p < DAY.daylight + DAY.dusk) t.light = 1 - ((p - 132) / (DAY.daylight + DAY.dusk - 132)) * 0.9;
  else if (p < DAY.length - 8) t.light = 0.1;
  else t.light = 0.1 + ((p - (DAY.length - 8)) / 8) * 0.35;
}

function phaseForTime(p: number): World['time']['phase'] {
  if (p < DAY.dawn) return 'dawn';
  if (p < DAY.daylight) return 'day';
  if (p < DAY.daylight + DAY.dusk) return 'dusk';
  return 'night';
}

/** 血月主攻侧：外墙最薄、裂隙更多的一侧 */
export function computeBloodMoonSide(world: World): -1 | 1 {
  const score = (side: -1 | 1): number => {
    let s = 0;
    for (const w of builtWalls(world)) {
      if (Math.sign(w.x) !== side) continue;
      s += 1 - w.hp / Math.max(1, w.maxHp);
    }
    for (const p of world.structures) {
      if (p.kind === 'portal' && !p.destroyed && Math.sign(p.x) === side) s += 0.35;
    }
    return s;
  };
  return score(-1) >= score(1) ? -1 : 1;
}

/** 昼夜 / 节气 / 血月调度。返回相位切换事件供主循环编排。 */
export function updateTime(world: World, dt: number, bus: EventBus): TimeEvents {
  const t = world.time;
  const before = t.phaseTime;
  t.phaseTime += dt;
  world.elapsed += dt;

  const events: TimeEvents = {
    newDay: false,
    enteredDusk: false,
    enteredNight: false,
    seasonChanged: false,
  };

  if (t.phaseTime >= DAY.length) {
    t.phaseTime -= DAY.length;
    t.day += 1;
    world.stats.daysSurvived = t.day - 1;
    events.newDay = true;
    // 血月次日风平浪静
    t.calmNight = t.bloodMoon;
    t.bloodMoon = false;
    if (t.day % DAY.bloodMoonInterval === 0) t.bloodMoonNext = true;
    const prevSeason = t.season;
    t.season = seasonForDay(t.day);
    t.seasonDay = seasonDayForDay(t.day);
    if (prevSeason !== t.season) events.seasonChanged = true;
    onNewDay(world, bus, events.seasonChanged);
  }

  const phase = phaseForTime(t.phaseTime);
  if (phase !== t.phase) {
    if (t.phase !== 'dusk' && phase === 'dusk') {
      events.enteredDusk = true;
      bus.sfx('dusk');
      bus.toast('暮鼓响起，外门弟子回撤阵墙', 'warn');
      if (t.bloodMoonNext) {
        world.bloodMoonSide = computeBloodMoonSide(world);
        bus.toast('血煞天劫夜将至，魔潮将主攻一侧', 'bad');
      }
      const hall = world.structures.find((s) => s.kind === 'hall');
      if (hall) hall.timer = 0;
    }
    if (t.phase !== 'night' && phase === 'night') {
      events.enteredNight = true;
      t.bloodMoon = t.bloodMoonNext;
      t.bloodMoonNext = false;
      if (t.bloodMoon) {
        world.bloodMoonSide = computeBloodMoonSide(world);
        bus.sfx('bloodMoon');
        bus.toast('血煞天劫夜 · 魔潮暴走！', 'bad');
        bus.shake(1.0, 600);
      } else if (t.calmNight) {
        bus.toast('风平浪静之夜 · 魔渊暂歇', 'good');
      } else {
        bus.sfx('dusk');
        bus.toast('魔渊裂隙开启，魔潮来袭', 'warn');
      }
    }
    if (phase === 'day' && t.phase === 'dawn') {
      bus.sfx('dawn');
    }
    t.phase = phase;
  }

  updateLight(t);
  return events;
}

function onNewDay(world: World, bus: EventBus, seasonChanged: boolean): void {
  const t = world.time;
  const hallLevel = world.hallLevel;

  if (seasonChanged) {
    const info = SEASON_BY_ID(t.season);
    bus.toast(`${info.name} · ${info.subtitle}`, t.season === 'winter' ? 'warn' : 'good');
    if (t.season === 'winter') {
      bus.toast('大雪封山，灵田冰封，灵兔绝迹', 'warn');
    }
  }

  // 聚宝堂灵息
  if (hallLevel >= 2 && world.bank > 0) {
    const interest = Math.min(ECON.bankInterestCap, Math.floor(world.bank * ECON.bankInterest));
    if (interest > 0) {
      world.bank += interest;
      bus.toast(`聚宝堂灵息入账 +${interest} 灵石`, 'good');
    }
  }

  // v0.3 小周天共鸣：黎明为所有阵墙持续回血 10s
  if (hasSmallCirculation(world)) {
    world.wallHealTimer = VEIN.dawnHealDuration;
    bus.toast('小周天灵脉共鸣：阵墙沐灵光，10s 内缓缓回血', 'good');
  }

  // v0.3 聚灵丹炉：每日炼制护体灵丹
  spawnPillsForCauldrons(world, bus);

  // 云游散商次日返还
  for (const s of world.structures) {
    if (s.kind === 'merchant' && s.timer > 0) {
      s.timer -= 1;
      if (s.timer <= 0) {
        s.stock = ECON.merchantReturn;
        for (let i = 0; i < ECON.merchantReturn; i++) {
          const x = s.x + (Math.random() - 0.5) * 30;
          const coin = spawnCoin(world, x, VIEW.groundY - 12, 1);
          coin.pickupDelay = 0.6;
        }
        bus.sfx('coin', s.x);
        bus.toast('云游散商自林间归来，携回 8 灵石', 'good');
      }
    }
  }

  // 剑道碑加持衰减
  for (const s of world.structures) {
    if (s.kind === 'shrine' && s.active) {
      s.timer -= 1;
      if (s.timer <= 0) {
        s.active = false;
        s.level = 0;
        bus.toast('上古剑道碑灵光消散', 'info');
      }
    }
  }

  // 破庙护树被伐则荒废
  for (const s of world.structures) {
    if (s.kind === 'camp' && s.active) {
      const guards = world.trees.filter((tr) => tr.protectedFor === s.id && !tr.chopped);
      if (guards.length < 1) {
        s.active = false;
        s.variant = 'ruin';
        bus.toast('护庙古树被伐，散修破庙荒废', 'bad');
      }
    }
  }

  world.lastSaveDay = t.day;
  world.bloodMoonSide = -1;
  world.aiRebalanceDay = 0;
  world.aiWallSignature = '';
}

/** 夜晚来临时计算今夜威胁（供冲突系统与 HUD 使用；v0.3 分段曲线） */
export function threatBudget(world: World): number {
  const day = world.time.day;
  const portals = world.structures.filter((s) => s.kind === 'portal' && !s.destroyed).length;
  return Math.floor(2.5 + 1.1 * day + 0.03 * day * day + 3.2 * portals);
}

export function wallRepairCostHp(hp: number, maxHp: number): number {
  return Math.max(0, maxHp - hp);
}

export function seasonColorShift(season: Season): number {
  switch (season) {
    case 'spring':
      return 0;
    case 'summer':
      return 0.25;
    case 'autumn':
      return 0.55;
    case 'winter':
      return 0.8;
    default:
      return 0;
  }
}

export const HALL_NAMES = HALL.names;
export const WALL_NAMES = WALL.names;
