/**
 * v0.3 探索与灵脉系统：
 * - 极品灵髓（石匣 / 掉落 / 藏宝阁）
 * - 地脉灵眼激活、大小周天共鸣、灵脉传送
 * - 三种灵兽坐骑契约 / 灵兽栏切换
 * - 两名隐士迎请、护送、建筑改造（引雷塔 / 聚灵丹炉）
 * - 护体灵丹与黎明阵墙回血
 */
import { HERMIT, MARROW, MOUNTS, PILL, VEIN, VIEW, mountSpec } from '../../config/balance';
import type { EventBus } from '../EventBus';
import type { MountType, World } from '../types';
import {
  addToast,
  getHermit,
  getStructure,
  hasGreatCirculation,
  spawnVfx,
} from '../WorldState';
import { makeTarget, PRIORITY, type InteractTarget } from './interact';
import { createSiegeUnit, hasSiegeOnSide } from './SiegeSystem';

let veinCheckTimer = 0;

export function veinTreesCleared(world: World, veinX: number): boolean {
  return !world.trees.some((t) => !t.chopped && Math.abs(t.x - veinX) < VEIN.treeClearRadius);
}

export function sideHasWall(world: World, side: -1 | 1): boolean {
  return world.structures.some(
    (s) => s.kind === 'wall' && s.level > 0 && s.hp > 0 && Math.sign(s.x) === side,
  );
}

/** 活跃魔隙辐射范围内的灵眼会被污染；摧毁后自动净化 */
export function refreshVeinCorruption(world: World): void {
  for (const vein of world.spiritVeins) {
    if (vein.state === 'active' || vein.state === 'building') continue;
    const corruptor = world.structures.find(
      (s) =>
        s.kind === 'portal' &&
        !s.destroyed &&
        Math.abs(s.x - vein.x) <= VEIN.corruptPortalRange,
    );
    if (corruptor) {
      if (vein.state !== 'corrupted') {
        addToast(world, '魔气冲刷灵眼，周边地脉被污染', 'warn');
      }
      vein.state = 'corrupted';
      vein.linkedPortalId = corruptor.id;
      vein.fed = 0;
    } else {
      if (vein.state === 'corrupted') {
        vein.state = 'dormant';
        vein.linkedPortalId = null;
      } else {
        vein.state = 'dormant';
      }
    }
  }
}

