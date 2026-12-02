/**
 * 无头玩法模拟：不依赖浏览器，直接驱动引擎系统验证闭环。
 * 场景 A：无人操作 5 日（验证刷怪 / AI / 无崩溃）
 * 场景 B：脚本玩家完成点亮火坛 → 招揽 → 营建 → 出征 → 修舟 → 通关
 */
import { EventBus } from '../src/engine/EventBus';
import type { World } from '../src/engine/types';
import {
  createWorld,
  getStructure,
  makeDisciple,
  spawnCoin,
} from '../src/engine/WorldState';
import { updateTime } from '../src/engine/systems/DayNightSystem';
import {
  collectInteractTargets,
  feedTarget,
  updateBuildings,
} from '../src/engine/systems/BuildingSystem';
import { updateDisciples, updateWildlife } from '../src/engine/systems/DiscipleAISystem';
import {
  beginNight,
  checkOutcome,
  dawnRetreat,
  tickBoat,
  updateEnemies,
} from '../src/engine/systems/CombatWaveSystem';
import { updateCoins, updateTools } from '../src/engine/systems/EconomySystem';
import { updateProjectiles } from '../src/engine/systems/CombatCore';

const DT = 1 / 60;

function stepSystems(world: World, bus: EventBus): void {
  const events = updateTime(world, DT, bus);
  if (events.newDay) dawnRetreat(world);
  if (events.enteredNight) beginNight(world, bus);

  updateBuildings(world, DT, bus);
  updateDisciples(world, DT, bus);
  updateEnemies(world, DT, bus);
  updateWildlife(world, DT, bus);
  updateCoins(world, DT, bus);
  updateTools(world, DT);
  updateProjectiles(world, DT, bus);
  tickBoat(world, DT);
  checkOutcome(world, bus);

  for (let i = world.vfx.length - 1; i >= 0; i--) {
    const v = world.vfx[i]!;
    v.life -= DT;
    if (v.life <= 0) world.vfx.splice(i, 1);
  }
  for (let i = world.toasts.length - 1; i >= 0; i--) {
    const t = world.toasts[i]!;
    t.ttl -= DT;
    if (t.ttl <= 0) world.toasts.splice(i, 1);
  }
}

function checkSanity(world: World, label: string): void {
  const bad: string[] = [];
  if (!Number.isFinite(world.player.x)) bad.push('player.x NaN');
  for (const d of world.disciples) if (!Number.isFinite(d.x)) bad.push(`disciple ${d.id}`);
  for (const e of world.enemies) if (!Number.isFinite(e.x)) bad.push(`enemy ${e.id}`);
  for (const c of world.coins) if (!Number.isFinite(c.x)) bad.push(`coin ${c.id}`);
  for (const s of world.structures) if (!Number.isFinite(s.hp)) bad.push(`struct ${s.id}`);
  if (bad.length > 0) {
    console.error(`[${label}] 数值异常`, bad.slice(0, 5));
    process.exitCode = 1;
  }
}

function summary(world: World): string {
  const roles = world.disciples
    .filter((d) => !d.gone)
    .reduce<Record<string, number>>((acc, d) => {
      acc[d.role] = (acc[d.role] ?? 0) + 1;
      return acc;
    }, {});
  return [
    `日${world.time.day} ${world.time.phase}`,
    `袋${world.bag}/${world.bagCap}`,
    `殿Lv${world.hallLevel}${world.hallLit ? '燃' : '灭'}`,
    `弟[散${roles.vagrant ?? 0}杂${roles.peasant ?? 0}阵${roles.builder ?? 0}御${roles.archer ?? 0}植${roles.farmer ?? 0}护${roles.knight ?? 0}]`,
    `魔${world.enemies.filter((e) => !e.gone).length}`,
    `舟${world.boat.activated ? '启' : world.boat.atDock ? '渡口' : world.boat.pushed ? '推' : world.boat.built ? '成' : world.boat.keel ? '骨' : '骸'}`,
    `隙毁${world.stats.portalsDestroyed}`,
    `冠${world.player.crown ? '在' : world.crown.carrierId !== null ? '被夺' : '落地'}`,
  ].join(' ');
}