export function collectExplorationTargets(world: World): InteractTarget[] {
  const out: InteractTarget[] = [];
  const p = world.player;

  // ── 地脉灵眼 ──
  for (const vein of world.spiritVeins) {
    if (vein.state === 'active' || vein.state === 'building') continue;
    if (vein.state === 'corrupted') {
      out.push(
        makeTarget(
          `vein:${vein.id}`,
          vein.x,
          0,
          '地脉灵眼 · 魔气污染',
          'vein_corrupt',
          0,
          false,
          '需摧毁附近魔隙，魔气退散后方可布阵',
          'vein',
          false,
          PRIORITY.vein,
        ),
      );
      continue;
    }
    const cleared = veinTreesCleared(world, vein.x);
    const wall = sideHasWall(world, vein.x < 0 ? -1 : 1);
    const enabled = cleared && wall;
    const reason = !cleared
      ? `需先清理灵眼 ${VEIN.treeClearRadius}px 内古树`
      : !wall
        ? '需先在本侧营造阵墙，立住防线'
        : '';
    out.push(
      makeTarget(
        `vein:${vein.id}`,
        vein.x,
        VEIN.activateCost,
        '建立聚灵阵眼',
        'vein_activate',
        vein.fed,
        enabled,
        reason,
        'vein',
        false,
        PRIORITY.vein,
      ),
    );
  }

  // ── 天工坊：制造破阵弩车 ──
  for (const s of world.structures) {
    if (s.kind !== 'workshop') continue;
    const side: -1 | 1 = s.x < 0 ? -1 : 1;
    if (hasSiegeOnSide(world, side)) continue;
    const unlocked = world.hallLevel >= 3 || world.daoFoundation;
    out.push(
      makeTarget(
        s.id,
        s.x,
        10,
        '制造破阵弩车（灵能战车）',
        'siege_build',
        s.fed,
        unlocked,
        unlocked ? '' : '需主殿升至玄石大殿',
        'workshop',
        false,
        PRIORITY.siege,
      ),
    );
  }

  // ── 隐士改造满级建筑 ──
  const carried = getHermit(world, p.carryingHermitId);
  if (carried && carried.state === 'riding') {
    for (const s of world.structures) {
      if (s.buildTime > 0) continue;
      if (
        carried.kind === 'array_master' &&
        s.kind === 'tower' &&
        s.level >= 3 &&
        s.variant !== 'thunder'
      ) {
        out.push(
          makeTarget(
            s.id,
            s.x,
            HERMIT.transformCost,
            '请阵道隐士改造为引雷八卦塔',
            'hermit_transform',
            s.fed,
            true,
            '',
            'hermit',
            false,
            PRIORITY.hermit,
          ),
        );
      }
      if (
        carried.kind === 'alchemist' &&
        s.kind === 'farm' &&
        s.level >= 2 &&
        s.variant !== 'cauldron'
      ) {
        out.push(
          makeTarget(
            s.id,
            s.x,
            HERMIT.transformCost,
            '请丹器隐士改造为聚灵丹炉',
            'hermit_transform',
            s.fed,
            true,
            '',
            'hermit',
            false,
            PRIORITY.hermit,
          ),
        );
      }
    }
  }

  // ── 隐士茅庐 ──
  for (const h of world.hermits) {
    const info = HERMIT.kinds[h.kind];
    if (h.state === 'hut') {
      const need = h.unlocked ? 0 : HERMIT.recruitMarrow;
      const enough = p.marrow >= need;
      out.push(
        makeTarget(
          `hermit:${h.id}`,
          h.hutX,
          0,
          h.unlocked ? `召唤${info.name}（已结识）` : `迎请${info.name}上马`,
          'hermit_recruit',
          0,
          enough,
          enough ? '' : `需极品灵髓 ${need}（袋中 ${p.marrow}）`,
          'hermit',
          true,
          PRIORITY.hermit,
          false,
          0,
          need,
        ),
      );
    } else if (h.state === 'captured') {
      out.push(
        makeTarget(
          `hermit:${h.id}`,
          h.hutX,
          0,
          `${info.name} · 已被掳入魔渊`,
          'hermit_captured',
          0,
          false,
          '本局已失去该隐士',
          'hermit',
          false,
          PRIORITY.hermit,
        ),
      );
    }
  }

  // ── 藏宝阁 ──
  const vault = getStructure(world, 'vault');
  if (vault && world.hallLit) {
    if (p.marrow > 0) {
      out.push(
        makeTarget(
          vault.id,
          vault.x,
          0,
          `存入极品灵髓（藏宝阁 ${world.vault.marrow}）`,
          'vault_store',
          0,
          true,
          '',
          'vault',
          true,
          PRIORITY.vault,
        ),
      );
    } else if (world.vault.marrow > 0) {
      out.push(
        makeTarget(
          vault.id,
          vault.x,
          0,
          `取用极品灵髓（藏宝阁 ${world.vault.marrow}）`,
          'vault_take',
          0,
          p.marrow < MARROW.cap,
          '随身灵髓匣已满',
          'vault',
          true,
          PRIORITY.vault,
        ),
      );
    }
  }

  // ── 灵兽栏：已解锁坐骑免费切换 ──
  const stable = getStructure(world, 'stable');
  if (stable && world.hallLit) {
    const name = mountSpec(p.mountType).name;
    out.push(
      makeTarget(
        stable.id,
        stable.x,
        0,
        p.unlockedMounts.length > 1 ? `灵兽栏 · 切换坐骑（当前${name}）` : `灵兽栏 · 当前${name}`,
        'stable_switch',
        0,
        p.unlockedMounts.length > 1,
        '尚未契约其他灵兽',
        'stable',
        true,
        PRIORITY.stable,
      ),
    );
  }

  // ── 灵兽栖息地契约 ──
  for (const habitat of world.habitats) {
    if (p.unlockedMounts.includes(habitat.mountType)) continue;
    const spec = MOUNTS[habitat.mountType];
    const enough = p.marrow >= spec.unlockMarrow;
    out.push(
      makeTarget(
        `habitat:${habitat.mountType}`,
        habitat.x,
        spec.unlockStones,
        `契约 ${spec.name}（灵髓 ${spec.unlockMarrow} + 灵石 ${spec.unlockStones}）`,
        'mount_contract',
        habitat.fed,
        enough,
        enough ? '' : `需极品灵髓 ${spec.unlockMarrow}（袋中 ${p.marrow}）`,
        'habitat',
        false,
        PRIORITY.habitat,
        false,
        0,
        spec.unlockMarrow,
      ),
    );
  }

  return out;
}

export function applyMount(world: World, type: MountType): void {
  const spec = mountSpec(type);
  const p = world.player;
  p.mountType = type;
  p.staminaMax = spec.staminaMax;
  p.stamina = Math.min(p.stamina, p.staminaMax);
  p.skillTimer = 0;
  p.sprintLocked = false;
}

export function resolveExplorationAction(world: World, t: InteractTarget, bus: EventBus): boolean {
  const p = world.player;
  switch (t.action) {
    case 'vein_activate': {
      const vein = world.spiritVeins.find((v) => `vein:${v.id}` === t.id);
      if (!vein || vein.state !== 'dormant') return false;
      vein.state = 'building';
      vein.buildProgress = VEIN.buildTime;
      vein.buildTotal = VEIN.buildTime;
      vein.fed = 0;
      bus.sfx('build', vein.x);
      bus.toast('聚灵阵眼开始施工：阵修将前往布阵（10s）', 'good');
      spawnVfx(world, 'ring', vein.x, VIEW.groundY - 14, { color: '#7CE8D8', life: 0.8, size: 8 });
      return true;
    }
    case 'mount_contract': {
      const type = t.id.slice(t.id.indexOf(':') + 1) as MountType;
      const habitat = world.habitats.find((h) => h.mountType === type);
      if (!habitat || p.unlockedMounts.includes(type)) return false;
      const spec = MOUNTS[type];
      if (p.marrow < spec.unlockMarrow) return false;
      p.marrow -= spec.unlockMarrow;
      world.stats.marrowSpent += spec.unlockMarrow;
      p.unlockedMounts.push(type);
      world.stats.mountsUnlocked += 1;
      habitat.fed = 0;
      applyMount(world, type);
      bus.sfx('buildDone', habitat.x);
      bus.shake(1.2);
      bus.toast(`契约 ${spec.name}：${spec.skillName} 已可用（W 释放）`, 'good');
      spawnVfx(world, 'ring', habitat.x, VIEW.groundY - 18, {
        color: type === 'lion' ? '#FF8C42' : type === 'turtle' ? '#7CE8D8' : '#A8E6CF',
        life: 1.0,
        size: 10,
      });
      return true;
    }
    case 'hermit_recruit': {
      const id = t.id.slice(t.id.indexOf(':') + 1);
      const hermit = getHermit(world, id);
      if (!hermit || hermit.state !== 'hut') return false;
      const cost = hermit.unlocked ? 0 : HERMIT.recruitMarrow;
      if (p.marrow < cost) return false;
      p.marrow -= cost;
      world.stats.marrowSpent += cost;
      hermit.state = 'riding';
      hermit.unlocked = true;
      p.carryingHermitId = hermit.id;
      world.stats.hermitsRecruited += 1;
      const info = HERMIT.kinds[hermit.kind];
      bus.sfx('buildDone', hermit.x);
      bus.toast(`${info.name}已上马随行，护送至满级${info.building === 'tower' ? '剑塔' : '灵田'}改造`, 'good');
      spawnVfx(world, 'ring', hermit.x, VIEW.groundY - 16, { color: '#E9C46A', life: 0.8, size: 7 });
      return true;
    }
    case 'hermit_transform': {
      const building = getStructure(world, t.id);
      const hermit = getHermit(world, p.carryingHermitId);
      if (!building || !hermit || hermit.state !== 'riding') return false;
      if (building.buildTime > 0) return false;
      if (hermit.kind === 'array_master') {
        if (building.kind !== 'tower' || building.level < 3 || building.variant === 'thunder') return false;
        building.variant = 'thunder';
        building.timer = 0;
        bus.toast('引雷八卦塔落成：自动引雷劈击魔物，浮空单位受 1.5× 伤害', 'good');
      } else {
        if (building.kind !== 'farm' || building.level < 2 || building.variant === 'cauldron') return false;
        building.variant = 'cauldron';
        bus.toast('聚灵丹炉落成：每日额外炼制 2 枚护体灵丹', 'good');
      }
      building.fed = 0;
      hermit.state = 'assigned';
      hermit.assignedBuildingId = building.id;
      p.carryingHermitId = null;
      bus.sfx('buildDone', building.x);
      bus.shake(1.4);
      spawnVfx(world, 'ring', building.x, VIEW.groundY - 24, { color: '#FFD700', life: 1.0, size: 12 });
      return true;
    }
    case 'vault_store': {
      if (p.marrow <= 0) return false;
      p.marrow -= 1;
      world.vault.marrow += 1;
      bus.sfx('coin');
      bus.toast(`极品灵髓已存入藏宝阁（共 ${world.vault.marrow} 枚，传承不灭）`, 'good');
      spawnVfx(world, 'marrow', t.x, VIEW.groundY - 26, { color: '#B388FF', life: 0.8, size: 4, vy: -16 });
      return true;
    }
    case 'vault_take': {
      if (world.vault.marrow <= 0 || p.marrow >= MARROW.cap) return false;
      world.vault.marrow -= 1;
      p.marrow += 1;
      bus.sfx('coin');
      bus.toast(`自藏宝阁取用 1 枚极品灵髓（袋中 ${p.marrow}/${MARROW.cap}）`, 'good');
      spawnVfx(world, 'marrow', t.x, VIEW.groundY - 26, { color: '#B388FF', life: 0.8, size: 4, vy: -16 });
      return true;
    }
    case 'stable_switch': {
      const list = p.unlockedMounts;
      if (list.length <= 1) return false;
      const idx = list.indexOf(p.mountType);
      const next = list[(idx + 1) % list.length]!;
      applyMount(world, next);
      bus.sfx('graze');
      bus.toast(`更换坐骑：${mountSpec(next).name} · ${mountSpec(next).skillName}`, 'good');
      spawnVfx(world, 'ring', t.x, VIEW.groundY - 18, { color: '#A8E6CF', life: 0.7, size: 6 });
      return true;
    }
    case 'siege_build': {
      const workshop = getStructure(world, t.id);
      if (!workshop || workshop.kind !== 'workshop') return false;
      const side: -1 | 1 = workshop.x < 0 ? -1 : 1;
      if (hasSiegeOnSide(world, side)) return false;
      workshop.fed = 0;
      const unit = createSiegeUnit(world, side, workshop.x + side * 48);
      bus.sfx('buildDone', workshop.x);
      bus.toast('破阵弩车下线：需 2 名阵修推送至外墙，重箭可穿透 3 名魔物', 'good');
      spawnVfx(world, 'ring', unit.x, VIEW.groundY - 20, { color: '#E9C46A', life: 0.9, size: 9 });
      return true;
    }
    default:
      return false;
  }
}