function runScenarioA(): void {
  console.log('\n===== 场景 A：无人操作 5 日 =====');
  const world = createWorld(20261202);
  const bus = new EventBus();
  const total = Math.floor((5 * 240) / DT);
  let lastDay = 0;
  let printedEnemy = false;
  for (let i = 0; i < total; i++) {
    stepSystems(world, bus);
    if (world.status !== 'playing') break;
    if (world.time.day !== lastDay) {
      lastDay = world.time.day;
      console.log(' ', summary(world));
      if (lastDay === 4 && !printedEnemy) {
        printedEnemy = true;
        const sample = world.enemies.filter((e) => !e.gone).slice(0, 6);
        console.log(
          '   敌情采样',
          sample.map((e) => `${e.type}@${Math.round(e.x)} from${Math.round(e.fromX)} ${e.state}`).join(' | '),
        );
      }
    }
    if (i % 3600 === 0) checkSanity(world, `A step ${i}`);
  }
  console.log('结果', summary(world), 'status =', world.status);
}

interface Job {
  name: string;
  timeout: number;
  t: number;
  update: (world: World, bus: EventBus) => boolean;
}

/** 持续投喂任务：id 可动态计算，保证 acc 状态在任务内持久 */
function feedJob(
  name: string,
  getId: (w: World) => string,
  done: (w: World) => boolean,
  timeout: number,
  onIdle?: (w: World) => void,
): Job {
  let acc = 0;
  return {
    name,
    timeout,
    t: 0,
    update: (world, bus) => {
      if (done(world)) return true;
      if (world.bag < 12) world.bag = world.bagCap;
      if (onIdle) onIdle(world);
      acc += DT;
      if (acc >= 0.11) {
        acc = 0;
        const id = getId(world);
        const target = collectInteractTargets(world).find((x) => x.id === id);
        if (!target) return done(world);
        if (target.enabled) feedTarget(world, id, bus);
      }
      return done(world);
    },
  };
}