/** 大周天灵脉传送：站在已激活灵眼上，按 T 消耗 1 灵石瞬移至下一处 */
export function tryTeleport(world: World, bus: EventBus): boolean {
  const p = world.player;
  if (!hasGreatCirculation(world)) return false;
  const actives = world.spiritVeins.filter((v) => v.state === 'active').sort((a, b) => a.x - b.x);
  if (actives.length < 2) return false;
  const currentIdx = actives.findIndex((v) => Math.abs(v.x - p.x) <= VEIN.interactionRange);
  if (currentIdx < 0) return false;
  if (p.teleportCooldown > 0) return false;
  if (world.bag < VEIN.teleportCost) {
    bus.toast('灵脉传送需 1 枚灵石', 'warn');
    return false;
  }
  const next = actives[(currentIdx + 1) % actives.length]!;
  world.bag -= VEIN.teleportCost;
  world.stats.coinsSpent += VEIN.teleportCost;
  spawnVfx(world, 'ring', p.x, VIEW.groundY - 16, { color: '#7CE8D8', life: 0.7, size: 10 });
  p.x = next.x;
  p.vx = 0;
  p.teleportCooldown = VEIN.teleportCooldown;
  p.shieldHp = Math.max(p.shieldHp, 0);
  spawnVfx(world, 'ring', p.x, VIEW.groundY - 16, { color: '#A8E6CF', life: 0.9, size: 12 });
  bus.sfx('skill');
  bus.shake(1.0);
  bus.toast(`大周天灵脉传送：${Math.round(next.x)} 处阵眼`, 'good');
  return true;
}