function runScenarioB(): void {
  console.log('\n===== 场景 B：脚本玩家通关闭环 =====');
  const world = createWorld(778899);
  const bus = new EventBus();
  world.bag = 30;
  world.player.x = 0;

  const hallId = (w: World): string => w.structures.find((s) => s.kind === 'hall')!.id;

  const jobs: Job[] = [];

  jobs.push(
    feedJob('点亮聚灵火坛', hallId, (w) => w.hallLit, 60),
  );

  jobs.push({
    name: '点化两名散修',
    timeout: 40,
    t: 0,
    update: (w) => {
      const vagrants = w.disciples.filter((d) => !d.gone && d.role === 'vagrant');
      if (vagrants.length === 0) return true;
      w.player.x = -1200;
      for (const v of vagrants) {
        if (w.coins.every((c) => Math.abs(c.x - v.x) > 4)) {
          spawnCoin(w, v.x, 195, 1, false);
        }
      }
      return false;
    },
  });

  jobs.push({
    name: '杂役领取法器转职',
    timeout: 40,
    t: 0,
    update: (w) => {
      const workers = w.disciples.filter(
        (d) => !d.gone && (d.role === 'builder' || d.role === 'archer'),
      ).length;
      if (workers >= 2) return true;
      if (w.disciples.filter((d) => !d.gone && d.role === 'peasant').length < 2) {
        makeDisciple(w, 'peasant', 60);
      }
      return false;
    },
  });

  jobs.push(feedJob('主殿升至青木山门', hallId, (w) => w.hallLevel >= 1, 120));
  jobs.push(
    feedJob('西侧木栅阵墙', () => 'wall_west_1', (w) => (getStructure(w, 'wall_west_1')?.level ?? 0) >= 1, 90),
  );
  jobs.push(
    feedJob('东侧木栅阵墙', () => 'wall_east_1', (w) => (getStructure(w, 'wall_east_1')?.level ?? 0) >= 1, 90),
  );
  jobs.push(
    feedJob('西侧木哨台', () => 'tower_west_1', (w) => (getStructure(w, 'tower_west_1')?.level ?? 0) >= 1, 90),
  );
  jobs.push(
    feedJob('东侧木哨台', () => 'tower_east_1', (w) => (getStructure(w, 'tower_east_1')?.level ?? 0) >= 1, 90),
  );
  jobs.push(feedJob('主殿升至聚灵道观', hallId, (w) => w.hallLevel >= 2, 150));
  jobs.push(
    feedJob('开垦西侧灵田', () => 'farm_slot_west', (w) => (getStructure(w, 'farm_slot_west')?.level ?? 0) >= 1, 90),
  );
  jobs.push(feedJob('主殿升至玄石大殿', hallId, (w) => w.hallLevel >= 3, 150));

  // 招募 4 御剑 + 1 护法
  jobs.push({
    name: '招募御剑弟子与金丹护法',
    timeout: 90,
    t: 0,
    update: (w, b) => {
      const archers = w.disciples.filter((d) => !d.gone && d.role === 'archer').length;
      const knight = w.disciples.find((d) => !d.gone && d.role === 'knight');
      if (archers >= 4 && knight) return true;
      if (w.disciples.filter((d) => !d.gone && d.role === 'peasant').length < 2) {
        makeDisciple(w, 'peasant', 128);
      }
      w.player.x = 128;
      w.bag = Math.max(w.bag, 30);
      if (!knight) {
        const t = collectInteractTargets(w).find((x) => x.id === 'shop_knight');
        if (t?.enabled) feedTarget(w, 'shop_knight', b);
      }
      if (archers < 4) {
        const t = collectInteractTargets(w).find((x) => x.id === 'shop_sword');
        if (t?.enabled) feedTarget(w, 'shop_sword', b);
      }
      return false;
    },
  });

  jobs.push({
    name: '东侧出征：摧毁林间魔眼',
    timeout: 160,
    t: 0,
    update: (w, b) => {
      if (getStructure(w, 'portal_east_1')?.destroyed) return true;
      w.player.x = 452;
      w.bag = Math.max(w.bag, 10);
      const t = collectInteractTargets(w).find((x) => x.id === 'banner_east');
      if (t?.enabled) feedTarget(w, 'banner_east', b);
      return false;
    },
  });

  jobs.push(
    feedJob(
      '搭建灵舟龙骨与船板',
      () => 'boat',
      (w) => w.boat.built,
      150,
      (w) => {
        w.bag = Math.max(w.bag, 30);
        w.player.x = w.boat.x;
      },
    ),
  );

  jobs.push({
    name: '摧毁海港魔隙（QA 调试）',
    timeout: 5,
    t: 0,
    update: (w) => {
      const p = getStructure(w, 'portal_dock_east')!;
      if (!p.destroyed) {
        p.destroyed = true;
        p.hp = 0;
        p.level = 0;
        p.variant = 'ruin';
        w.stats.portalsDestroyed += 1;
      }
      w.time.bloodMoonNext = true;
      return true;
    },
  });

  jobs.push(
    feedJob(
      '推舟入海',
      () => 'boat',
      (w) => w.boat.atDock,
      320,
      (w) => {
        w.bag = Math.max(w.bag, 5);
        w.player.x = w.boat.x;
      },
    ),
  );

  jobs.push(
    feedJob(
      '渡口启航',
      () => 'cloud_dock',
      (w) => w.boat.activated,
      90,
      (w) => {
        w.bag = Math.max(w.bag, 12);
        w.player.x = 5750;
      },
    ),
  );

  jobs.push({
    name: '等待启航演出结束',
    timeout: 20,
    t: 0,
    update: (w) => w.status === 'victory',
  });

  let jobIndex = 0;
  let lastDay = 0;
  const maxSteps = Math.floor((20 * 240) / DT);
  for (let i = 0; i < maxSteps; i++) {
    const job = jobs[jobIndex];
    if (!job) break;
    job.t += DT;
    const done = job.update(world, bus);
    if (done) {
      console.log(`  ✓ ${job.name}（日${world.time.day}）`);
      jobIndex += 1;
    } else if (job.t > job.timeout) {
      const hall = world.structures.find((s) => s.kind === 'hall');
      console.log(
        `  ✗ ${job.name} 超时（日${world.time.day} ${world.time.phase}）`,
        `hall=${hall?.level}/${hall?.fed}/${hall?.buildTime.toFixed(2)}`,
        `bag=${world.bag}`,
        `phaseT=${world.time.phaseTime.toFixed(0)}`,
        `boat=${world.boat.x.toFixed(0)}/${world.boat.pushed ? 'push' : '-'}/${world.boat.atDock ? 'dock' : '-'}`,
        `builders=${world.disciples.filter((d) => d.role === 'builder' && !d.gone).map((d) => `${d.state}@${Math.round(d.x)}:${d.taskKey}`).join(',')}`,
        `toasts=${world.toasts.map((t) => t.text).join('|')}`,
      );
      jobIndex += 1;
    }
    stepSystems(world, bus);
    if (world.status !== 'playing') break;
    if (world.time.day !== lastDay) {
      lastDay = world.time.day;
      if (lastDay % 2 === 0) console.log('   ', summary(world));
    }
    if (i % 3600 === 0) checkSanity(world, `B step ${i}`);
  }

  console.log('结果', summary(world), 'status =', world.status);
  console.log('战报', world.victory ?? world.defeat ?? '未分胜负');
  if (world.status !== 'victory') {
    console.error('未能在模拟中通关');
    process.exitCode = 1;
  }
}

function runScenarioC(): void {
  console.log('\n===== 场景 C：经济闭环（不计玩家操作） =====');
  const world = createWorld(424242);
  const bus = new EventBus();
  world.player.x = 0;
  world.player.crown = true;
  world.hallLit = true;
  world.time.phaseTime = 30;
  world.time.phase = 'day';

  // 两名御剑弟子（直接装备，验证狩猎与上缴）
  for (let i = 0; i < 2; i++) {
    const a = makeDisciple(world, 'archer', -60 + i * 40);
    a.hp = 1;
    a.maxHp = 1;
  }
  // 灵田 + 两名灵植弟子
  const farm = getStructure(world, 'farm_slot_west')!;
  farm.level = 1;
  farm.buildTime = 0;
  for (let i = 0; i < 2; i++) {
    const f = makeDisciple(world, 'farmer', farm.x - 20 + i * 10);
    f.hp = 1;
    f.maxHp = 1;
  }

  const bagStart = world.bag;
  const steps = Math.floor((3 * 240) / DT);
  let lastReport = 0;
  let spent = 0;
  let spendTimer = 0;
  for (let i = 0; i < steps; i++) {
    stepSystems(world, bus);
    world.player.x = 0;
    // 模拟玩家持续营造消耗，避免储物袋封顶掩盖产出
    spendTimer += DT;
    if (spendTimer > 2) {
      spendTimer = 0;
      if (world.bag > 0) {
        world.bag -= 1;
        spent += 1;
      }
    }
    const elapsed = i * DT;
    if (elapsed - lastReport >= 120) {
      lastReport = elapsed;
      console.log(
        `  t=${Math.round(elapsed)}s 袋${world.bag} 累计拾取${world.stats.coinsEarned} 消耗${spent}`,
      );
    }
    if (world.status !== 'playing') break;
  }
  console.log(
    `  3 日累计：产出 ${world.stats.coinsEarned} 灵石（消耗 ${spent}），袋中 ${world.bag}，灵植携带 ${world.disciples
      .filter((d) => d.role === 'farmer')
      .reduce((a, d) => a + d.carry, 0)}`,
  );
}

runScenarioA();
runScenarioB();
runScenarioC();