export function spawnPillsForCauldrons(world: World, bus: EventBus): void {
  let total = 0;
  for (const farm of world.structures) {
    if (farm.kind !== 'farm' || farm.variant !== 'cauldron' || farm.level < 2) continue;
    for (let i = 0; i < PILL.perDay; i++) {
      world.pills.push({
        id: world.nextId++,
        x: farm.x + (i - 0.5) * 18,
        y: VIEW.groundY - 8,
        age: 0,
        settled: false,
      });
      total += 1;
    }
  }
  if (total > 0) {
    world.stats.pillsBrewed += total;
    bus.sfx('eat');
    bus.toast(`聚灵丹炉炼成 ${total} 枚护体灵丹，供前线弟子拾取`, 'good');
  }
}

function applyPill(world: World, disciple: World['disciples'][number], pill: World['pills'][number]): void {
  disciple.pillBuff = true;
  disciple.maxHp = Math.round(disciple.maxHp * (1 + PILL.hpBonus));
  disciple.hp = disciple.maxHp;
  spawnVfx(world, 'heal', pill.x, VIEW.groundY - 18, { color: '#FFB86B', life: 0.8, size: 3, vy: -18 });
}

export function updateExploration(world: World, dt: number, bus: EventBus): void {
  const p = world.player;

  // 灵眼污染刷新（0.5s 节流）
  veinCheckTimer -= dt;
  if (veinCheckTimer <= 0) {
    veinCheckTimer = 0.5;
    refreshVeinCorruption(world);
  }

  // 灵眼施工：阵修在 `vein:<id>` 任务点施工
  for (const vein of world.spiritVeins) {
    vein.pulse += dt * (vein.state === 'active' ? 1.6 : 0.6);
    if (vein.state !== 'building') continue;
    let workers = 0;
    for (const d of world.disciples) {
      if (!d.gone && d.role === 'builder' && d.state === 'build' && d.targetId === `vein:${vein.id}`) {
        workers += 1;
      }
    }
    if (workers > 0) {
      vein.buildProgress -= dt * workers * 0.9;
      if (vein.buildProgress <= 0) {
        vein.state = 'active';
        vein.buildProgress = 0;
        world.stats.veinsActivated += 1;
        bus.sfx('buildDone', vein.x);
        bus.shake(1.2);
        bus.toast(`灵脉共鸣：第 ${world.spiritVeins.filter((v) => v.state === 'active').length} 处阵眼归位`, 'good');
        spawnVfx(world, 'ring', vein.x, VIEW.groundY - 18, { color: '#7CE8D8', life: 1.2, size: 16 });
        for (let i = 0; i < 8; i++) {
          spawnVfx(world, 'heal', vein.x + (Math.random() - 0.5) * 40, VIEW.groundY - 10, {
            color: '#A8E6CF',
            life: 0.8,
            size: 2,
            vy: -24,
          });
        }
      }
    }
  }

  // 灵兽栖息地发现
  for (const h of world.habitats) {
    if (h.discovered) continue;
    if (Math.abs(p.x - h.x) < 90) {
      h.discovered = true;
      const spec = MOUNTS[h.mountType];
      bus.toast(`发现灵兽栖息地：${spec.name} · ${spec.description}`, 'good');
      spawnVfx(world, 'ring', h.x, VIEW.groundY - 20, { color: '#F4D35E', life: 0.9, size: 8 });
    }
  }

  // 隐士随行 / 待援
  for (const h of world.hermits) {
    h.anim += dt;
    if (h.state === 'riding') {
      h.x = p.x - p.facing * 12;
      h.y = p.y - 18;
    } else if (h.state === 'wandering') {
      h.y = VIEW.groundY;
      if (Math.abs(h.x - p.x) < 26) {
        h.state = 'riding';
        p.carryingHermitId = h.id;
        bus.toast(`${HERMIT.kinds[h.kind].name}重新随行`, 'good');
      }
    } else if (h.state === 'captured') {
      h.x = h.hutX;
      h.y = VIEW.groundY;
    }
  }

  // 护体灵丹：灵植 / 御剑 / 护法拾取
  for (let i = world.pills.length - 1; i >= 0; i--) {
    const pill = world.pills[i]!;
    pill.age += dt;
    if (!pill.settled) {
      pill.y = Math.min(VIEW.groundY - 8, pill.y + dt * 30);
      if (pill.y >= VIEW.groundY - 8) pill.settled = true;
    }
    if (pill.age > PILL.lifetime) {
      world.pills.splice(i, 1);
      continue;
    }
    for (const d of world.disciples) {
      if (d.gone || d.pillBuff) continue;
      if (d.role !== 'archer' && d.role !== 'knight' && d.role !== 'farmer') continue;
      if (Math.abs(d.x - pill.x) < PILL.pickupRange) {
        applyPill(world, d, pill);
        world.pills.splice(i, 1);
        bus.sfx('eat', pill.x);
        break;
      }
    }
  }

  // 极品灵髓掉落物理与拾取
  for (let i = world.marrowDrops.length - 1; i >= 0; i--) {
    const drop = world.marrowDrops[i]!;
    drop.age += dt;
    if (!drop.settled) {
      drop.vy += 620 * dt;
      drop.y += drop.vy * dt;
      if (drop.y >= VIEW.groundY - 5) {
        drop.y = VIEW.groundY - 5;
        drop.settled = true;
        drop.vy = 0;
      }
    }
    if (drop.claimedBy !== null) continue;
    if (drop.settled && p.marrow < MARROW.cap && Math.abs(drop.x - p.x) < 16) {
      p.marrow += 1;
      world.stats.marrowCollected += 1;
      world.marrowDrops.splice(i, 1);
      bus.sfx('coin', drop.x);
      bus.toast(`拾得极品灵髓（${p.marrow}/${MARROW.cap}）`, 'good');
      spawnVfx(world, 'marrow', drop.x, drop.y, { color: '#B388FF', life: 0.8, size: 4, vy: -20 });
      continue;
    }
    if (drop.age > 180) world.marrowDrops.splice(i, 1);
  }

  // 玄水护罩计时
  if (p.shieldTimer > 0) {
    p.shieldTimer = Math.max(0, p.shieldTimer - dt);
    if (p.shieldTimer <= 0) p.shieldHp = 0;
  }
  for (const s of world.structures) {
    if (s.shieldTimer > 0) {
      s.shieldTimer = Math.max(0, s.shieldTimer - dt);
      if (s.shieldTimer <= 0) s.shieldHp = 0;
    }
  }
  for (const d of world.disciples) {
    if (d.shieldTimer > 0) {
      d.shieldTimer = Math.max(0, d.shieldTimer - dt);
      if (d.shieldTimer <= 0) d.shieldHp = 0;
    }
  }

  // 小周天：黎明阵墙回血
  if (world.wallHealTimer > 0) {
    world.wallHealTimer = Math.max(0, world.wallHealTimer - dt);
    for (const s of world.structures) {
      if (s.kind !== 'wall' || s.level <= 0 || s.hp <= 0 || s.hp >= s.maxHp) continue;
      s.hp = Math.min(s.maxHp, s.hp + dt * VEIN.dawnHealPerSec);
    }
    if (Math.random() < dt * 6) {
      const walls = world.structures.filter((s) => s.kind === 'wall' && s.level > 0 && s.hp > 0);
      const w = walls[Math.floor(Math.random() * walls.length)];
      if (w) {
        spawnVfx(world, 'heal', w.x + (Math.random() - 0.5) * 20, VIEW.groundY - 24, {
          color: '#A8E6CF',
          life: 0.7,
          size: 2,
          vy: -14,
        });
      }
    }
  }

  // 灵髓石匣状态对齐（供存档 / HUD）
  for (const chest of world.marrowChests) {
    const s = getStructure(world, chest.id);
    if (s && s.active) chest.opened = true;
  }
}

export function debugActivateVein(world: World, id?: string): boolean {
  const vein = id
    ? world.spiritVeins.find((v) => v.id === id)
    : world.spiritVeins.find((v) => v.state !== 'active');
  if (!vein) return false;
  vein.state = 'active';
  vein.buildProgress = 0;
  vein.buildTotal = 0;
  vein.fed = 0;
  world.stats.veinsActivated += 1;
  return true;
}
