import { HERMIT, MARROW, MOUNTS, PLAYER, VEIN, VIEW, WALL, mountSpec } from '../config/balance';
import { TUNING } from '../config/tuning';
import type { Camera } from '../engine/Camera';
import type {
  Coin,
  Disciple,
  Enemy,
  Player,
  Projectile,
  Structure,
  ToolItem,
  Tree,
  Vfx,
  Wildlife,
  World,
} from '../engine/types';
import { AssetLoader } from './AssetLoader';
import { ParallaxSkyRenderer } from './ParallaxSkyRenderer';
import {
  ASSETS,
  darken,
  hash01,
  lighten,
  mix,
  outlinedRect,
  pxLine,
  pxRect,
} from './PlaceholderSprites';

export interface FocusInfo {
  id: string;
  cost: number;
  fed: number;
  enabled: boolean;
  /** v0.2：槽位名称、警示态、长按确认进度与无障碍缩放 */
  label?: string;
  warn?: boolean;
  priority?: number;
  hold?: number;
  holdCost?: number;
  scale?: number;
  /** v0.3：灵髓门槛（气泡显示紫色灵髓图标） */
  marrowCost?: number;
}

const ROLE_COLOR: Record<string, string> = {
  vagrant: '#8D7B68',
  peasant: '#C8B6A6',
  builder: '#D9822B',
  archer: '#3B82A6',
  farmer: '#68A357',
  knight: '#E9C46A',
};

const ROLE_SPRITE: Record<string, string> = {
  vagrant: 'spr_vagrant',
  peasant: 'spr_peasant',
  builder: 'spr_builder',
  archer: 'spr_archer',
  farmer: 'spr_farmer',
  knight: 'spr_knight',
};

const ENEMY_SPRITE: Record<string, string> = {
  greedling: 'spr_greedling',
  masked: 'spr_masked_greed',
  floater: 'spr_floater',
};
const WILDLIFE_SPRITE: Record<string, string> = {
  rabbit: 'spr_rabbit',
  deer: 'spr_deer',
  boar: 'spr_frost_boar',
};

const STRUCT_TOP: Record<string, number> = {
  hall: 76,
  wall: 46,
  tower: 66,
  farm: 42,
  shop: 34,
  camp: 40,
  merchant: 38,
  shrine: 54,
  chest: 16,
  dock: 84,
  portal: 68,
  cliff: 96,
  vault: 46,
  stable: 40,
  workshop: 40,
};

function structureTop(s: Structure): number {
  switch (s.kind) {
    case 'hall':
      return [30, 48, 54, 62][s.level] ?? 50;
    case 'wall':
      return [16, 40, 44, 48][s.level] ?? 44;
    case 'tower':
      return [16, 56, 60, 66][s.level] ?? 60;
    case 'farm':
      return s.level === 0 ? 16 : s.level >= 2 ? 44 : 38;
    case 'shop':
      return s.variant === 'banner' ? 44 : 34;
    case 'camp':
      return 40;
    case 'merchant':
      return 40;
    case 'shrine':
      return 54;
    case 'chest':
      return 18;
    case 'dock':
      return 84;
    case 'portal':
      return 68;
    case 'cliff':
      return 96;
    case 'vault':
      return s.level > 0 ? 48 : 20;
    case 'stable':
      return 28;
    case 'workshop':
      return 42;
    default:
      return 40;
  }
}

export class PixelRenderer {
  private ctx: CanvasRenderingContext2D;
  private scene: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;
  private reflect: HTMLCanvasElement;
  private rctx: CanvasRenderingContext2D;
  private sky = new ParallaxSkyRenderer();
  readonly assets = new AssetLoader();
  private bubbleId = '';
  private bubbleAlpha = 0;
  private lastElapsed = 0;

  constructor(canvas: HTMLCanvasElement) {
    canvas.width = VIEW.width;
    canvas.height = VIEW.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;

    const scene = document.createElement('canvas');
    scene.width = VIEW.width;
    scene.height = VIEW.height;
    const sctx = scene.getContext('2d');
    if (!sctx) throw new Error('Canvas 2D context unavailable');
    sctx.imageSmoothingEnabled = false;
    this.scene = scene;
    this.sctx = sctx;

    const reflect = document.createElement('canvas');
    reflect.width = VIEW.width;
    reflect.height = 65;
    const rctx = reflect.getContext('2d');
    if (!rctx) throw new Error('Canvas 2D context unavailable');
    this.reflect = reflect;
    this.rctx = rctx;
  }

  render(world: World, camera: Camera, focus: FocusInfo | null): void {
    const s = this.sctx;
    s.save();
    s.clearRect(0, 0, VIEW.width, VIEW.height);
    this.sky.drawBackground(s, world, camera);

    this.drawAmbient(s, world, camera);
    this.drawGrassPatches(s, world, camera);
    this.drawTrees(s, world, camera);
    this.drawVeins(s, world, camera);
    this.drawHabitatHuts(s, world, camera);
    this.drawStructures(s, world, camera);
    this.drawSiegeUnits(s, world, camera);
    this.drawWildlife(s, world, camera);
    this.drawTools(s, world, camera);
    this.drawPills(s, world, camera);
    this.drawMarrowDrops(s, world, camera);
    this.drawCoins(s, world, camera);
    this.drawDisciples(s, world, camera);
    this.drawEnemies(s, world, camera);
    this.drawPlayer(s, world, camera);
    this.drawHermits(s, world, camera);
    this.drawCrown(s, world, camera);
    this.drawProjectiles(s, world, camera);
    this.drawVfx(s, world, camera);
    this.drawTribulation(s, world, camera);
    this.drawGuide(s, world, camera);
    this.drawBubbles(s, world, camera, focus);
    this.applyLighting(s, world, camera);
    s.restore();

    // 主画布（含纵向震屏）
    const ctx = this.ctx;
    ctx.drawImage(this.scene, 0, Math.round(camera.shakeOffsetY));
    this.prepareReflection();
    this.sky.drawWater(ctx, this.reflect, world, camera);
    this.sky.drawVignette(ctx);
  }

  private prepareReflection(): void {
    const r = this.rctx;
    r.save();
    r.clearRect(0, 0, this.reflect.width, this.reflect.height);
    r.translate(0, this.reflect.height);
    r.scale(1, -1);
    r.drawImage(this.scene, 0, VIEW.groundY - this.reflect.height, VIEW.width, this.reflect.height, 0, 0, VIEW.width, this.reflect.height);
    r.restore();
  }

  private sx(worldX: number, camera: Camera): number {
    return Math.round(worldX - camera.x + VIEW.width / 2);
  }

  private visible(sx: number, margin = 150): boolean {
    return sx > -margin && sx < VIEW.width + margin;
  }

  /** 从精灵表中取帧绘制；未加载时返回 false 交由程序化绘制回退 */
  private drawSprite(
    ctx: CanvasRenderingContext2D,
    id: string,
    frame: number,
    cx: number,
    baseY: number,
    flip = false,
  ): boolean {
    const spec = ASSETS[id];
    if (!spec) return false;
    const img = this.assets.get(id);
    if (!img) return false;
    const fw = spec.frameWidth;
    const fh = spec.frameHeight;
    const total = spec.frameCount || Math.max(1, Math.floor(img.naturalWidth / fw));
    const f = ((Math.floor(frame) % total) + total) % total;
    const dx = Math.round(cx - fw / 2);
    const dy = Math.round(baseY - fh);
    if (flip) {
      ctx.save();
      ctx.translate(dx + fw, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(img, f * fw, 0, fw, fh, 0, 0, fw, fh);
      ctx.restore();
    } else {
      ctx.drawImage(img, f * fw, 0, fw, fh, dx, dy, fw, fh);
    }
    return true;
  }

  /** 依动画名在帧表中循环取帧 */
  private animFrame(id: string, name: string, t: number, fps = 8): number {
    const list = ASSETS[id]?.animations?.[name];
    if (!list || list.length === 0) return 0;
    const idx = Math.floor(t * fps) % list.length;
    return list[idx] ?? 0;
  }

  // ────────────────────────────── 环境 ──────────────────────────────
  private drawAmbient(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const night = world.time.light < 0.4;
    const count = night ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const wx = hash01(i * 12.3) * 9000 - 4500;
      const x = this.sx(wx + Math.sin(world.elapsed * 0.3 + i) * 30, camera);
      if (!this.visible(x, 20)) continue;
      const y = 150 + hash01(i * 7.2) * 42 + Math.sin(world.elapsed * (night ? 1.6 : 3.2) + i) * 6;
      if (night) {
        ctx.fillStyle = `rgba(190,235,160,${0.35 + Math.sin(world.elapsed * 4 + i) * 0.2})`;
        ctx.fillRect(x, Math.round(y), 1, 1);
      } else {
        ctx.fillStyle = 'rgba(240,220,140,0.45)';
        ctx.fillRect(x, Math.round(y), 1, 1);
        ctx.fillRect(x + 1, Math.round(y) - 1, 1, 1);
      }
    }
  }

  // ────────────────────────────── 草甸 ──────────────────────────────
  private drawGrassPatches(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    const winter = world.time.season === 'winter';
    for (const patch of world.grass) {
      const x = this.sx(patch.x, camera);
      const half = patch.width / 2;
      if (!this.visible(x, half + 20)) continue;
      const alpha = Math.min(1, patch.age * 2);
      ctx.fillStyle = winter ? `rgba(216,228,236,${0.25 * alpha})` : `rgba(74,124,89,${0.4 * alpha})`;
      ctx.fillRect(x - half, base - 2, half * 2, 2);
      ctx.fillStyle = winter ? `rgba(234,243,248,${0.5 * alpha})` : `rgba(126,190,120,${0.55 * alpha})`;
      for (let i = -half; i < half; i += 5) {
        const wave = Math.sin(world.elapsed * 2 + i) * 0.6;
        ctx.fillRect(Math.round(x + i), base - 3 + Math.round(wave), 1, 2);
      }
    }
  }

  // ────────────────────────────── 树木 ──────────────────────────────
  private drawTrees(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    const winter = world.time.season === 'winter';
    for (const tree of world.trees) {
      const x = this.sx(tree.x, camera);
      if (!this.visible(x, 60)) continue;
      if (tree.sanctuary && !tree.chopped) {
        // 护庙古树红光警戒
        const pulse = 0.18 + Math.sin(world.elapsed * 3.4) * 0.08;
        const g = ctx.createRadialGradient(x, base - 40, 6, x, base - 40, 56);
        g.addColorStop(0, `rgba(230,57,70,${pulse})`);
        g.addColorStop(1, 'rgba(230,57,70,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 58, base - 98, 116, 100);
      }
      if (tree.variant === 'sapling' && !tree.chopped) {
        const aura = 0.12 + Math.sin(world.elapsed * 1.7 + tree.x) * 0.05;
        ctx.fillStyle = `rgba(160,240,215,${aura})`;
        ctx.beginPath();
        ctx.ellipse(x, base - 12, 18, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(10,20,14,0.22)';
      ctx.beginPath();
      ctx.ellipse(x, base - 1, 12, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      if (tree.chopped) {
        this.drawStump(ctx, x, base, winter);
        continue;
      }
      const spriteIndex =
        tree.variant === 'pine'
          ? 0
          : tree.variant === 'pine_b'
            ? 1
            : tree.variant === 'bamboo' || tree.variant === 'bamboo_b'
              ? 2
              : 3;
      if (tree.variant === 'sapling') {
        this.drawSapling(ctx, x, base, tree.anim + world.elapsed);
        continue;
      }
      const drewTree = this.drawSprite(ctx, 'prop_trees', tree.marked ? 4 : spriteIndex, x, base);
      if (!drewTree) {
        if (tree.variant === 'bamboo' || tree.variant === 'bamboo_b') {
          this.drawBamboo(ctx, x, base, tree, world, winter);
        } else {
          this.drawPine(ctx, x, base, tree, world, winter);
        }
      }
      if (tree.marked) {
        // 待砍标记
        const y = base - 74 + Math.sin(world.elapsed * 2.4) * 2;
        ctx.fillStyle = '#F4D35E';
        ctx.fillRect(x - 1, y, 3, 6);
        ctx.fillRect(x - 3, y + 1, 7, 2);
      }
    }
  }

  private treeColors(world: World, winter: boolean): { dark: string; mid: string; light: string; trunk: string } {
    if (winter) {
      return { dark: '#2F4A57', mid: '#385566', light: '#D8E4EC', trunk: '#4A3A2E' };
    }
    switch (world.time.season) {
      case 'autumn':
        return { dark: '#7A3A1E', mid: '#A65A2A', light: '#D98C4A', trunk: '#4A3324' };
      case 'summer':
        return { dark: '#2C5B3C', mid: '#3C7A4A', light: '#6BA368', trunk: '#4A3324' };
      default:
        return { dark: '#2B523F', mid: '#3B6B4D', light: '#5E9163', trunk: '#43301F' };
    }
  }

  private drawPine(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    tree: Tree,
    world: World,
    winter: boolean,
  ): void {
    const c = this.treeColors(world, winter);
    const sway = Math.sin(world.elapsed * 0.8 + tree.x * 0.05) * 1.4;
    const h = tree.variant === 'pine_b' ? 58 : 66;
    pxRect(ctx, x - 2, base - 30, 5, 30, c.trunk);
    pxRect(ctx, x - 3, base - 30, 2, 8, darken(c.trunk, 0.25));

    const tiers = [
      { y: base - h + 8, w: 26, hh: 22 },
      { y: base - h + 24, w: 30, hh: 22 },
      { y: base - h + 40, w: 24, hh: 18 },
    ];
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i]!;
      ctx.fillStyle = i === 0 ? c.light : i === 1 ? c.mid : c.dark;
      ctx.beginPath();
      ctx.moveTo(x + sway, t.y);
      ctx.lineTo(x + t.w / 2, t.y + t.hh);
      ctx.lineTo(x - t.w / 2, t.y + t.hh);
      ctx.closePath();
      ctx.fill();
    }
    if (winter) {
      ctx.fillStyle = 'rgba(240,248,252,0.85)';
      ctx.fillRect(x - 10, base - h + 10, 20, 2);
      ctx.fillRect(x - 12, base - h + 26, 24, 2);
      ctx.fillRect(x - 8, base - h + 42, 16, 2);
    }
  }

  private drawBamboo(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    tree: Tree,
    world: World,
    winter: boolean,
  ): void {
    const c = this.treeColors(world, winter);
    const sway = Math.sin(world.elapsed * 1.1 + tree.x * 0.04) * 2;
    const h = tree.variant === 'bamboo_b' ? 54 : 62;
    for (let i = -1; i <= 1; i++) {
      const bx = x + i * 5;
      const bh = h - Math.abs(i) * 6;
      pxRect(ctx, bx, base - bh, 2, bh, i === 0 ? c.mid : c.dark);
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = c.light;
        const ly = base - bh + 12 + k * 14;
        const dir = (k + i) % 2 === 0 ? 1 : -1;
        pxRect(ctx, bx + sway * (k + 1) * 0.4 + (dir > 0 ? 2 : -4), ly, 4, 1, c.light);
        pxRect(ctx, bx + sway * (k + 1) * 0.4 + (dir > 0 ? 3 : -6), ly - 2, 3, 1, c.light);
      }
    }
  }

  private drawSapling(ctx: CanvasRenderingContext2D, x: number, base: number, t: number): void {
    const sway = Math.sin(t * 1.4) * 1.5;
    pxRect(ctx, x, base - 14, 1, 14, '#6B8E4E');
    ctx.fillStyle = '#8FD07A';
    ctx.beginPath();
    ctx.ellipse(x + 3 + sway, base - 16, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#B7E8A0';
    ctx.fillRect(x + 1 + sway, base - 18, 3, 2);
  }

  private drawStump(ctx: CanvasRenderingContext2D, x: number, base: number, winter: boolean): void {
    pxRect(ctx, x - 5, base - 6, 10, 6, winter ? '#8A98A2' : '#5A4632');
    pxRect(ctx, x - 5, base - 7, 10, 2, winter ? '#B6C6D2' : '#7A6448');
    ctx.fillStyle = winter ? '#E8F1F6' : '#C8B08A';
    ctx.fillRect(x - 2, base - 7, 4, 1);
  }

  // ────────────────────────────── 建筑 ──────────────────────────────
  // ────────────────────────────── v0.3 灵脉 / 栖息地 / 弩车 / 掉落 ──────────────────────────────
  private drawVeins(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    const t = world.elapsed;
    for (const vein of world.spiritVeins) {
      const x = this.sx(vein.x, camera);
      if (!this.visible(x, 90)) continue;
      const active = vein.state === 'active';
      const building = vein.state === 'building';
      const corrupted = vein.state === 'corrupted';
      const color = corrupted ? '#8B3FA8' : active ? '#7CE8D8' : '#5FA8A3';
      const pulse = 0.55 + Math.sin(vein.pulse) * 0.2;

      // 地面灵纹
      ctx.save();
      ctx.translate(x, base - 1);
      ctx.scale(1, 0.3);
      ctx.strokeStyle = corrupted
        ? `rgba(122,59,143,${0.25 + pulse * 0.2})`
        : `rgba(124,232,216,${corrupted ? 0.15 : pulse * 0.5})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, active ? 36 : 28, 0, Math.PI * 2);
      ctx.stroke();
      if (active) {
        ctx.rotate(t * 0.4);
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, 27, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI / 4) * i;
          ctx.fillStyle = `rgba(168,230,207,${0.5 + pulse * 0.3})`;
          ctx.fillRect(Math.cos(a) * 36 - 1, Math.sin(a) * 36 - 1, 2, 2);
        }
      }
      ctx.restore();

      // 石柱与灵石
      if (corrupted) {
        pxRect(ctx, x - 4, base - 26, 8, 26, '#2B1438');
        pxRect(ctx, x - 6, base - 30, 4, 8, '#3C1642');
        pxRect(ctx, x + 3, base - 22, 3, 6, '#3C1642');
        ctx.fillStyle = `rgba(255,42,75,${0.4 + pulse * 0.35})`;
        ctx.fillRect(x - 2, base - 22, 2, 2);
        ctx.fillRect(x + 2, base - 18, 2, 2);
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = `rgba(90,30,90,${0.12 + Math.sin(t * 2 + i) * 0.06})`;
          ctx.fillRect(x - 14 + i * 10, base - 34 - i * 4 + Math.sin(t + i) * 2, 6, 2);
        }
      } else {
        pxRect(ctx, x - 5, base - 28, 10, 28, active ? '#3E6B7A' : '#46606A');
        pxRect(ctx, x - 7, base - 31, 14, 4, active ? '#5FA8A3' : '#4C6C74');
        const cy = base - (active ? 38 + Math.sin(t * 2.2) * 2 : 34);
        const glow = ctx.createRadialGradient(x, cy, 1, x, cy, active ? 26 : 12);
        glow.addColorStop(0, active ? 'rgba(124,232,216,0.55)' : 'rgba(95,168,163,0.22)');
        glow.addColorStop(1, 'rgba(124,232,216,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - 28, cy - 28, 56, 56);
        ctx.fillStyle = active ? '#A8F0E4' : '#7FBDB8';
        ctx.beginPath();
        ctx.moveTo(x, cy - 6);
        ctx.lineTo(x + 4, cy);
        ctx.lineTo(x, cy + 6);
        ctx.lineTo(x - 4, cy);
        ctx.closePath();
        ctx.fill();
        if (active) {
          const beam = ctx.createLinearGradient(0, cy - 130, 0, cy);
          beam.addColorStop(0, 'rgba(124,232,216,0)');
          beam.addColorStop(1, `rgba(124,232,216,${0.1 + pulse * 0.08})`);
          ctx.fillStyle = beam;
          ctx.fillRect(x - 10, cy - 130, 20, 130);
        }
      }

      // 施工脚手架与进度
      if (building) {
        ctx.fillStyle = '#8C6239';
        ctx.fillRect(x - 16, base - 24, 3, 24);
        ctx.fillRect(x + 13, base - 24, 3, 24);
        ctx.fillRect(x - 16, base - 20, 32, 2);
        ctx.fillRect(x - 16, base - 10, 32, 2);
        const ratio =
          vein.buildTotal > 0 ? Math.max(0, Math.min(1, 1 - vein.buildProgress / vein.buildTotal)) : 0;
        pxRect(ctx, x - 16, base - 40, 32, 4, 'rgba(10,14,20,0.65)');
        ctx.fillStyle = '#7CE8D8';
        ctx.fillRect(x - 15, base - 39, Math.round(30 * ratio), 2);
      }
    }
  }

  private drawHabitatHuts(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    const t = world.elapsed;
    for (const habitat of world.habitats) {
      if (!habitat.discovered) continue;
      const x = this.sx(habitat.x, camera);
      if (!this.visible(x, 60)) continue;
      const spec = MOUNTS[habitat.mountType];
      const tint = habitat.mountType === 'lion' ? '#FF8C42' : habitat.mountType === 'turtle' ? '#7CE8D8' : '#A8E6CF';
      // 巢穴 / 灵泉
      pxRect(ctx, x - 14, base - 6, 28, 6, '#3A2A2A');
      pxRect(ctx, x - 10, base - 9, 20, 4, '#4A3A32');
      const glow = ctx.createRadialGradient(x, base - 14, 1, x, base - 14, 26);
      glow.addColorStop(0, habitat.mountType === 'turtle' ? 'rgba(124,232,216,0.2)' : 'rgba(244,211,94,0.18)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 28, base - 42, 56, 42);
      // 灵兽剪影
      ctx.fillStyle = tint;
      if (habitat.mountType === 'turtle') {
        ctx.beginPath();
        ctx.ellipse(x, base - 12, 9, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        pxRect(ctx, x + 7, base - 14, 4, 3, tint);
      } else if (habitat.mountType === 'lion') {
        ctx.beginPath();
        ctx.ellipse(x, base - 13, 10, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#B23A2E';
        ctx.beginPath();
        ctx.arc(x - 8, base - 16, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        pxRect(ctx, x - 7, base - 15, 12, 5, tint);
        pxRect(ctx, x + 4, base - 19, 3, 5, tint);
        pxRect(ctx, x - 5, base - 10, 2, 4, '#6E8F7A');
        pxRect(ctx, x + 3, base - 10, 2, 4, '#6E8F7A');
      }
      // 契约未完成：灵髓标记
      if (!world.player.unlockedMounts.includes(habitat.mountType)) {
        ctx.fillStyle = `rgba(179,136,255,${0.55 + Math.sin(t * 3) * 0.2})`;
        ctx.beginPath();
        ctx.moveTo(x, base - 30);
        ctx.lineTo(x + 3, base - 26);
        ctx.lineTo(x, base - 22);
        ctx.lineTo(x - 3, base - 26);
        ctx.closePath();
        ctx.fill();
      }
      void spec;
    }

    // 隐士茅庐
    for (const hermit of world.hermits) {
      const x = this.sx(hermit.hutX, camera);
      if (!this.visible(x, 70)) continue;
      pxRect(ctx, x - 18, base - 24, 36, 24, '#5C4433');
      pxRect(ctx, x - 19, base - 25, 38, 3, '#3E2E24');
      ctx.fillStyle = '#8C6239';
      ctx.beginPath();
      ctx.moveTo(x - 24, base - 22);
      ctx.lineTo(x, base - 38);
      ctx.lineTo(x + 24, base - 22);
      ctx.closePath();
      ctx.fill();
      pxRect(ctx, x - 24, base - 23, 48, 2, '#C79352');
      pxRect(ctx, x - 5, base - 18, 10, 18, '#2B211B');
      pxRect(ctx, x - 3, base - 16, 6, 8, '#0F0C0A');
      // 炊烟
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = `rgba(200,190,180,${0.12 + Math.sin(t * 1.4 + i) * 0.05})`;
        ctx.fillRect(x + 4 + i * 3, base - 42 - i * 6 + Math.sin(t + i) * 2, 3, 3);
      }
      const info = HERMIT.kinds[hermit.kind];
      if (hermit.state === 'hut') {
        // 茅庐前打坐隐士
        pxRect(ctx, x - 2, base - 32, 5, 8, hermit.kind === 'array_master' ? '#6FA8A3' : '#C08B4A');
        pxRect(ctx, x - 3, base - 35, 7, 4, '#E8D8C0');
        pxRect(ctx, x - 3, base - 28, 12, 1, '#8C6239');
        ctx.fillStyle = 'rgba(233,196,106,0.4)';
        ctx.fillRect(x - 6, base - 24, 14, 1);
        void info;
      } else if (hermit.state === 'captured') {
        ctx.fillStyle = `rgba(122,59,143,${0.25 + Math.sin(t * 4) * 0.12})`;
        ctx.fillRect(x - 24, base - 40, 48, 38);
      }
    }
  }

  private drawSiegeUnits(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    for (const unit of world.siegeUnits) {
      if (unit.state === 'destroyed') continue;
      const x = this.sx(unit.x, camera);
      if (!this.visible(x, 50)) continue;
      const t = world.elapsed;
      const dir = unit.side;
      // 车轮
      ctx.fillStyle = '#3E2E24';
      ctx.beginPath();
      ctx.arc(x - 12, base - 5, 5, 0, Math.PI * 2);
      ctx.arc(x + 12, base - 5, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8C6239';
      ctx.fillRect(x - 13, base - 6, 2, 2);
      ctx.fillRect(x + 11, base - 6, 2, 2);
      // 车身
      pxRect(ctx, x - 18, base - 20, 36, 12, '#6B4A32');
      pxRect(ctx, x - 18, base - 21, 36, 3, '#A87B4C');
      pxRect(ctx, x - 14, base - 24, 10, 5, '#4A3324');
      // 弩臂
      ctx.save();
      ctx.translate(x, base - 24);
      ctx.rotate(dir * -0.18 + (unit.state === 'firing' ? dir * -0.12 : 0));
      pxRect(ctx, -16, -2, 32, 3, '#D9A441');
      pxRect(ctx, 8, -5, 10, 3, '#F4D35E');
      ctx.restore();
      // 已上弦重箭
      if (unit.fireCooldown > 0.5) {
        pxRect(ctx, x + dir * 10, base - 30, dir * 14, 2, '#E9C46A');
        pxRect(ctx, x + dir * 24, base - 31, dir * 4, 4, '#FFF6C4');
      } else {
        const flash = 0.5 + Math.sin(t * 18) * 0.3;
        ctx.fillStyle = `rgba(255,215,90,${flash})`;
        ctx.fillRect(x + dir * 20, base - 32, dir * 8, 3);
      }
      // 侧旗
      pxRect(ctx, x - 20, base - 36, 2, 16, '#3E2E24');
      ctx.fillStyle = unit.side < 0 ? '#5FA8A3' : '#E9C46A';
      ctx.fillRect(x - 18, base - 35, 10, 5);
      // 阵修推车
      for (let i = 0; i < Math.min(2, unit.crew); i++) {
        const dx = -dir * (30 + i * 8);
        pxRect(ctx, x + dx - 2, base - 18, 4, 12, '#D9822B');
        pxRect(ctx, x + dx - 2, base - 20, 4, 3, '#E8D8C0');
      }
      if (unit.state === 'pushing' && Math.random() < 0.3) {
        ctx.fillStyle = 'rgba(169,141,107,0.35)';
        ctx.fillRect(x - dir * 20, base - 4, 4, 2);
      }
    }
  }

  private drawPills(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    for (const pill of world.pills) {
      const x = this.sx(pill.x, camera);
      if (!this.visible(x, 20)) continue;
      const y = pill.settled ? base - 5 : pill.y;
      const bob = Math.sin(world.elapsed * 3 + pill.id) * 1.5;
      const glow = ctx.createRadialGradient(x, y - 2, 0, x, y - 2, 12);
      glow.addColorStop(0, 'rgba(255,184,107,0.5)');
      glow.addColorStop(1, 'rgba(255,184,107,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 12, y - 14, 24, 24);
      ctx.fillStyle = '#FFB86B';
      ctx.beginPath();
      ctx.arc(x, y - 2 + bob, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF0D0';
      ctx.fillRect(x - 1, y - 4 + bob, 2, 1);
    }
  }

  private drawMarrowDrops(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    for (const drop of world.marrowDrops) {
      if (drop.claimedBy !== null) continue;
      const x = this.sx(drop.x, camera);
      if (!this.visible(x, 20)) continue;
      const pulse = 0.6 + Math.sin(world.elapsed * 4 + drop.id) * 0.25;
      const glow = ctx.createRadialGradient(x, drop.y, 0, x, drop.y, 18);
      glow.addColorStop(0, `rgba(179,136,255,${pulse * 0.45})`);
      glow.addColorStop(1, 'rgba(179,136,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 18, drop.y - 18, 36, 36);
      ctx.fillStyle = '#B388FF';
      ctx.beginPath();
      ctx.moveTo(x, drop.y - 6);
      ctx.lineTo(x + 4, drop.y);
      ctx.lineTo(x, drop.y + 6);
      ctx.lineTo(x - 4, drop.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#EDE0FF';
      ctx.fillRect(x - 1, drop.y - 3, 2, 2);
    }
  }

  private drawHermits(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    for (const hermit of world.hermits) {
      if (hermit.state !== 'riding' && hermit.state !== 'wandering') continue;
      const x = this.sx(hermit.x, camera);
      if (!this.visible(x, 40)) continue;
      const y = hermit.state === 'riding' ? hermit.y : base - 2;
      const bob = Math.sin(world.elapsed * 3 + hermit.anim) * 1;
      const robe = hermit.kind === 'array_master' ? '#5FA8A3' : '#C08B4A';
      pxRect(ctx, x - 4, y - 18 + bob, 9, 14, robe);
      pxRect(ctx, x - 4, y - 18 + bob, 9, 2, lighten(robe, 0.2));
      pxRect(ctx, x - 3, y - 23 + bob, 7, 6, '#E8D8C0');
      pxRect(ctx, x - 4, y - 24 + bob, 9, 3, '#D8D2C4');
      // 长须 / 拂尘
      pxRect(ctx, x - 1, y - 18 + bob, 1, 4, '#F2EEE6');
      pxRect(ctx, x + 6, y - 16 + bob, 1, 12, '#8C6239');
      ctx.fillStyle = 'rgba(233,196,106,0.5)';
      ctx.fillRect(x + 6, y - 17 + bob, 3, 2);
      if (hermit.state === 'riding') {
        ctx.fillStyle = 'rgba(244,211,94,0.28)';
        ctx.fillRect(x - 6, y - 2, 14, 2);
      }
    }
  }

  // ────────────────────────────── 建筑 ──────────────────────────────
  private drawStructures(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    for (const s of world.structures) {
      const x = this.sx(s.x, camera);
      if (!this.visible(x, 120)) continue;
      if (this.drawStructureSprite(ctx, s, x, base, world)) continue;
      switch (s.kind) {
        case 'hall':
          this.drawHall(ctx, x, base, s, world);
          break;
        case 'wall':
          this.drawWall(ctx, x, base, s, world);
          break;
        case 'tower':
          this.drawTower(ctx, x, base, s, world);
          break;
        case 'farm':
          this.drawFarm(ctx, x, base, s, world);
          break;
        case 'shop':
          this.drawShop(ctx, x, base, s, world);
          break;
        case 'camp':
          this.drawCamp(ctx, x, base, s, world);
          break;
        case 'merchant':
          this.drawMerchant(ctx, x, base, s, world);
          break;
        case 'shrine':
          this.drawShrine(ctx, x, base, s, world);
          break;
        case 'chest':
          this.drawChest(ctx, x, base, s);
          break;
        case 'dock':
          this.drawDock(ctx, x, base, s, world);
          break;
        case 'portal':
          this.drawPortal(ctx, x, base, s, world);
          break;
        case 'cliff':
          this.drawCliff(ctx, x, base, s, world);
          break;
        case 'vault':
          this.drawVault(ctx, x, base, s, world);
          break;
        case 'stable':
          this.drawStable(ctx, x, base, s, world);
          break;
        case 'workshop':
          this.drawWorkshop(ctx, x, base, s, world);
          break;
        default:
          break;
      }
    }
    this.drawBoat(ctx, world, camera);
    this.drawBars(ctx, world, camera);
  }

  private roof(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    trim: string,
  ): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 4, y + h);
    ctx.lineTo(x - w / 2, y);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w / 2 + 4, y + h);
    ctx.closePath();
    ctx.fill();
    pxRect(ctx, x - w / 2 - 4, y + h - 1, w + 8, 2, trim);
    pxRect(ctx, x - w / 2, y, w, 1, lighten(color, 0.18));
  }

  /** 精灵表建筑渲染；返回 false 时交给程序化绘制 */
  private drawStructureSprite(
    ctx: CanvasRenderingContext2D,
    s: Structure,
    x: number,
    base: number,
    world: World,
  ): boolean {
    const t = world.elapsed;
    let drew = false;
    switch (s.kind) {
      case 'hall': {
        drew = this.drawSprite(ctx, 'bld_hall', Math.min(3, s.level), x, base);
        if (!drew) return false;
        if (world.hallLit && s.level === 0) this.drawFlame(ctx, x, base - 26, t, 1.25);
        if (s.level >= 3) {
          const pulse = 0.3 + Math.sin(t * 2) * 0.12;
          const glow = ctx.createRadialGradient(x, base - 40, 4, x, base - 40, 76);
          glow.addColorStop(0, `rgba(120,200,255,${pulse * 0.4})`);
          glow.addColorStop(1, 'rgba(120,200,255,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(x - 76, base - 116, 152, 146);
        }
        break;
      }
      case 'wall': {
        let frame = Math.min(3, s.level);
        if (s.level > 0 && s.hp > 0 && s.hp < s.maxHp * 0.4) frame = 4;
        drew = this.drawSprite(ctx, 'bld_wall', frame, x, base);
        if (!drew) return false;
        if (s.talisman) {
          const glow = 0.6 + Math.sin(t * 4) * 0.2;
          ctx.fillStyle = `rgba(255,215,90,${glow})`;
          ctx.fillRect(x - 3, base - 36, 6, 10);
          ctx.fillStyle = '#B8860B';
          ctx.fillRect(x - 2, base - 34, 4, 1);
          ctx.fillRect(x - 2, base - 31, 4, 1);
        } else if (s.level >= 2 && s.hp >= s.maxHp) {
          ctx.save();
          ctx.strokeStyle = `rgba(255,215,90,${0.3 + Math.sin(t * 2.2) * 0.12})`;
          ctx.setLineDash([2, 2]);
          ctx.strokeRect(x - 4.5, base - 37.5, 9, 12);
          ctx.restore();
        }
        if (
          world.boat.pushed &&
          !world.boat.atDock &&
          Math.abs(world.boat.x - s.x) < 90
        ) {
          ctx.fillStyle = 'rgba(8,10,14,0.82)';
          ctx.fillRect(x - 7, base - 26, 14, 26);
          ctx.fillStyle = 'rgba(244,211,94,0.35)';
          ctx.fillRect(x - 8, base - 28, 16, 2);
        }
        break;
      }
      case 'tower':
        drew = this.drawSprite(ctx, 'bld_tower', Math.min(3, s.level), x, base);
        if (drew && s.variant === 'thunder') {
          const t = world.elapsed;
          pxRect(ctx, x - 1, base - 68, 2, 12, '#9EC9E8');
          ctx.strokeStyle = `rgba(158,201,232,${0.5 + Math.sin(t * 8) * 0.3})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, base - 68);
          ctx.lineTo(x - 4, base - 74);
          ctx.lineTo(x + 3, base - 78);
          ctx.stroke();
          if (Math.floor(t * 6) % 5 === 0) {
            ctx.fillStyle = `rgba(207,232,255,${0.25 + Math.abs(Math.sin(t * 12)) * 0.25})`;
            ctx.fillRect(x - 10, base - 80, 20, 18);
          }
          ctx.fillStyle = '#7CE8D8';
          ctx.fillRect(x - 5, base - 28, 2, 2);
          ctx.fillRect(x + 3, base - 31, 2, 2);
        }
        break;
      case 'farm':
        drew = this.drawSprite(
          ctx,
          'bld_farm',
          world.time.season === 'winter' ? 3 : Math.min(2, s.level),
          x,
          base,
        );
        if (drew && s.variant === 'cauldron') {
          const t = world.elapsed;
          const glow = ctx.createRadialGradient(x, base - 22, 2, x, base - 22, 26);
          glow.addColorStop(0, `rgba(255,184,107,${0.25 + Math.sin(t * 3) * 0.08})`);
          glow.addColorStop(1, 'rgba(255,184,107,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(x - 26, base - 48, 52, 46);
          ctx.fillStyle = '#3E2E24';
          ctx.beginPath();
          ctx.ellipse(x, base - 18, 11, 7, 0, 0, Math.PI * 2);
          ctx.fill();
          pxRect(ctx, x - 9, base - 24, 18, 4, '#5C4433');
          pxRect(ctx, x - 12, base - 20, 3, 6, '#2B211B');
          pxRect(ctx, x + 9, base - 20, 3, 6, '#2B211B');
          ctx.fillStyle = `rgba(255,140,66,${0.5 + Math.sin(t * 9) * 0.25})`;
          ctx.fillRect(x - 5, base - 26, 10, 2);
        }
        break;
      case 'shop': {
        if (s.variant === 'danlu') {
          drew = this.drawSprite(ctx, 'bld_vagrant_camp', 0, x, base);
          if (!drew) return false;
          this.drawFlame(ctx, x, base - 8, world.elapsed, 0.9);
          break;
        }
        if (s.shop === 'bank') {
          drew = this.drawSprite(ctx, 'bld_merchant_hut', s.active ? 0 : 1, x, base);
          if (drew && !s.active) {
            ctx.fillStyle = 'rgba(14,18,24,0.35)';
            ctx.fillRect(x - 22, base - 34, 44, 34);
          }
          break;
        }
        const map: Record<string, number> = { sword: 0, hammer: 1, hoe: 2, knight: 3 };
        const idx = s.shop ? map[s.shop] : undefined;
        if (idx === undefined) return false;
        drew = this.drawSprite(ctx, 'bld_shop_tools', idx, x, base);
        if (drew && !s.active) {
          ctx.fillStyle = 'rgba(14,18,24,0.42)';
          ctx.fillRect(x - 18, base - 32, 36, 32);
        }
        break;
      }
      case 'camp':
        drew = this.drawSprite(ctx, 'bld_vagrant_camp', s.active ? 0 : 1, x, base);
        if (drew && s.warnTimer > 0) {
          ctx.fillStyle = `rgba(230,57,70,${0.3 + Math.abs(Math.sin(t * 10)) * 0.45})`;
          ctx.fillRect(x - 20, base - 30, 40, 3);
        }
        break;
      case 'merchant':
        drew = this.drawSprite(ctx, 'bld_merchant_hut', s.active ? 0 : 1, x, base);
        if (drew && s.warnTimer > 0) {
          ctx.fillStyle = `rgba(230,57,70,${0.3 + Math.abs(Math.sin(t * 10)) * 0.45})`;
          ctx.fillRect(x - 22, base - 32, 46, 2);
        }
        break;
      case 'shrine':
        drew = this.drawSprite(
          ctx,
          'bld_shrine_sword',
          s.active ? 1 + (Math.floor(t * 4) % 3) : 0,
          x,
          base,
        );
        if (drew && s.active) {
          const glow = ctx.createRadialGradient(x, base - 34, 2, x, base - 34, 30);
          glow.addColorStop(0, 'rgba(124,232,216,0.28)');
          glow.addColorStop(1, 'rgba(124,232,216,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(x - 32, base - 66, 64, 64);
        }
        break;
      case 'chest':
        drew = this.drawSprite(ctx, 'prop_chest', s.active ? 1 : 0, x, base);
        if (drew && s.variant === 'marrow') {
          const t = world.elapsed;
          const pulse = 0.45 + Math.sin(t * 3) * 0.2;
          const glow = ctx.createRadialGradient(x, base - 20, 1, x, base - 20, 24);
          glow.addColorStop(0, `rgba(179,136,255,${pulse * 0.5})`);
          glow.addColorStop(1, 'rgba(179,136,255,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(x - 24, base - 44, 48, 44);
          if (!s.active) {
            ctx.fillStyle = '#B388FF';
            ctx.beginPath();
            ctx.moveTo(x, base - 26);
            ctx.lineTo(x + 3, base - 22);
            ctx.lineTo(x, base - 18);
            ctx.lineTo(x - 3, base - 22);
            ctx.closePath();
            ctx.fill();
          }
        }
        break;
      case 'portal': {
        const open = world.time.phase === 'night';
        const frame = s.destroyed ? 6 : open ? 1 + (Math.floor(t * 5) % 4) : 0;
        drew = this.drawSprite(ctx, 'bld_portal_small', frame, x, base);
        if (drew && open && !s.destroyed) {
          const glow = ctx.createRadialGradient(x, base - 30, 4, x, base - 30, 38);
          glow.addColorStop(0, 'rgba(230,57,70,0.2)');
          glow.addColorStop(1, 'rgba(230,57,70,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(x - 38, base - 68, 76, 76);
        }
        if (drew && s.warnTimer > 0) {
          const jitter = Math.round((Math.random() - 0.5) * 3);
          const warnPulse = 0.45 + Math.abs(Math.sin(t * 12)) * 0.45;
          const wg = ctx.createRadialGradient(x + jitter, base - 30, 2, x + jitter, base - 30, 44);
          wg.addColorStop(0, `rgba(255,42,75,${warnPulse})`);
          wg.addColorStop(1, 'rgba(90,0,16,0)');
          ctx.fillStyle = wg;
          ctx.fillRect(x - 48, base - 78, 96, 84);
        }
        break;
      }
      case 'cliff': {
        const open = world.time.phase === 'night';
        drew = this.drawSprite(ctx, 'bld_portal_cliff', open ? 1 + (Math.floor(t * 3) % 4) : 0, x, base);
        break;
      }
      default:
        return false;
    }
    if (drew && s.buildTime > 0) this.drawScaffold(ctx, x, base, s, world);
    return drew;
  }

  private drawHall(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    const lvl = s.level;
    const lit = world.hallLit || lvl > 0;
    // 基座
    pxRect(ctx, x - 50, base - 9, 100, 9, '#46524E');
    pxRect(ctx, x - 50, base - 9, 100, 2, '#5C6B64');
    pxRect(ctx, x - 46, base - 7, 92, 7, '#39443F');

    if (lvl === 0) {
      // 熄灭的聚灵火坛
      pxRect(ctx, x - 30, base - 10, 60, 10, '#4A5550');
      pxRect(ctx, x - 30, base - 10, 60, 2, '#5E6A64');
      for (let i = 0; i < 7; i++) {
        const bx = x - 28 + i * 8;
        pxRect(ctx, bx, base - 8, 7, 8, i % 2 === 0 ? '#44504B' : '#3D4844');
      }
      // 两侧石柱与横梁
      pxRect(ctx, x - 26, base - 34, 5, 26, '#514B42');
      pxRect(ctx, x + 21, base - 34, 5, 26, '#514B42');
      pxRect(ctx, x - 26, base - 34, 2, 26, '#615A4E');
      pxRect(ctx, x + 24, base - 34, 2, 26, '#615A4E');
      pxRect(ctx, x - 30, base - 37, 60, 4, '#5B554A');
      pxRect(ctx, x - 30, base - 37, 60, 1, '#6E675A');
      // 火钵
      pxRect(ctx, x - 13, base - 27, 26, 15, '#3E4844');
      pxRect(ctx, x - 15, base - 29, 30, 3, '#55605B');
      pxRect(ctx, x - 11, base - 26, 22, 4, '#232725');
      pxRect(ctx, x - 9, base - 22, 18, 3, '#2E3431');
      if (lit) {
        this.drawFlame(ctx, x, base - 24, world.elapsed, 1.8);
        const glow = ctx.createRadialGradient(x, base - 26, 3, x, base - 26, 52);
        glow.addColorStop(0, 'rgba(255,180,80,0.24)');
        glow.addColorStop(1, 'rgba(255,180,80,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - 52, base - 78, 104, 78);
        for (let i = 0; i < 3; i++) {
          const ey = base - 20 - ((world.elapsed * 26 + i * 9) % 22);
          ctx.fillStyle = `rgba(255,190,90,${0.5 - i * 0.12})`;
          ctx.fillRect(x - 6 + i * 5, Math.round(ey), 1, 1);
        }
      } else {
        pxRect(ctx, x - 7, base - 24, 14, 2, '#1E2220');
        // 待点化提示：缓慢转动的引灵符环
        const pulse = 0.3 + Math.sin(world.elapsed * 2.2) * 0.14;
        ctx.strokeStyle = `rgba(124,232,216,${pulse})`;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.ellipse(x, base - 12, 24, 6, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = `rgba(124,232,216,${pulse + 0.15})`;
        ctx.fillRect(x - 2, base - 31, 4, 4);
        ctx.fillRect(x - 1, base - 33, 2, 2);
      }
      return;
    }

    const tiers = lvl === 3 ? 3 : lvl === 2 ? 2 : 1;
    const bodyW = 64 + lvl * 8;
    const bodyH = 30 + lvl * 8;
    // 墙体
    pxRect(ctx, x - bodyW / 2 - 4, base - bodyH - 8, bodyW + 8, bodyH, '#E6D8BC');
    pxRect(ctx, x - bodyW / 2 - 4, base - bodyH - 8, bodyW + 8, 3, '#F2E7CE');
    pxRect(ctx, x - bodyW / 2 - 4, base - bodyH - 8, bodyW + 8, 1, '#C9B99A');
    // 立柱
    for (let i = 0; i < 3; i++) {
      const px = x - bodyW / 2 + (bodyW / 2) * i;
      pxRect(ctx, px - 2, base - bodyH - 4, 4, bodyH - 4, '#8C4A3C');
      pxRect(ctx, px - 2, base - bodyH - 4, 1, bodyH - 4, '#A85E4A');
    }
    // 门
    pxRect(ctx, x - 7, base - 26, 14, 18, '#5B3A29');
    pxRect(ctx, x - 5, base - 24, 10, 16, '#3E2519');
    pxRect(ctx, x - 7, base - 26, 14, 1, '#C9A227');
    // 台阶
    pxRect(ctx, x - 16, base - 8, 32, 4, '#8C6239');
    pxRect(ctx, x - 12, base - 4, 24, 3, '#6B4A2E');
    // 窗与灯火
    if (lvl >= 2) {
      for (const dx of [-bodyW / 3, bodyW / 3]) {
        pxRect(ctx, x + dx - 5, base - bodyH + 1, 10, 10, '#2F3B3A');
        const glow = 0.55 + Math.sin(world.elapsed * 3 + dx) * 0.2;
        ctx.fillStyle = `rgba(255,190,90,${glow})`;
        ctx.fillRect(x + dx - 4, base - bodyH + 2, 8, 8);
        pxRect(ctx, x + dx - 1, base - bodyH + 2, 2, 8, '#6B4A2E');
      }
    }
    // 檐下灯笼
    for (const dir of [-1, 1]) {
      const lx = x + dir * (bodyW / 2 + 2);
      const ly = base - bodyH - 12;
      pxRect(ctx, lx, ly, 1, 5, '#3A2A1E');
      const glow = 0.6 + Math.sin(world.elapsed * 2.4 + dir) * 0.2;
      ctx.fillStyle = `rgba(255,170,70,${glow})`;
      ctx.fillRect(lx - 2, ly + 4, 5, 5);
    }

    for (let t = 0; t < tiers; t++) {
      const ry = base - bodyH - 10 - t * 14;
      const rw = bodyW + 30 - t * 16;
      this.roof(ctx, x, ry - 8, rw, 11, lvl >= 3 ? '#3B4A5A' : '#2F4858', '#C9A227');
      if (t > 0) {
        pxRect(ctx, x - rw / 2 + 8, ry + 2, rw - 16, 8, '#D9CBB0');
        pxRect(ctx, x - rw / 2 + 8, ry + 2, rw - 16, 1, '#C9B99A');
      }
    }
    // 飞檐翘角
    for (const dir of [-1, 1]) {
      const ex = x + dir * (bodyW / 2 + 17);
      const ey = base - bodyH - 18;
      ctx.fillStyle = '#C9A227';
      ctx.fillRect(ex - 1, ey, 3, 2);
      ctx.fillRect(ex + dir * 2, ey - 2, 2, 4);
      ctx.fillRect(ex + dir * 4, ey - 3, 1, 2);
    }
    // 匾额
    pxRect(ctx, x - 13, base - bodyH + 2, 26, 8, lvl >= 3 ? '#2F3B4A' : '#6B3A2A');
    pxRect(ctx, x - 11, base - bodyH + 3, 22, 6, '#C9A227');
    pxRect(ctx, x - 11, base - bodyH + 3, 22, 1, '#F4D35E');

    // 升级光环
    if (lvl >= 3) {
      const pulse = 0.35 + Math.sin(world.elapsed * 2) * 0.15;
      ctx.strokeStyle = `rgba(120,200,255,${pulse})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, base - 4, 58, 13, 0, 0, Math.PI * 2);
      ctx.stroke();
      const glow = ctx.createRadialGradient(x, base - 40, 4, x, base - 40, 78);
      glow.addColorStop(0, 'rgba(120,200,255,0.14)');
      glow.addColorStop(1, 'rgba(120,200,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 78, base - 118, 156, 148);
    }
    if (s.buildTime > 0) this.drawScaffold(ctx, x, base, s, world);
  }

  private drawFlame(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, scale: number): void {
    const flick = Math.sin(t * 9) * 1.2 + Math.sin(t * 13.7) * 0.7;
    ctx.fillStyle = 'rgba(255,150,60,0.22)';
    ctx.beginPath();
    ctx.arc(x, y - 4, 14 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FF8C3A';
    ctx.beginPath();
    ctx.moveTo(x, y - 14 * scale + flick);
    ctx.lineTo(x - 4 * scale, y - 2);
    ctx.lineTo(x + 4 * scale, y - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFD166';
    ctx.beginPath();
    ctx.moveTo(x, y - 9 * scale + flick * 0.6);
    ctx.lineTo(x - 2, y - 2);
    ctx.lineTo(x + 2, y - 2);
    ctx.closePath();
    ctx.fill();
  }

  private drawWall(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    const lvl = s.level;
    if (lvl === 0) {
      ctx.fillStyle = '#5A4A38';
      ctx.beginPath();
      ctx.ellipse(x, base - 2, 12, 6, 0, 0, Math.PI);
      ctx.fill();
      pxRect(ctx, x - 10, base - 5, 20, 4, '#4A3B2C');
      pxRect(ctx, x - 4, base - 8, 4, 3, '#6B5B45');
      pxRect(ctx, x + 3, base - 7, 3, 2, '#6B5B45');
      return;
    }
    const hpRatio = s.maxHp > 0 ? s.hp / s.maxHp : 1;
    const dmg = hpRatio < 0.99;

    if (lvl === 1) {
      pxRect(ctx, x - 11, base - 34, 22, 34, '#8C6239');
      for (let i = 0; i < 4; i++) {
        const px = x - 10 + i * 6;
        pxRect(ctx, px, base - 38, 4, 38, i % 2 === 0 ? '#A47148' : '#8C5B32');
        ctx.fillStyle = '#C89B6A';
        ctx.beginPath();
        ctx.moveTo(px - 1, base - 38);
        ctx.lineTo(px + 2, base - 45);
        ctx.lineTo(px + 5, base - 38);
        ctx.closePath();
        ctx.fill();
        pxRect(ctx, px, base - 44, 4, 2, '#6B3A2A');
      }
      pxRect(ctx, x - 12, base - 30, 24, 3, '#6B3A2A');
    } else if (lvl === 2) {
      pxRect(ctx, x - 11, base - 42, 22, 42, '#64707A');
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 3; c++) {
          const off = r % 2 === 0 ? 0 : 3;
          pxRect(ctx, x - 11 + c * 8 + off, base - 42 + r * 7, 7, 6, (r + c) % 2 === 0 ? '#6C7A85' : '#5B6771');
        }
      }
      pxRect(ctx, x - 12, base - 44, 24, 3, '#7E8C96');
      pxRect(ctx, x - 12, base - 44, 24, 1, '#9AA8B2');
    } else {
      pxRect(ctx, x - 11, base - 48, 22, 48, '#3E4650');
      pxRect(ctx, x - 11, base - 48, 22, 3, '#59636E');
      for (let i = 0; i < 4; i++) {
        pxRect(ctx, x - 11, base - 42 + i * 12, 22, 1, '#2A3038');
      }
      for (const dx of [-7, 0, 7]) {
        pxRect(ctx, x + dx - 1, base - 40, 2, 2, '#C9A227');
        pxRect(ctx, x + dx - 1, base - 22, 2, 2, '#C9A227');
      }
      ctx.fillStyle = 'rgba(120,200,255,0.16)';
      ctx.fillRect(x - 11, base - 48, 22, 4);
    }

    if (dmg) {
      ctx.strokeStyle = 'rgba(20,16,12,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 6, base - 30);
      ctx.lineTo(x - 2, base - 24);
      ctx.lineTo(x - 5, base - 16);
      ctx.moveTo(x + 4, base - 36);
      ctx.lineTo(x + 1, base - 30);
      ctx.stroke();
    }

    if (s.talisman) {
      const glow = 0.55 + Math.sin(world.elapsed * 4) * 0.25;
      const aura = ctx.createRadialGradient(x, base - 30, 2, x, base - 30, 26);
      aura.addColorStop(0, `rgba(255,215,90,${0.22 + glow * 0.18})`);
      aura.addColorStop(1, 'rgba(255,215,90,0)');
      ctx.fillStyle = aura;
      ctx.fillRect(x - 28, base - 58, 56, 58);
      ctx.fillStyle = `rgba(255,215,90,${glow})`;
      ctx.fillRect(x - 3, base - 34, 6, 10);
      ctx.fillStyle = '#B8860B';
      ctx.fillRect(x - 2, base - 32, 4, 1);
      ctx.fillRect(x - 2, base - 29, 4, 1);
    } else if (lvl >= 2 && hpRatio >= 0.99) {
      // 满血符位：虚线空槽，提示可贴镇魔金符
      ctx.save();
      ctx.strokeStyle = `rgba(255,215,90,${0.3 + Math.sin(world.elapsed * 2.2) * 0.12})`;
      ctx.setLineDash([2, 2]);
      ctx.strokeRect(x - 4.5, base - 35.5, 9, 12);
      ctx.restore();
    }
    // 推舟经过时阵墙大门自动开启
    if (
      s.kind === 'wall' &&
      world.boat.pushed &&
      !world.boat.atDock &&
      Math.abs(world.boat.x - s.x) < 90
    ) {
      ctx.fillStyle = 'rgba(8,10,14,0.82)';
      ctx.fillRect(x - 7, base - 26, 14, 26);
      ctx.fillStyle = 'rgba(244,211,94,0.35)';
      ctx.fillRect(x - 8, base - 28, 16, 2);
    }
    if (s.buildTime > 0) {
      this.drawScaffold(ctx, x, base, s, world);
    }
  }

  private drawScaffold(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    const top = base - structureTop(s);
    ctx.strokeStyle = 'rgba(176,146,86,0.55)';
    ctx.lineWidth = 1;
    for (const dir of [-1, 1]) {
      const px = x + dir * 18;
      ctx.beginPath();
      ctx.moveTo(px, top + 12);
      ctx.lineTo(px, top - 7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px, top + 2);
      ctx.lineTo(x, top - 8);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x - 20, top - 4);
    ctx.lineTo(x + 20, top - 4);
    ctx.stroke();

    const p = s.buildTotal > 0 ? 1 - s.buildTime / s.buildTotal : 0;
    const by = top - 14;
    pxRect(ctx, x - 18, by, 36, 4, 'rgba(10,14,20,0.55)');
    pxRect(ctx, x - 17, by + 1, 34 * Math.max(0, Math.min(1, p)), 2, '#F4D35E');
    // 工尘
    for (let i = 0; i < 3; i++) {
      const px = x - 14 + ((world.elapsed * 18 + i * 16) % 34);
      const py = top + 6 - ((world.elapsed * 9 + i * 7) % 14);
      ctx.fillStyle = `rgba(220,210,180,${0.35 - i * 0.08})`;
      ctx.fillRect(Math.round(px), Math.round(py), 1, 1);
    }
  }

  private drawTower(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    const lvl = s.level;
    if (lvl === 0) {
      pxRect(ctx, x - 10, base - 6, 20, 6, '#5E6A70');
      pxRect(ctx, x - 6, base - 9, 12, 3, '#6C7880');
      return;
    }
    if (lvl === 1) {
      for (const dx of [-9, 9]) {
        pxRect(ctx, x + dx - 2, base - 44, 4, 44, '#7A5B3A');
      }
      pxRect(ctx, x - 13, base - 46, 26, 4, '#A47148');
      pxRect(ctx, x - 13, base - 46, 26, 1, '#C89B6A');
      for (let i = 0; i < 4; i++) pxRect(ctx, x - 12 + i * 7, base - 42, 2, 8, '#8C6239');
      pxRect(ctx, x - 12, base - 36, 24, 2, '#8C6239');
      pxRect(ctx, x - 1, base - 36, 2, 36, '#7A5B3A');
      for (let i = 0; i < 5; i++) pxRect(ctx, x - 4, base - 32 + i * 6, 8, 2, '#8C6239');
    } else if (lvl === 2) {
      pxRect(ctx, x - 11, base - 48, 22, 48, '#64707A');
      for (let r = 0; r < 7; r++) pxRect(ctx, x - 11, base - 48 + r * 7, 22, 1, '#4E5A64');
      pxRect(ctx, x - 14, base - 52, 28, 4, '#7E8C96');
      for (let i = 0; i < 3; i++) pxRect(ctx, x - 12 + i * 9, base - 56, 6, 4, '#6C7A85');
      pxRect(ctx, x - 2, base - 40, 4, 40, '#3E4650');
    } else {
      pxRect(ctx, x - 12, base - 46, 24, 46, '#4B5560');
      for (let r = 0; r < 6; r++) pxRect(ctx, x - 12, base - 46 + r * 8, 24, 1, '#333B44');
      this.roof(ctx, x, base - 66, 26, 10, '#2F4858', '#C9A227');
      this.roof(ctx, x, base - 56, 30, 8, '#3B5568', '#C9A227');
      pxRect(ctx, x - 15, base - 46, 30, 3, '#C9A227');
      // 屋顶防蝠符光
      ctx.fillStyle = `rgba(124,232,216,${0.35 + Math.sin(world.elapsed * 2.4) * 0.15})`;
      ctx.fillRect(x - 3, base - 62, 6, 2);
    }
    if (s.buildTime > 0) this.drawScaffold(ctx, x, base, s, world);
  }

  private drawFarm(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    const lvl = s.level;
    const winter = world.time.season === 'winter';
    // 灵泉
    const spring = ctx.createLinearGradient(x - 26, base - 6, x + 26, base - 1);
    spring.addColorStop(0, '#5FB0A8');
    spring.addColorStop(1, '#3D7F80');
    ctx.fillStyle = winter ? '#A8C4D4' : spring;
    ctx.beginPath();
    ctx.ellipse(x - 2, base - 3, 26, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    if (lvl === 0) {
      for (let i = 0; i < 3; i++) {
        pxRect(ctx, x - 18 + i * 13, base - 6, 10, 2, '#7C8A6A');
      }
      return;
    }
    const plots = lvl === 1 ? 4 : 6;
    const pw = 6;
    for (let i = 0; i < plots; i++) {
      const px = x - 20 + i * 7;
      pxRect(ctx, px, base - 8, pw, 5, winter ? '#C4D4E0' : '#6B4A2E');
      if (!winter) {
        ctx.fillStyle = i % 2 === 0 ? '#7BC96F' : '#5FA356';
        ctx.fillRect(px + 1, base - 11, 2, 4);
        ctx.fillRect(px + 3, base - 12, 2, 5);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillRect(px, base - 9, pw, 1);
      }
    }
    if (lvl === 1) {
      // 水车
      const cx = x + 26;
      const cy = base - 16;
      const a = world.elapsed * 1.2;
      ctx.strokeStyle = '#A47148';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const ang = a + (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang) * 8, cy + Math.sin(ang) * 8);
        ctx.stroke();
      }
      pxRect(ctx, cx - 1, cy - 10, 2, 20, '#8C6239');
    } else {
      // 聚灵药庐
      pxRect(ctx, x + 20, base - 28, 24, 20, '#E6D8BC');
      this.roof(ctx, x + 32, base - 34, 24, 8, '#2F4858', '#C9A227');
      pxRect(ctx, x + 28, base - 18, 8, 10, '#5B3A29');
      const glow = 0.4 + Math.sin(world.elapsed * 2.5) * 0.2;
      ctx.fillStyle = `rgba(255,190,90,${glow})`;
      ctx.fillRect(x + 22, base - 24, 4, 4);
    }
    if (s.buildTime > 0) this.drawScaffold(ctx, x, base, s, world);
  }

  private drawShop(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    if (s.variant === 'banner') {
      this.drawBanner(ctx, x, base, s, world);
      return;
    }
    const active = s.active;
    const dim = (c: string) => (active ? c : mix(c, '#3A4048', 0.55));
    const isBank = s.shop === 'bank';
    const isDanlu = s.variant === 'danlu';
    const w = isBank ? 34 : 30;
    const h = isDanlu ? 20 : 24;
    pxRect(ctx, x - w / 2, base - h, w, h, dim('#B08D62'));
    pxRect(ctx, x - w / 2, base - h, w, 3, dim('#C9A87C'));
    pxRect(ctx, x - w / 2 - 3, base - h - 6, w + 6, 7, dim('#7A5B3A'));
    pxRect(ctx, x - w / 2 - 3, base - h - 6, w + 6, 2, dim('#96714A'));
    const accent = isBank
      ? '#5FA8A3'
      : isDanlu
        ? '#8C6BA8'
        : s.shop === 'sword'
          ? '#4A7A9E'
          : s.shop === 'hammer'
            ? '#C9852B'
            : s.shop === 'hoe'
              ? '#5E8B4E'
              : s.shop === 'knight'
                ? '#9E4A4A'
                : '#8C6239';
    pxRect(ctx, x - w / 2 - 3, base - h - 6, w + 6, 2, dim(accent));
    pxRect(ctx, x - 4, base - 14, 8, 14, dim('#5B3A29'));

    // 招牌图案
    if (isBank) {
      ctx.fillStyle = dim('#FFD700');
      ctx.fillRect(x - 6, base - h + 6, 12, 2);
      ctx.fillRect(x - 4, base - h + 3, 3, 3);
      ctx.fillRect(x + 1, base - h + 3, 3, 3);
      ctx.fillRect(x - 3, base - h + 8, 6, 2);
    } else if (isDanlu) {
      // 炼丹炉
      pxRect(ctx, x - 7, base - 14, 14, 8, dim('#5A5F63'));
      pxRect(ctx, x - 9, base - 16, 18, 3, dim('#787F84'));
      if (active) this.drawFlame(ctx, x, base - 10, world.elapsed, 0.7);
      ctx.fillStyle = dim('#B5838D');
      ctx.fillRect(x - 2, base - 18, 4, 3);
    } else {
      const icon = s.tool ?? 'sword';
      ctx.save();
      ctx.translate(x, base - h + 8);
      ctx.fillStyle = dim('#F4D35E');
      if (icon === 'sword') {
        pxRect(ctx, -1, -6, 2, 10, dim('#A8E6CF'));
        pxRect(ctx, -3, 4, 6, 2, dim('#C9A227'));
        pxRect(ctx, -1, 6, 2, 3, dim('#8C6239'));
      } else if (icon === 'hammer') {
        pxRect(ctx, -5, -6, 10, 4, dim('#9CA3AF'));
        pxRect(ctx, -1, -2, 2, 10, dim('#8C6239'));
      } else if (icon === 'hoe') {
        pxRect(ctx, -1, -6, 2, 10, dim('#8C6239'));
        pxRect(ctx, -5, 4, 8, 2, dim('#9CA3AF'));
      } else {
        pxRect(ctx, -4, -6, 8, 10, dim('#E9C46A'));
        pxRect(ctx, -2, -4, 4, 6, dim('#C9A227'));
      }
      ctx.restore();
    }
    if (!active) {
      ctx.fillStyle = 'rgba(14,18,24,0.35)';
      ctx.fillRect(x - w / 2 - 3, base - h - 6, w + 6, h + 6);
    }
  }

  private drawBanner(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    pxRect(ctx, x, base - 40, 2, 40, '#8C6239');
    const wave = Math.sin(world.elapsed * 2.2 + x * 0.02) * 2;
    ctx.fillStyle = '#8C2B2B';
    ctx.beginPath();
    ctx.moveTo(x + 2, base - 40);
    ctx.lineTo(x + 20 + wave, base - 36);
    ctx.lineTo(x + 20 + wave, base - 24);
    ctx.lineTo(x + 2, base - 28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#F4D35E';
    ctx.fillRect(x + 8, base - 34, 6, 1);
    ctx.fillRect(x + 8, base - 31, 6, 1);
    ctx.fillRect(x + 9, base - 33, 1, 3);
    pxRect(ctx, x - 3, base - 3, 8, 3, '#5A4632');
  }

  private drawCamp(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    const ruined = !s.active;
    pxRect(ctx, x - 22, base - 4, 44, 4, '#5A4A38');
    if (ruined) {
      pxRect(ctx, x - 18, base - 10, 12, 7, '#6B5B45');
      pxRect(ctx, x + 2, base - 14, 16, 11, '#594A38');
      pxRect(ctx, x - 10, base - 22, 4, 14, '#4A3B2C');
      ctx.fillStyle = 'rgba(40,40,40,0.4)';
      ctx.beginPath();
      ctx.arc(x + 4, base - 22, 10, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    // 破庙
    pxRect(ctx, x - 20, base - 20, 40, 17, '#7F5539');
    pxRect(ctx, x - 20, base - 20, 40, 3, '#946A4A');
    this.roof(ctx, x, base - 27, 44, 8, '#4A3B3B', '#6B5B45');
    pxRect(ctx, x - 6, base - 14, 12, 11, '#3A2A1E');
    // 篝火
    this.drawFlame(ctx, x + 14, base - 6, world.elapsed, 0.8);
    // 屋檐破损
    ctx.fillStyle = '#2F2520';
    ctx.fillRect(x - 18, base - 22, 5, 3);
    if (s.warnTimer > 0) {
      // 护庙古树警示：屋顶红光闪烁 + 熄火烟雾
      const blink = 0.35 + Math.abs(Math.sin(world.elapsed * 10)) * 0.5;
      ctx.fillStyle = `rgba(230,57,70,${blink})`;
      ctx.fillRect(x - 20, base - 29, 40, 3);
      ctx.fillStyle = 'rgba(70,60,55,0.45)';
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(x + 10 + Math.sin(world.elapsed * 2 + i) * 3, base - 16 - i * 5, 2, 4);
      }
    }
  }

  private drawMerchant(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    if (!s.active) {
      pxRect(ctx, x - 20, base - 12, 40, 12, '#594A38');
      pxRect(ctx, x - 12, base - 20, 8, 8, '#4A3B2C');
      return;
    }
    pxRect(ctx, x - 20, base - 22, 40, 20, '#9C6644');
    pxRect(ctx, x - 20, base - 22, 40, 3, '#B07D4F');
    this.roof(ctx, x, base - 30, 46, 9, '#5A4632', '#8C6239');
    pxRect(ctx, x - 5, base - 13, 10, 11, '#3E2519');
    // 灯笼
    const glow = 0.5 + Math.sin(world.elapsed * 2.6) * 0.25;
    ctx.fillStyle = `rgba(255,170,70,${glow})`;
    ctx.fillRect(x + 15, base - 16, 4, 5);
    pxRect(ctx, x + 15, base - 19, 1, 3, '#3A2A1E');
    // 小旗
    pxRect(ctx, x - 24, base - 34, 1, 34, '#6B4A2E');
    ctx.fillStyle = '#C9A227';
    ctx.fillRect(x - 23, base - 34, 7, 4);
    if (s.warnTimer > 0) {
      const blink = 0.3 + Math.abs(Math.sin(world.elapsed * 10)) * 0.45;
      ctx.fillStyle = `rgba(230,57,70,${blink})`;
      ctx.fillRect(x - 22, base - 32, 46, 2);
    }
  }

  private drawShrine(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    pxRect(ctx, x - 12, base - 8, 24, 8, '#4A5D5E');
    pxRect(ctx, x - 8, base - 48, 16, 42, '#5E8B7E');
    pxRect(ctx, x - 8, base - 48, 16, 3, '#7AA99C');
    pxRect(ctx, x - 4, base - 40, 8, 26, '#4A6E64');
    const active = s.active;
    if (active) {
      const pulse = 0.55 + Math.sin(world.elapsed * 3) * 0.25;
      ctx.fillStyle = `rgba(160,240,220,${pulse})`;
      ctx.fillRect(x - 2, base - 38, 4, 3);
      ctx.fillRect(x - 2, base - 32, 4, 3);
      ctx.fillRect(x - 3, base - 26, 6, 2);
      const glow = ctx.createRadialGradient(x, base - 34, 2, x, base - 34, 30);
      glow.addColorStop(0, 'rgba(124,232,216,0.28)');
      glow.addColorStop(1, 'rgba(124,232,216,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 32, base - 66, 64, 64);
    } else {
      ctx.fillStyle = 'rgba(30,40,40,0.5)';
      ctx.fillRect(x - 2, base - 38, 4, 3);
      ctx.fillRect(x - 2, base - 32, 4, 3);
    }
    // 剑痕
    ctx.strokeStyle = 'rgba(200,220,210,0.25)';
    ctx.beginPath();
    ctx.moveTo(x + 4, base - 44);
    ctx.lineTo(x + 1, base - 20);
    ctx.stroke();
  }

  private drawChest(ctx: CanvasRenderingContext2D, x: number, base: number, s: Structure): void {
    pxRect(ctx, x - 9, base - 10, 18, 10, '#8C6239');
    pxRect(ctx, x - 9, base - 10, 18, 2, '#A47148');
    if (s.active) {
      ctx.fillStyle = '#3A2A1E';
      ctx.fillRect(x - 8, base - 14, 16, 4);
      pxRect(ctx, x - 9, base - 17, 18, 3, '#6B4A2E');
      ctx.fillStyle = '#FFD700';
      ctx.fillRect(x - 4, base - 12, 2, 2);
      ctx.fillRect(x + 2, base - 11, 2, 2);
    } else {
      pxRect(ctx, x - 9, base - 15, 18, 6, '#A47148');
      pxRect(ctx, x - 9, base - 15, 18, 2, '#C89B6A');
      pxRect(ctx, x - 2, base - 12, 4, 4, '#C9A227');
    }
  }

  private drawDock(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    // 栈桥
    pxRect(ctx, x - 26, base - 8, 54, 5, '#8C6239');
    for (let i = 0; i < 4; i++) pxRect(ctx, x - 22 + i * 14, base - 8, 3, 12, '#6B4A2E');
    // 引魂灵灯塔
    const lx = x + 22;
    pxRect(ctx, lx - 9, base - 60, 18, 52, '#E6D8BC');
    pxRect(ctx, lx - 9, base - 60, 18, 3, '#F2E7CE');
    for (let i = 0; i < 3; i++) pxRect(ctx, lx - 9, base - 48 + i * 12, 18, 2, '#C9A227');
    this.roof(ctx, lx, base - 70, 24, 10, '#3B4A5A', '#C9A227');
    pxRect(ctx, lx - 4, base - 55, 8, 8, '#2F3B3A');
    const night = world.time.light < 0.5;
    const glow = night ? 0.85 : 0.4;
    ctx.fillStyle = `rgba(255,214,120,${glow})`;
    ctx.fillRect(lx - 3, base - 53, 6, 5);
    if (night) {
      const beam = ctx.createLinearGradient(lx, base - 52, lx + 90, base - 70);
      beam.addColorStop(0, 'rgba(255,220,140,0.16)');
      beam.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(lx, base - 54);
      ctx.lineTo(lx + 100, base - 80);
      ctx.lineTo(lx + 100, base - 44);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawVault(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    const t = world.elapsed;
    // 石基与玉顶
    pxRect(ctx, x - 17, base - 30, 34, 30, '#4A4E57');
    pxRect(ctx, x - 19, base - 32, 38, 4, '#6C757D');
    pxRect(ctx, x - 14, base - 22, 28, 14, '#2F3B3A');
    this.roof(ctx, x, base - 40, 30, 10, '#3E6B7A', '#C9A227');
    pxRect(ctx, x - 2, base - 36, 4, 4, '#C9A227');
    // 朱门与灵髓徽记
    pxRect(ctx, x - 6, base - 20, 12, 20, '#5C2E3A');
    pxRect(ctx, x - 6, base - 20, 12, 2, '#C9A227');
    const hasMarrow = world.vault.marrow > 0;
    const pulse = 0.45 + Math.sin(t * 2.6) * 0.18;
    if (hasMarrow) {
      const glow = ctx.createRadialGradient(x, base - 14, 1, x, base - 14, 22);
      glow.addColorStop(0, `rgba(179,136,255,${pulse * 0.5})`);
      glow.addColorStop(1, 'rgba(179,136,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 22, base - 38, 44, 38);
    }
    ctx.fillStyle = hasMarrow ? '#B388FF' : '#6B5B7A';
    ctx.beginPath();
    ctx.moveTo(x, base - 18);
    ctx.lineTo(x + 3, base - 14);
    ctx.lineTo(x, base - 10);
    ctx.lineTo(x - 3, base - 14);
    ctx.closePath();
    ctx.fill();
    // 两侧灯笼
    pxRect(ctx, x - 21, base - 24, 2, 14, '#3E2E24');
    pxRect(ctx, x + 19, base - 24, 2, 14, '#3E2E24');
    ctx.fillStyle = `rgba(255,200,120,${0.5 + Math.sin(t * 3) * 0.15})`;
    ctx.fillRect(x - 24, base - 26, 8, 5);
    ctx.fillRect(x + 16, base - 26, 8, 5);
    if (!s.active) {
      ctx.fillStyle = 'rgba(14,18,24,0.45)';
      ctx.fillRect(x - 22, base - 42, 44, 42);
    }
    void s;
  }

  private drawStable(ctx: CanvasRenderingContext2D, x: number, base: number, s: Structure, world: World): void {
    const t = world.elapsed;
    // 灵兽栏：低矮围栏与挂牌，避免遮挡掌门与相邻工坊
    for (let i = -2; i <= 2; i++) {
      pxRect(ctx, x + i * 11 - 1, base - 13, 2, 13, '#6B4A32');
    }
    pxRect(ctx, x - 23, base - 11, 46, 2, '#A87B4C');
    pxRect(ctx, x - 23, base - 6, 46, 2, '#8C6239');
    // 左侧草料槽
    pxRect(ctx, x - 25, base - 5, 10, 4, '#4A3324');
    pxRect(ctx, x - 23, base - 6, 6, 2, '#A8C686');
    // 右侧木牌，绘当前坐骑灵纹
    pxRect(ctx, x + 18, base - 30, 2, 18, '#3E2E24');
    pxRect(ctx, x + 12, base - 31, 16, 10, '#E6D8BC');
    pxRect(ctx, x + 12, base - 31, 16, 2, '#C9A227');
    const spec = mountSpec(world.player.mountType);
    const tint = spec.id === 'lion' ? '#C9562F' : spec.id === 'turtle' ? '#4E8F8A' : '#5FA8A3';
    ctx.fillStyle = tint;
    if (spec.id === 'turtle') {
      ctx.beginPath();
      ctx.ellipse(x + 20, base - 24, 5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      pxRect(ctx, x + 15, base - 24, 8, 3, tint);
      pxRect(ctx, x + 21, base - 27, 2, 4, tint);
      pxRect(ctx, x + 15, base - 28, 3, 2, tint);
    }
    // 灵光 / 草屑
    if (!s.active) {
      ctx.fillStyle = 'rgba(14,18,24,0.35)';
      ctx.fillRect(x - 26, base - 14, 52, 14);
    } else if (Math.floor(t * 2) % 5 === 0) {
      ctx.fillStyle = 'rgba(168,230,207,0.35)';
      ctx.fillRect(x - 8 + Math.random() * 16, base - 16, 2, 2);
    }
  }

  private drawWorkshop(ctx: CanvasRenderingContext2D, x: number, base: number, s: Structure, world: World): void {
    const t = world.elapsed;
    pxRect(ctx, x - 20, base - 24, 40, 24, '#5C4433');
    this.roof(ctx, x, base - 36, 36, 10, '#3B4A5A', '#8C6239');
    pxRect(ctx, x - 15, base - 18, 30, 3, '#A87B4C');
    // 齿轮 / 弩机
    ctx.fillStyle = '#9CA3AF';
    ctx.beginPath();
    ctx.arc(x - 6, base - 10, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4A4E57';
    ctx.beginPath();
    ctx.arc(x - 6, base - 10, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x + 8, base - 12);
    ctx.rotate(Math.sin(t * 1.2) * 0.05);
    pxRect(ctx, -8, -2, 18, 3, '#D9A441');
    pxRect(ctx, 6, -4, 6, 3, '#F4D35E');
    ctx.restore();
    // 木料与铁砧
    pxRect(ctx, x - 18, base - 5, 14, 4, '#8C6239');
    pxRect(ctx, x + 6, base - 6, 4, 6, '#3E2E24');
    pxRect(ctx, x + 4, base - 8, 8, 2, '#6C757D');
    if (s.active) {
      ctx.fillStyle = `rgba(244,211,94,${0.25 + Math.sin(t * 2) * 0.08})`;
      ctx.fillRect(x - 18, base - 30, 36, 2);
    } else {
      ctx.fillStyle = 'rgba(14,18,24,0.5)';
      ctx.fillRect(x - 24, base - 38, 48, 38);
      ctx.fillStyle = 'rgba(200,200,200,0.4)';
      ctx.fillRect(x - 6, base - 26, 12, 2);
    }
  }

  private drawPortal(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    if (s.destroyed) {
      pxRect(ctx, x - 22, base - 6, 44, 6, '#2A2230');
      for (let i = 0; i < 6; i++) {
        const rx = x - 20 + i * 7;
        const rh = 4 + hash01(i * 3.1) * 12;
        pxRect(ctx, rx, base - rh, 6, rh, i % 2 === 0 ? '#3A3040' : '#2E2636');
      }
      ctx.fillStyle = 'rgba(120,60,90,0.25)';
      ctx.beginPath();
      ctx.arc(x, base - 8, 18, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const open = world.time.phase === 'night';
    const hpRatio = s.maxHp > 0 ? s.hp / s.maxHp : 1;
    const warned = s.warnTimer > 0;
    const jitter = warned ? Math.round((Math.random() - 0.5) * 3) : 0;
    const px = x + jitter;

    // 石门框
    pxRect(ctx, px - 20, base - 58, 40, 58, '#3B3340');
    pxRect(ctx, px - 20, base - 58, 40, 3, '#4A4050');
    pxRect(ctx, px - 12, base - 52, 24, 46, '#150C1C');
    for (let i = 0; i < 3; i++) {
      pxRect(ctx, px - 20 + i * 17, base - 58, 5, 58, '#463B4C');
    }
    if (warned) {
      const warnPulse = 0.45 + Math.abs(Math.sin(world.elapsed * 12)) * 0.45;
      const wg = ctx.createRadialGradient(px, base - 30, 2, px, base - 30, 44);
      wg.addColorStop(0, `rgba(255,42,75,${warnPulse})`);
      wg.addColorStop(1, 'rgba(90,0,16,0)');
      ctx.fillStyle = wg;
      ctx.fillRect(px - 48, base - 78, 96, 84);
      ctx.fillStyle = `rgba(255,80,100,${warnPulse})`;
      ctx.fillRect(px - 12, base - 52, 24, 46);
    }

    if (open) {
      const pulse = 0.5 + Math.sin(world.elapsed * 3.2) * 0.22;
      const g = ctx.createRadialGradient(x, base - 30, 2, x, base - 30, 32);
      g.addColorStop(0, `rgba(230,57,70,${0.35 * pulse + 0.18})`);
      g.addColorStop(1, 'rgba(90,10,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 34, base - 64, 68, 68);
      ctx.fillStyle = '#12070F';
      ctx.beginPath();
      ctx.ellipse(x, base - 30, 11, 21, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(230,57,70,${pulse})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, base - 30, 12, 22, 0, 0, Math.PI * 2);
      ctx.stroke();
      // 魔力旋流
      for (let i = 0; i < 4; i++) {
        const ang = world.elapsed * 1.8 + i * 1.57;
        ctx.fillStyle = 'rgba(230,57,70,0.5)';
        ctx.fillRect(x + Math.cos(ang) * 7, base - 30 + Math.sin(ang) * 12, 1, 1);
      }
    } else {
      ctx.fillStyle = '#241A2C';
      ctx.beginPath();
      ctx.ellipse(x, base - 30, 11, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,60,90,0.4)';
      ctx.beginPath();
      ctx.ellipse(x, base - 30, 12, 21, 0, 0, Math.PI * 2);
      ctx.stroke();
      // 闭合的「魔眼」竖缝
      ctx.fillStyle = 'rgba(180,40,60,0.55)';
      ctx.fillRect(x, base - 42, 1, 24);
    }
    if (hpRatio < 0.99) {
      ctx.strokeStyle = 'rgba(230,57,70,0.5)';
      ctx.beginPath();
      ctx.moveTo(x - 14, base - 50);
      ctx.lineTo(x - 6, base - 40);
      ctx.lineTo(x - 12, base - 28);
      ctx.stroke();
    }
  }

  private drawCliff(
    ctx: CanvasRenderingContext2D,
    x: number,
    base: number,
    s: Structure,
    world: World,
  ): void {
    // 崖体（贴图边缘）
    ctx.fillStyle = '#26202C';
    ctx.beginPath();
    ctx.moveTo(x - 60, base);
    ctx.lineTo(x - 54, base - 40);
    ctx.lineTo(x - 30, base - 70);
    ctx.lineTo(x + 14, base - 96);
    ctx.lineTo(x + 60, base - 90);
    ctx.lineTo(x + 70, base);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#332B3A';
    ctx.beginPath();
    ctx.moveTo(x - 40, base);
    ctx.lineTo(x - 30, base - 44);
    ctx.lineTo(x - 4, base - 62);
    ctx.lineTo(x + 26, base - 30);
    ctx.lineTo(x + 34, base);
    ctx.closePath();
    ctx.fill();
    // 魔窟洞口
    ctx.fillStyle = '#0A0509';
    ctx.beginPath();
    ctx.ellipse(x - 2, base - 22, 20, 26, 0, Math.PI, 0, true);
    ctx.fill();
    const open = world.time.phase === 'night';
    if (open) {
      const glow = ctx.createRadialGradient(x - 2, base - 20, 2, x - 2, base - 20, 36);
      glow.addColorStop(0, 'rgba(180,30,50,0.3)');
      glow.addColorStop(1, 'rgba(60,0,10,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 40, base - 60, 76, 60);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = 'rgba(230,57,70,0.5)';
        ctx.fillRect(x - 10 + Math.sin(world.elapsed * 2 + i) * 8, base - 30 + i * 8, 1, 1);
      }
    }
  }

  private drawBoat(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const b = world.boat;
    const x = this.sx(b.x, camera);
    if (!this.visible(x, 140)) return;
    const base = VIEW.groundY;
    const bob = Math.sin(world.elapsed * 1.6) * 1.2;
    const y = base - 2 + bob;

    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(x, base + 2, 36, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    const ratio = b.plankCoins / 20;
    const boatFrame = !b.keel ? 0 : !b.built ? (ratio < 0.34 ? 2 : ratio < 0.67 ? 3 : 4) : 5;
    if (this.drawSprite(ctx, 'bld_spirit_boat', boatFrame, x, base)) {
      if (b.activated) {
        const glow = 0.35 + Math.sin(world.elapsed * 5) * 0.22;
        const g = ctx.createRadialGradient(x, base - 26, 4, x, base - 26, 46);
        g.addColorStop(0, `rgba(124,232,216,${glow})`);
        g.addColorStop(1, 'rgba(124,232,216,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 48, base - 76, 96, 80);
      }
      if (b.buildTime > 0) {
        const p = b.buildTotal > 0 ? 1 - b.buildTime / b.buildTotal : 0;
        pxRect(ctx, x - 26, base - 58, 52, 4, 'rgba(10,14,20,0.55)');
        pxRect(ctx, x - 25, base - 57, 50 * Math.max(0, Math.min(1, p)), 2, '#F4D35E');
      }
      this.drawBoatFlags(ctx, x, base, world);
      return;
    }

    if (!b.keel) {
      // 残骸
      pxRect(ctx, x - 26, y - 8, 52, 7, '#5A4433');
      pxRect(ctx, x - 20, y - 13, 14, 5, '#6B5240');
      pxRect(ctx, x + 4, y - 16, 18, 5, '#4E3A2A');
      pxRect(ctx, x - 10, y - 17, 3, 9, '#3E2E20');
      ctx.strokeStyle = 'rgba(60,44,30,0.9)';
      ctx.beginPath();
      ctx.moveTo(x + 16, y - 12);
      ctx.lineTo(x + 22, y - 2);
      ctx.stroke();
      return;
    }

    // 船体
    ctx.fillStyle = '#B07D4F';
    ctx.beginPath();
    ctx.moveTo(x - 30, y - 12);
    ctx.lineTo(x + 30, y - 12);
    ctx.lineTo(x + 22, y);
    ctx.lineTo(x - 22, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8C6239';
    ctx.fillRect(x - 30, y - 12, 60, 2);
    ctx.fillRect(x - 26, y - 6, 52, 2);

    if (!b.built) {
      // 龙骨与半装配船板
      const p = Math.min(1, b.plankCoins / 20);
      for (let i = 0; i < 8; i++) {
        const rx = x - 26 + i * 7;
        const rh = 6 + p * 8;
        pxRect(ctx, rx, y - 12 - rh, 2, rh, '#A47148');
      }
      for (let i = 0; i < Math.floor(p * 10); i++) {
        pxRect(ctx, x - 26 + i * 5, y - 12 - Math.floor(p * 4), 5, 2, '#C89B6A');
      }
      pxRect(ctx, x - 2, y - 38, 3, 26, '#6B4A2E');
    } else {
      // 完整灵舟
      pxRect(ctx, x - 1, y - 58, 3, 46, '#6B4A2E');
      ctx.fillStyle = '#E8DCC0';
      ctx.beginPath();
      ctx.moveTo(x + 2, y - 56);
      ctx.lineTo(x + 26, y - 34);
      ctx.lineTo(x + 2, y - 16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#C9A227';
      ctx.fillRect(x + 2, y - 52, 3, 32);
      // 灵光
      if (b.activated) {
        const glow = 0.4 + Math.sin(world.elapsed * 5) * 0.3;
        ctx.fillStyle = `rgba(124,232,216,${glow})`;
        ctx.beginPath();
        ctx.arc(x, y - 30, 18, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#8C6239';
      ctx.fillRect(x - 30, y - 14, 60, 3);
      for (let i = 0; i < 5; i++) {
        pxRect(ctx, x - 24 + i * 11, y - 9, 8, 2, '#6B4A2E');
      }
    }
    if (b.buildTime > 0) {
      const p = b.buildTotal > 0 ? 1 - b.buildTime / b.buildTotal : 0;
      pxRect(ctx, x - 22, y - 66, 44, 3, 'rgba(10,14,20,0.5)');
      pxRect(ctx, x - 21, y - 65, 42 * Math.max(0, Math.min(1, p)), 1, '#F4D35E');
    }
    this.drawBoatFlags(ctx, x, base, world);
  }

  /** 完工后船头青云道旗与引路灯笼；推舟时激起水波 */
  private drawBoatFlags(ctx: CanvasRenderingContext2D, x: number, base: number, world: World): void {
    const b = world.boat;
    if (!b.built) return;
    const flagY = base - 62 + Math.sin(world.elapsed * 2) * 1.2;
    pxRect(ctx, x + 20, flagY, 1, 18, '#6B4A2E');
    const wave = Math.sin(world.elapsed * 4) * 2;
    ctx.fillStyle = '#3E8E7E';
    ctx.beginPath();
    ctx.moveTo(x + 21, flagY + 1);
    ctx.lineTo(x + 34 + wave, flagY + 4);
    ctx.lineTo(x + 21, flagY + 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#A8E6CF';
    ctx.fillRect(x + 23, flagY + 4, 4, 1);
    // 船头引路灯笼
    const lantern = 0.5 + Math.sin(world.elapsed * 3.2) * 0.25;
    const lg = ctx.createRadialGradient(x - 24, base - 24, 1, x - 24, base - 24, 16);
    lg.addColorStop(0, `rgba(255,200,110,${lantern})`);
    lg.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(x - 40, base - 40, 32, 32);
    ctx.fillStyle = '#FFD08A';
    ctx.fillRect(x - 25, base - 26, 3, 4);
    if (b.atDock) {
      for (let i = 0; i < 2; i++) {
        const rip = (world.elapsed * 18 + i * 14) % 28;
        ctx.strokeStyle = `rgba(200,235,235,${0.25 * (1 - rip / 28)})`;
        ctx.beginPath();
        ctx.ellipse(x, base + 2, 12 + rip, 2 + rip * 0.12, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  private drawBars(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    for (const s of world.structures) {
      if (s.kind !== 'wall' && s.kind !== 'portal') continue;
      if (s.level <= 0 || s.hp <= 0) continue;
      if (s.hp >= s.maxHp) continue;
      const x = this.sx(s.x, camera);
      if (!this.visible(x, 40)) continue;
      const y = base - (STRUCT_TOP[s.kind] ?? 40) - 8;
      const w = 20;
      pxRect(ctx, x - w / 2, y, w, 3, 'rgba(10,14,20,0.6)');
      const ratio = Math.max(0, s.hp / s.maxHp);
      ctx.fillStyle = ratio > 0.5 ? '#6FBF73' : ratio > 0.25 ? '#E9C46A' : '#E63946';
      ctx.fillRect(x - w / 2 + 1, y + 1, Math.round((w - 2) * ratio), 1);
    }
  }

  // ────────────────────────────── 单位 ──────────────────────────────
  private drawPlayer(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const p = world.player;
    const base = VIEW.groundY;
    const x = this.sx(p.x, camera);
    if (!this.visible(x, 60)) return;
    if (p.invuln > 0 && Math.floor(world.elapsed * 20) % 2 === 0) return;

    const moving = p.mount === 'walk' || p.mount === 'run';
    const cycle = Math.sin(world.elapsed * (p.mount === 'run' ? 16 : 9));
    const bob = moving ? Math.abs(cycle) * 1.5 : 0;

    // 座骑阴影
    ctx.fillStyle = 'rgba(8,12,20,0.25)';
    ctx.beginPath();
    ctx.ellipse(x, base - 1, p.mountType === 'turtle' ? 20 : 17, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // 疾驰残影
    if (p.mount === 'run') {
      for (let i = 1; i <= 3; i++) {
        ctx.fillStyle = `rgba(255,215,120,${0.12 / i})`;
        ctx.fillRect(x - p.facing * (14 + i * 7), base - 20 - i, 4, 3);
      }
    }

    const mountAnim =
      p.mount === 'run'
        ? 'run'
        : p.mount === 'walk'
          ? 'walk'
          : p.mount === 'graze'
            ? 'graze'
            : p.mount === 'tired'
              ? 'tired'
              : 'idle';
    let riderBase = base - 14;

    if (p.mountType === 'deer') {
      const horseFrame = this.animFrame(
        'spr_mount_horse',
        mountAnim,
        world.elapsed + p.anim * 0.1,
        p.mount === 'run' ? 14 : 8,
      );
      const drewHorse = this.drawSprite(ctx, 'spr_mount_horse', horseFrame, x, base, p.facing < 0);
      if (drewHorse) {
        // 青风灵鹿的鹿角与灵光
        const ax = x + p.facing * 8;
        pxLine(ctx, ax, base - 24, ax + p.facing * 4, base - 30, '#A8E6CF', 1);
        pxLine(ctx, ax + p.facing * 2, base - 27, ax - p.facing * 1, base - 30, '#A8E6CF', 1);
        pxLine(ctx, ax + p.facing * 4, base - 30, ax + p.facing * 6, base - 33, '#C8F7E6', 1);
        if (Math.floor(world.elapsed * 4) % 3 === 0) {
          ctx.fillStyle = 'rgba(168,230,207,0.35)';
          ctx.fillRect(x - 10 + Math.random() * 20, base - 8, 2, 2);
        }
      } else {
        this.drawDeerMount(ctx, world, x, base, bob, p.facing);
      }
      riderBase = base - 13;
    } else if (p.mountType === 'lion') {
      this.drawLionMount(ctx, world, x, base, bob, p.facing);
      riderBase = base - 19;
    } else {
      this.drawTurtleMount(ctx, world, x, base, bob, p.facing);
      riderBase = base - 14;
    }

    // 掌门骑乘
    const riderAnim = p.mount === 'idle' || p.mount === 'graze' ? 'idle' : 'ride';
    const riderFrame = this.animFrame(
      'spr_sovereign_yang',
      riderAnim,
      world.elapsed + p.anim * 0.1,
      p.mount === 'run' ? 12 : 6,
    );
    const drewRider = this.drawSprite(ctx, 'spr_sovereign_yang', riderFrame, x, riderBase, p.facing < 0);
    if (!drewRider) this.drawRiderFallback(ctx, world, x, riderBase);

    this.drawCrownOnPlayer(ctx, p, x, riderBase);
    this.drawPlayerAura(ctx, world, x, base, riderBase);
  }

  private drawDeerMount(
    ctx: CanvasRenderingContext2D,
    world: World,
    x: number,
    base: number,
    bob: number,
    facing: -1 | 1,
  ): void {
    const mountY = base - 14 - bob;
    ctx.fillStyle = '#4E8F8A';
    ctx.beginPath();
    ctx.ellipse(x - facing * 2, mountY, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3F7A76';
    const legPhase = Math.sin(world.elapsed * 14) * 3;
    for (const off of [-7, -2, 4, 9]) {
      ctx.fillRect(x + off, mountY + 4, 2, 8 + legPhase * (off % 2 === 0 ? 1 : -1));
    }
    pxRect(ctx, x + facing * 11, mountY - 7, 4, 9, '#4E8F8A');
    pxRect(ctx, x + facing * 13, mountY - 10, 6, 4, '#5FA8A3');
    pxRect(ctx, x + facing * 15, mountY - 12, 2, 2, '#A8E6CF');
    pxRect(ctx, x - facing * 15, mountY - 2, 3, 6, '#A8E6CF');
    // 鹿角
    pxLine(ctx, x + facing * 13, mountY - 10, x + facing * 16, mountY - 17, '#C8F7E6', 1);
    pxLine(ctx, x + facing * 15, mountY - 14, x + facing * 12, mountY - 16, '#C8F7E6', 1);
  }

  private drawLionMount(
    ctx: CanvasRenderingContext2D,
    world: World,
    x: number,
    base: number,
    bob: number,
    facing: -1 | 1,
  ): void {
    const mountY = base - 12 - bob;
    const run = world.player.mount === 'run';
    // 火焰灵气
    if (run) {
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = `rgba(255,140,66,${0.28 - i * 0.07})`;
        ctx.fillRect(x - facing * (18 + i * 7), mountY - 6 - i * 3 + Math.sin(world.elapsed * 12 + i) * 2, 5, 3);
      }
    }
    // 身躯
    ctx.fillStyle = '#C9562F';
    ctx.beginPath();
    ctx.ellipse(x - facing * 3, mountY + 1, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#E07A45';
    ctx.beginPath();
    ctx.ellipse(x - facing * 3, mountY - 1, 15, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // 四肢
    ctx.fillStyle = '#A94A2E';
    const legPhase = Math.sin(world.elapsed * 15) * 3;
    for (const off of [-10, -4, 5, 11]) {
      ctx.fillRect(x + off, mountY + 5, 2, 7 + legPhase * (off % 2 === 0 ? 1 : -1));
    }
    // 鬃毛（锯齿）与头
    ctx.fillStyle = '#7A2418';
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 * i) / 10;
      const cx = x + facing * 11;
      const cy = mountY - 8;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a - 0.18) * 5, cy + Math.sin(a - 0.18) * 5);
      ctx.lineTo(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9);
      ctx.lineTo(cx + Math.cos(a + 0.18) * 5, cy + Math.sin(a + 0.18) * 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#8C2B1E';
    ctx.beginPath();
    ctx.arc(x + facing * 11, mountY - 8, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F2A65A';
    ctx.beginPath();
    ctx.ellipse(x + facing * 14, mountY - 8, 4.5, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    pxRect(ctx, x + facing * 17, mountY - 8, 3, 2, '#FFD9A8');
    pxRect(ctx, x + facing * 12, mountY - 12, 2, 2, '#F2A65A');
    // 尾
    ctx.strokeStyle = '#FF8C42';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - facing * 18, mountY - 1);
    ctx.quadraticCurveTo(x - facing * 26, mountY - 9, x - facing * 22, mountY - 14);
    ctx.stroke();
    // 眼
    ctx.fillStyle = '#FFE9A8';
    ctx.fillRect(x + facing * 15, mountY - 10, 1, 1);
  }

  private drawTurtleMount(
    ctx: CanvasRenderingContext2D,
    world: World,
    x: number,
    base: number,
    bob: number,
    facing: -1 | 1,
  ): void {
    const mountY = base - 10 - bob;
    // 玄水波纹
    if (world.player.mount === 'run') {
      ctx.strokeStyle = 'rgba(124,232,216,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, base - 2, 22 + Math.sin(world.elapsed * 6) * 2, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 四肢
    ctx.fillStyle = '#3E6B7A';
    const legPhase = Math.sin(world.elapsed * 9) * 2;
    for (const off of [-11, 7]) {
      ctx.fillRect(x + off, mountY + 4, 4, 6 + legPhase);
    }
    // 龟甲
    ctx.fillStyle = '#2F5A66';
    ctx.beginPath();
    ctx.ellipse(x, mountY, 16, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7CE8D8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x, mountY, 16, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 10, mountY - 4);
    ctx.lineTo(x, mountY + 5);
    ctx.lineTo(x + 10, mountY - 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, mountY, 6, 0, Math.PI * 2);
    ctx.stroke();
    // 头与尾
    pxRect(ctx, x + facing * 15, mountY - 4, 6, 5, '#4E8F8A');
    ctx.fillStyle = '#A8E6CF';
    ctx.fillRect(x + facing * 18, mountY - 4, 1, 1);
    pxRect(ctx, x - facing * 18, mountY + 1, 4, 2, '#3E6B7A');
  }

  private drawRiderFallback(ctx: CanvasRenderingContext2D, world: World, x: number, riderBase: number): void {
    const p = world.player;
    const riderY = riderBase - 20;
    pxRect(ctx, x - 4, riderY + 2, 9, 12, '#F4D35E');
    pxRect(ctx, x - 4, riderY + 2, 9, 2, '#FFE9A8');
    pxRect(ctx, x - 3, riderY - 2, 7, 7, '#E8C89A');
    pxRect(ctx, x - 4, riderY - 3, 9, 3, '#2B2B33');
    ctx.fillStyle = 'rgba(244,211,94,0.7)';
    const trail = Math.sin(world.elapsed * 6) * 2;
    ctx.fillRect(x - p.facing * 6, riderY + 6 + trail, 4, 2);
  }

  private drawCrownOnPlayer(ctx: CanvasRenderingContext2D, p: Player, x: number, riderBase: number): void {
    if (p.crown) {
      const crownY = riderBase - 26;
      ctx.fillStyle = 'rgba(255,215,0,0.18)';
      ctx.beginPath();
      ctx.arc(x, crownY + 1, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFD700';
      ctx.fillRect(x - 3, crownY + 2, 7, 2);
      ctx.fillRect(x - 3, crownY, 1, 2);
      ctx.fillRect(x - 1, crownY - 1, 1, 3);
      ctx.fillRect(x + 1, crownY, 1, 2);
      ctx.fillStyle = '#FFF6C4';
      ctx.fillRect(x - 1, crownY + 2, 2, 1);
    } else {
      ctx.strokeStyle = 'rgba(200,80,80,0.55)';
      ctx.beginPath();
      ctx.arc(x, riderBase - 22, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawPlayerAura(
    ctx: CanvasRenderingContext2D,
    world: World,
    x: number,
    base: number,
    riderBase: number,
  ): void {
    const p = world.player;
    if (p.shieldHp > 0 && p.shieldTimer > 0) {
      ctx.strokeStyle = `rgba(124,232,216,${0.5 + Math.sin(world.elapsed * 6) * 0.25})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(x, riderBase - 12, 20, 24, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(124,232,216,0.08)';
      ctx.fill();
    }
    if (p.skillTimer > 0) {
      const color = p.mountType === 'lion' ? '#FF8C42' : p.mountType === 'turtle' ? '#7CE8D8' : '#A8E6CF';
      ctx.strokeStyle = `rgba(168,230,207,0.35)`;
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, base - 2, 22 + Math.sin(world.elapsed * 10) * 3, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (!p.crown) {
      ctx.strokeStyle = `rgba(220,80,80,${0.5 + Math.sin(world.elapsed * 6) * 0.2})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.ellipse(x, riderBase - 21, 9, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (p.elixirTimer > 0) {
      ctx.strokeStyle = 'rgba(124,232,216,0.6)';
      ctx.beginPath();
      ctx.ellipse(x, base - 2, 18, 5 + Math.sin(world.elapsed * 4), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (world.bag > 0) {
      const pips = Math.min(5, Math.ceil(world.bag / 4));
      for (let i = 0; i < pips; i++) {
        ctx.fillStyle = '#F4D35E';
        ctx.fillRect(x - 8 + i * 2, base - 5, 1, 1);
      }
    }
    // 储物袋接近满载：腰间规律金色微颤
    const load = world.bagCap > 0 ? world.bag / world.bagCap : 0;
    if (load >= TUNING.sceneInteraction.purseWarningRatio) {
      const t = 0.35 + Math.abs(Math.sin(world.elapsed * 9)) * 0.45;
      ctx.strokeStyle = `rgba(244,211,94,${t})`;
      ctx.lineWidth = 1;
      const jitter = Math.sin(world.elapsed * 22) * 1.2;
      ctx.strokeRect(x - 9 + jitter, base - 24, 18, 16);
    }
  }

  private drawDisciples(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    for (const d of world.disciples) {
      if (d.gone) continue;
      const x = this.sx(d.x, camera);
      if (!this.visible(x, 40)) continue;
      const onTower = d.towerId !== null;
      const y = onTower ? base - 44 : base;
      const bob = d.state === 'walk' || d.state === 'flee' || d.state === 'march' ? Math.abs(Math.sin(world.elapsed * 10 + d.id)) * 1.4 : 0;
      this.drawDisciple(ctx, d, x, y - bob, world, onTower);
    }
  }

  private drawDisciple(
    ctx: CanvasRenderingContext2D,
    d: Disciple,
    x: number,
    base: number,
    world: World,
    onTower: boolean,
  ): void {
    const color = ROLE_COLOR[d.role] ?? '#C8B6A6';
    const big = d.role === 'knight';
    const h = big ? 20 : 16;
    const w = big ? 10 : 8;
    const dir = d.facing;

    if (d.state === 'dead') {
      ctx.fillStyle = 'rgba(120,110,100,0.6)';
      ctx.fillRect(x - 6, base - 3, 12, 3);
      return;
    }

    // 精灵表渲染
    const spriteId = ROLE_SPRITE[d.role];
    if (spriteId) {
      let anim = 'idle';
      if (d.state === 'walk' || d.state === 'toWork' || d.state === 'hunt' || d.state === 'march') {
        anim = 'walk';
      } else if (d.state === 'flee') {
        anim = d.role === 'peasant' ? 'run' : 'walk';
      } else if (d.state === 'build' || d.state === 'repair' || d.state === 'boat' || d.state === 'push') {
        anim = 'build';
      } else if (d.state === 'chop') {
        anim = 'chop';
      } else if (d.state === 'work') {
        anim = 'farm';
      } else if (d.state === 'aim') {
        anim = 'aim';
      } else if (d.state === 'shoot') {
        anim = 'shoot';
      } else if (d.state === 'fight') {
        anim = 'attack';
      }
      const anims = ASSETS[spriteId]?.animations ?? {};
      if (!anims[anim]) anim = anims['walk'] ? 'walk' : 'idle';
      const frame = this.animFrame(spriteId, anim, world.elapsed + d.id * 0.41, anim === 'build' ? 10 : 8);
      if (this.drawSprite(ctx, spriteId, frame, x, base, d.facing < 0)) {
        if (d.carry > 0) {
          for (let i = 0; i < Math.min(4, d.carry); i++) {
            ctx.fillStyle = '#F4D35E';
            ctx.fillRect(x - 3 + i * 2, base - 30, 1, 2);
          }
        }
        if (d.squadId !== null) {
          ctx.fillStyle = 'rgba(233,196,106,0.8)';
          ctx.fillRect(x - 1, base - 34, 2, 2);
        }
        return;
      }
    }

    // 影子
    if (!onTower) {
      ctx.fillStyle = 'rgba(10,20,14,0.2)';
      ctx.beginPath();
      ctx.ellipse(x, base - 1, 6, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 腿
    const step = d.state === 'walk' || d.state === 'flee' ? Math.sin(world.elapsed * 12 + d.id) * 2 : 0;
    pxRect(ctx, x - 3, base - 5, 2, 5 + step, darken(color, 0.35));
    pxRect(ctx, x + 1, base - 5, 2, 5 - step, darken(color, 0.35));
    // 身体
    pxRect(ctx, x - w / 2, base - h, w, h - 5, color);
    pxRect(ctx, x - w / 2, base - h, w, 2, lighten(color, 0.2));
    // 头
    pxRect(ctx, x - 3, base - h - 5, 6, 6, '#E8C89A');
    pxRect(ctx, x - 4, base - h - 6, 6, 2, darken(color, 0.45));

    // 职业徽记
    if (d.role === 'archer') {
      ctx.strokeStyle = '#A8E6CF';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + dir * 3, base - h + 5);
      ctx.lineTo(x + dir * 9, base - h - 3);
      ctx.stroke();
    } else if (d.role === 'builder') {
      pxRect(ctx, x + dir * 3, base - h + 3, 4, 2, '#D9822B');
      pxRect(ctx, x + dir * 4, base - h - 2, 2, 5, '#B07D4F');
    } else if (d.role === 'farmer') {
      ctx.fillStyle = '#7BC96F';
      ctx.beginPath();
      ctx.ellipse(x, base - h - 4, 6, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.role === 'knight') {
      pxRect(ctx, x - dir * 6, base - h + 4, 4, 10, '#E9C46A');
      pxRect(ctx, x - dir * 6 + 1, base - h + 6, 2, 6, '#C9A227');
      if (d.carry > 0) {
        for (let i = 0; i < Math.min(4, d.carry); i++) {
          ctx.fillStyle = '#FFD700';
          ctx.fillRect(x - 4 + i * 2, base - h - 9, 1, 2);
        }
      }
    } else if (d.role === 'vagrant') {
      pxRect(ctx, x - 3, base - h + 2, 6, 2, '#6B5B45');
    }

    // 携带灵石
    if (d.carry > 0 && d.role !== 'knight') {
      for (let i = 0; i < Math.min(4, d.carry); i++) {
        ctx.fillStyle = '#F4D35E';
        ctx.fillRect(x - 3 + i * 2, base - h - 9, 1, 2);
      }
    }

    // 工作动作
    if (d.state === 'build' || d.state === 'chop' || d.state === 'repair') {
      const swing = Math.sin(world.elapsed * 14) * 3;
      ctx.strokeStyle = '#C9A227';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + dir * 4, base - h + 4);
      ctx.lineTo(x + dir * (8 + swing), base - h - 2 + swing);
      ctx.stroke();
    }
    if (d.state === 'aim' || d.state === 'shoot') {
      ctx.strokeStyle = 'rgba(168,230,207,0.8)';
      ctx.beginPath();
      ctx.moveTo(x + dir * 4, base - h + 6);
      ctx.lineTo(x + dir * 10, base - h + 3);
      ctx.stroke();
    }
    if (d.state === 'march' || d.state === 'fight') {
      ctx.fillStyle = 'rgba(233,196,106,0.5)';
      ctx.fillRect(x - 1, base - h - 12, 2, 2);
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    for (const e of world.enemies) {
      if (e.gone && e.stateTime > 0.6) continue;
      const x = this.sx(e.x, camera);
      if (!this.visible(x, 70)) continue;
      this.drawEnemy(ctx, e, x, base, world);
    }
  }

  private drawEnemy(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    x: number,
    base: number,
    world: World,
  ): void {
    if (e.state === 'dead') {
      ctx.fillStyle = 'rgba(43,20,56,0.55)';
      ctx.beginPath();
      ctx.ellipse(x, base - 3, 9, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // 精灵表渲染
    const spriteId = ENEMY_SPRITE[e.type];
    if (spriteId) {
      let anim = 'run';
      if (e.type === 'floater') {
        anim = e.state === 'carry' ? 'carry' : e.state === 'grab' ? 'grab' : 'fly';
      } else if (e.type === 'masked' && e.hp <= 24) {
        anim = 'break_mask';
      } else if (e.state === 'attack') {
        anim = 'attack';
      } else if (e.state === 'flee' || e.state === 'steal') {
        anim = 'flee';
      }
      const anims = ASSETS[spriteId]?.animations ?? {};
      if (!anims[anim]) anim = Object.keys(anims)[0] ?? 'run';
      const frame = this.animFrame(spriteId, anim, world.elapsed + e.id * 0.37, e.flying ? 10 : 8);
      const spriteBase = e.flying ? e.y + 12 : base;
      if (this.drawSprite(ctx, spriteId, frame, x, spriteBase, e.facing < 0)) {
        if (e.carryingCrown) {
          const cy = (e.flying ? e.y : base - 30) - 12;
          ctx.fillStyle = '#FFD700';
          ctx.fillRect(x - 4, cy, 9, 3);
          ctx.fillRect(x - 4, cy - 2, 2, 3);
          ctx.fillRect(x - 1, cy - 2, 2, 3);
          ctx.fillRect(x + 2, cy - 2, 2, 3);
        }
        if (e.carryingCoins > 0) {
          for (let i = 0; i < Math.min(3, e.carryingCoins); i++) {
            ctx.fillStyle = '#F4D35E';
            ctx.fillRect(x - 3 + i * 3, base - 26, 2, 2);
          }
        }
        if (e.grabTargetId !== null) {
          const d = world.disciples.find((dd) => dd.id === e.grabTargetId);
          if (d && !d.gone) this.drawDisciple(ctx, d, x, e.y + 8, world, true);
        }
        this.drawEnemyFlash(ctx, e, x);
        return;
      }
    }

    const t = world.elapsed;
    if (e.flying) {
      const y = e.y;
      const flap = Math.sin(t * 14 + e.id) * 4;
      // 翼
      ctx.fillStyle = '#6B1D3B';
      ctx.beginPath();
      ctx.moveTo(x - 2, y);
      ctx.lineTo(x - 16, y - 6 - flap);
      ctx.lineTo(x - 10, y + 2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + 2, y);
      ctx.lineTo(x + 16, y - 6 - flap);
      ctx.lineTo(x + 10, y + 2);
      ctx.closePath();
      ctx.fill();
      // 身体
      ctx.fillStyle = '#4A1230';
      ctx.beginPath();
      ctx.ellipse(x, y, 7, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FF2A4B';
      ctx.fillRect(x - 4, y - 3, 2, 2);
      ctx.fillRect(x + 2, y - 3, 2, 2);
      ctx.fillStyle = '#8C2B4A';
      ctx.fillRect(x - 1, y + 3, 2, 3);
    } else if (e.type === 'breeder') {
      // 噬灵魔母：庞大母体与产卵囊
      const bob = Math.sin(t * 2.6 + e.id) * 1.5;
      const y = base - bob;
      ctx.fillStyle = 'rgba(10,6,14,0.32)';
      ctx.beginPath();
      ctx.ellipse(x, base - 2, 17, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      // 触须
      for (let i = 0; i < 5; i++) {
        const dx = -14 + i * 7;
        const sway = Math.sin(t * 4 + i + e.id) * 3;
        pxLine(ctx, x + dx, y - 6, x + dx + sway, base - 2, '#3C1642', 2);
      }
      // 母体
      ctx.fillStyle = '#4A1230';
      ctx.beginPath();
      ctx.ellipse(x, y - 15, 16, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6B1D3B';
      ctx.beginPath();
      ctx.ellipse(x, y - 18, 11, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      // 产卵囊
      const pulse = 0.5 + Math.sin(t * 3 + e.id) * 0.3;
      for (const side of [-1, 1]) {
        ctx.fillStyle = `rgba(179,136,255,${pulse * 0.5})`;
        ctx.beginPath();
        ctx.arc(x + side * 10, y - 10, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#8B3FA8';
        ctx.fillRect(x + side * 10 - 1, y - 12, 2, 4);
      }
      // 四眼
      ctx.fillStyle = '#FF2A4B';
      ctx.fillRect(x - 6, y - 22, 2, 2);
      ctx.fillRect(x - 2, y - 24, 2, 2);
      ctx.fillRect(x + 2, y - 24, 2, 2);
      ctx.fillRect(x + 6, y - 22, 2, 2);
      // 巨口
      ctx.fillStyle = '#2B1438';
      ctx.fillRect(x - 5, y - 14, 10, 3);
      ctx.fillStyle = '#E63946';
      ctx.fillRect(x - 4, y - 14, 8, 1);
      if (e.state === 'attack') {
        ctx.fillStyle = 'rgba(230,57,70,0.5)';
        ctx.fillRect(x - 20, y - 24, 40, 3);
      }
    } else if (e.type === 'crusher') {
      // 镇狱魔将：玄魔甲与冲击前摇
      const bob = Math.abs(Math.sin(t * 9 + e.id)) * 1.2;
      const y = base - bob;
      ctx.fillStyle = 'rgba(10,6,14,0.3)';
      ctx.beginPath();
      ctx.ellipse(x, base - 1, 10, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      // 腿甲
      const step = e.state === 'charge' ? Math.sin(t * 20) * 3 : Math.sin(t * 10) * 1.5;
      pxRect(ctx, x - 7, y - 10, 5, 10 + step, '#2E2333');
      pxRect(ctx, x + 2, y - 10, 5, 10 - step, '#2E2333');
      // 躯干玄甲
      pxRect(ctx, x - 9, y - 26, 18, 17, '#3A2F45');
      pxRect(ctx, x - 9, y - 26, 18, 3, '#5A4A66');
      pxRect(ctx, x - 4, y - 22, 8, 8, '#241C2C');
      // 护肩
      pxRect(ctx, x - 13, y - 26, 5, 7, '#6C5A78');
      pxRect(ctx, x + 8, y - 26, 5, 7, '#6C5A78');
      // 头盔与双角
      pxRect(ctx, x - 6, y - 35, 12, 10, '#4A3B57');
      pxRect(ctx, x - 7, y - 37, 14, 3, '#6C5A78');
      pxRect(ctx, x - 9, y - 40, 3, 5, '#9CA3AF');
      pxRect(ctx, x + 6, y - 40, 3, 5, '#9CA3AF');
      ctx.fillStyle = `rgba(255,42,75,${0.65 + Math.sin(t * 5) * 0.25})`;
      ctx.fillRect(x - 4, y - 32, 8, 2);
      // 玄铁巨盾
      pxRect(ctx, x - 16, y - 25, 5, 16, '#7A6A88');
      pxRect(ctx, x - 15, y - 23, 3, 12, '#4A3B57');
      // 冲锋前摇：猩红拖影
      if (e.state === 'charge') {
        for (let i = 1; i <= 3; i++) {
          ctx.fillStyle = `rgba(230,57,70,${0.18 / i})`;
          ctx.fillRect(x - e.facing * (16 + i * 6), y - 22, 10, 12);
        }
        ctx.fillStyle = `rgba(255,42,75,${0.25 + Math.sin(t * 18) * 0.2})`;
        ctx.fillRect(x - 12, y - 42, 24, 2);
      }
    } else {
      const h = e.type === 'masked' ? 20 : 15;
      const w = e.type === 'masked' ? 12 : 10;
      const bob = Math.abs(Math.sin(t * 11 + e.id)) * 1.6;
      const y = base - bob;
      ctx.fillStyle = 'rgba(10,6,14,0.25)';
      ctx.beginPath();
      ctx.ellipse(x, base - 1, 7, 2, 0, 0, Math.PI * 2);
      ctx.fill();

      // 四肢
      const legStep = Math.sin(t * 15 + e.id) * 2;
      pxRect(ctx, x - 4, y - 6, 2, 6 + legStep, '#2B1438');
      pxRect(ctx, x + 2, y - 6, 2, 6 - legStep, '#2B1438');
      // 身体
      ctx.fillStyle = e.type === 'masked' ? '#522B5B' : '#3C1642';
      ctx.beginPath();
      ctx.ellipse(x, y - h / 2 - 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      // 魔气
      ctx.fillStyle = 'rgba(90,30,90,0.25)';
      ctx.fillRect(x - w / 2 - 2, y - h - 2 + Math.sin(t * 3 + e.id), w + 4, 2);
      // 眼睛
      ctx.fillStyle = '#FF2A4B';
      ctx.fillRect(x - 4, y - h + 4, 2, 2);
      ctx.fillRect(x + 2, y - h + 4, 2, 2);
      if (e.type === 'masked') {
        ctx.fillStyle = '#9CA3AF';
        ctx.fillRect(x - 6, y - h + 1, 12, 9);
        ctx.fillStyle = '#4B5563';
        ctx.fillRect(x - 4, y - h + 3, 3, 3);
        ctx.fillRect(x + 2, y - h + 3, 3, 3);
        ctx.fillStyle = '#FF2A4B';
        ctx.fillRect(x - 3, y - h + 4, 1, 1);
        ctx.fillRect(x + 3, y - h + 4, 1, 1);
        // 角
        pxRect(ctx, x - 7, y - h - 3, 2, 4, '#6B7280');
        pxRect(ctx, x + 5, y - h - 3, 2, 4, '#6B7280');
      }
    }

    // 携带物
    if (e.carryingCrown) {
      const cy = (e.flying ? e.y : base - 30) - 8;
      ctx.fillStyle = '#FFD700';
      ctx.fillRect(x - 4, cy, 9, 3);
      ctx.fillRect(x - 4, cy - 2, 2, 3);
      ctx.fillRect(x - 1, cy - 2, 2, 3);
      ctx.fillRect(x + 2, cy - 2, 2, 3);
    }
    if (e.carryingCoins > 0) {
      for (let i = 0; i < Math.min(3, e.carryingCoins); i++) {
        ctx.fillStyle = '#F4D35E';
        ctx.fillRect(x - 3 + i * 3, base - 24, 2, 2);
      }
    }
    if (e.grabTargetId !== null) {
      const d = world.disciples.find((dd) => dd.id === e.grabTargetId);
      if (d && !d.gone) {
        this.drawDisciple(ctx, d, x, e.y + 8, world, true);
      }
    }
    this.drawEnemyFlash(ctx, e, x);
  }

  private drawEnemyFlash(ctx: CanvasRenderingContext2D, e: Enemy, x: number): void {
    if (e.flash <= 0) return;
    const y = e.flying ? e.y : VIEW.groundY - (e.type === 'breeder' ? 18 : 16);
    const rx = e.type === 'breeder' ? 19 : e.type === 'crusher' ? 14 : 11;
    const ry = e.flying ? 8 : e.type === 'breeder' ? 16 : e.type === 'crusher' ? 18 : 13;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,255,255,${0.72 * Math.min(1, e.flash / 0.06)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawWildlife(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    for (const w of world.wildlife) {
      if (w.gone) continue;
      const x = this.sx(w.x, camera);
      if (!this.visible(x, 30)) continue;
      const bob = w.state === 'hop' ? Math.abs(Math.sin(world.elapsed * 8 + w.id)) * 3 : 0;
      const y = base - bob;
      if (w.type === 'boar' && w.state === 'telegraph') {
        // 刨地吐白雾前摇：0.55s 预警
        ctx.fillStyle = 'rgba(235,245,255,0.55)';
        for (let i = 0; i < 3; i++) {
          ctx.fillRect(
            Math.round(x + w.facing * (8 + i * 3)),
            Math.round(base - 4 - i * 2 + Math.sin(world.elapsed * 18 + i) * 1.5),
            3,
            2,
          );
        }
        ctx.fillStyle = `rgba(230,57,70,${0.25 + Math.sin(world.elapsed * 16) * 0.2})`;
        ctx.fillRect(x - 9, base - 21, 18, 2);
      }
      if (w.type === 'rabbit' && w.state === 'hide') {
        ctx.fillStyle = 'rgba(70,110,70,0.5)';
        ctx.fillRect(x - 6, base - 3, 12, 3);
      }
      const spriteId = WILDLIFE_SPRITE[w.type];
      if (spriteId) {
        let anim = 'idle';
        if (w.state === 'charge') anim = 'charge';
        else if (w.state === 'flee') anim = w.type === 'rabbit' ? 'hop' : 'run';
        else if (w.state === 'hop') anim = 'hop';
        const anims = ASSETS[spriteId]?.animations ?? {};
        if (!anims[anim]) anim = 'idle';
        const frame = this.animFrame(spriteId, anim, world.elapsed + w.id * 0.5, 8);
        if (this.drawSprite(ctx, spriteId, frame, x, y, w.facing < 0)) continue;
      }
      if (w.type === 'rabbit') {
        pxRect(ctx, x - 4, y - 6, 7, 5, '#F2E9E4');
        pxRect(ctx, x - 4, y - 8, 3, 3, '#F2E9E4');
        pxRect(ctx, x - 4, y - 10, 1, 3, '#E8D8D0');
        pxRect(ctx, x - 1, y - 10, 1, 3, '#E8D8D0');
        ctx.fillStyle = '#3A2A2A';
        ctx.fillRect(x + (w.facing > 0 ? 2 : 0), y - 7, 1, 1);
        pxRect(ctx, x - 5, y - 3, 2, 2, '#FFFFFF');
      } else if (w.type === 'deer') {
        pxRect(ctx, x - 7, y - 13, 14, 7, '#C9ADA7');
        pxRect(ctx, x - 7, y - 16, 4, 4, '#B69C96');
        pxRect(ctx, x - 8, y - 7, 2, 6, '#8E7B77');
        pxRect(ctx, x + 4, y - 7, 2, 6, '#8E7B77');
        pxRect(ctx, x + 5, y - 19, 1, 5, '#7A665F');
        pxRect(ctx, x + 7, y - 18, 1, 4, '#7A665F');
        pxRect(ctx, x + 4, y - 21, 4, 2, '#7A665F');
        ctx.fillStyle = '#3A2A2A';
        ctx.fillRect(x + (w.facing > 0 ? 7 : 4), y - 15, 1, 1);
      } else {
        pxRect(ctx, x - 9, y - 9, 18, 8, '#8ECAE6');
        pxRect(ctx, x - 9, y - 11, 5, 4, '#7FB6D0');
        pxRect(ctx, x - 9, y - 6, 2, 5, '#6A9BB5');
        pxRect(ctx, x + 7, y - 6, 2, 5, '#6A9BB5');
        ctx.fillStyle = '#F2F7FA';
        ctx.fillRect(x + (w.facing > 0 ? 7 : 1), y - 8, 2, 2);
        pxRect(ctx, x - 10, y - 12, 2, 3, '#E8F1F6');
      }
    }
  }

  private drawCoins(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    for (const c of world.coins) {
      if (c.heldBy !== null) continue;
      const x = this.sx(c.x, camera);
      if (!this.visible(x, 20)) continue;
      this.drawCoin(ctx, c, x);
    }
    void base;
  }

  private drawCoin(ctx: CanvasRenderingContext2D, c: Coin, x: number): void {
    const y = Math.round(c.y);
    const wobble = Math.abs(Math.cos(c.anim * 3));
    const w = Math.max(1, Math.round(2 + wobble * 3));
    ctx.fillStyle = 'rgba(255,215,80,0.22)';
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    if (this.drawSprite(ctx, 'vfx_spirit_stone', Math.floor(c.anim * 6) % 4, x, y + 4)) return;
    ctx.fillStyle = '#F4D35E';
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x, y + 4);
    ctx.lineTo(x - w, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFF6C4';
    ctx.fillRect(x - 1, y - 2, 1, 2);
  }

  private drawTools(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const base = VIEW.groundY;
    for (const t of world.tools) {
      const x = this.sx(t.x, camera);
      if (!this.visible(x, 20)) continue;
      const y = Math.round(t.settled ? base - 6 : t.y);
      const float = Math.sin(world.elapsed * 3 + t.id) * 1;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.ellipse(x, base - 1, 5, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      this.drawToolIcon(ctx, x, y - 6 + float, t.kind);
    }
    void base;
  }

  private drawToolIcon(ctx: CanvasRenderingContext2D, x: number, y: number, kind: ToolItem['kind']): void {
    switch (kind) {
      case 'sword':
        pxRect(ctx, x - 1, y - 6, 2, 10, '#A8E6CF');
        pxRect(ctx, x - 3, y + 3, 6, 2, '#C9A227');
        pxRect(ctx, x - 1, y + 5, 2, 3, '#8C6239');
        break;
      case 'hammer':
        pxRect(ctx, x - 4, y - 6, 8, 4, '#9CA3AF');
        pxRect(ctx, x - 1, y - 2, 2, 9, '#8C6239');
        break;
      case 'hoe':
        pxRect(ctx, x - 1, y - 6, 2, 10, '#8C6239');
        pxRect(ctx, x - 4, y + 3, 7, 2, '#9CA3AF');
        break;
      case 'shield':
        ctx.fillStyle = '#E9C46A';
        ctx.beginPath();
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x + 5, y - 3);
        ctx.lineTo(x + 4, y + 4);
        ctx.lineTo(x, y + 7);
        ctx.lineTo(x - 4, y + 4);
        ctx.lineTo(x - 5, y - 3);
        ctx.closePath();
        ctx.fill();
        pxRect(ctx, x - 1, y - 3, 2, 6, '#C9A227');
        break;
    }
  }

  private drawCrown(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const c = world.crown;
    if (!c.dropped || c.carrierId !== null) return;
    const x = this.sx(c.x, camera);
    if (!this.visible(x, 30)) return;
    const y = c.y + (c.settled ? Math.sin(world.elapsed * 2.4) * 1.5 : 0);
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 18);
    glow.addColorStop(0, 'rgba(255,215,0,0.3)');
    glow.addColorStop(1, 'rgba(255,215,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 18, y - 18, 36, 36);
    const crownFrame = c.settled ? 4 + (Math.floor(world.elapsed * 3) % 2) : 2;
    if (this.drawSprite(ctx, 'spr_crown', crownFrame, x, y + 5)) {
      if (Math.sin(world.elapsed * 6) > 0.5) {
        ctx.fillStyle = 'rgba(255,255,220,0.8)';
        ctx.fillRect(x + 5, y - 9, 1, 1);
      }
      return;
    }
    ctx.fillStyle = '#FFD700';
    ctx.fillRect(x - 5, y - 1, 11, 4);
    ctx.fillRect(x - 5, y - 4, 2, 4);
    ctx.fillRect(x - 1, y - 5, 2, 5);
    ctx.fillRect(x + 3, y - 4, 2, 4);
    ctx.fillStyle = '#FFF6C4';
    ctx.fillRect(x - 1, y - 2, 3, 1);
    if (Math.sin(world.elapsed * 6) > 0.5) {
      ctx.fillStyle = 'rgba(255,255,220,0.8)';
      ctx.fillRect(x + 5, y - 8, 1, 1);
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    for (const p of world.projectiles) {
      const x = this.sx(p.x, camera);
      if (!this.visible(x, 20)) continue;
      const y = p.y;
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = (dx / len) * 7;
      const ny = (dy / len) * 7;
      const img = this.assets.get('vfx_flying_sword');
      if (img) {
        const ang = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.drawImage(img, 0, 0, 12, 4, -6, -2, 12, 4);
        ctx.restore();
        continue;
      }
      ctx.strokeStyle = 'rgba(168,230,207,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - nx, y - ny);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = '#E8FFF8';
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }

  private drawVfx(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    for (const v of world.vfx) {
      const x = this.sx(v.x, camera);
      if (!this.visible(x, 80)) continue;
      const k = Math.max(0, Math.min(1, v.life / v.maxLife));
      ctx.globalAlpha = k;
      switch (v.kind) {
        case 'ring': {
          const r = Math.max(0.8, (1 - k) * v.size * 3 + 4);
          ctx.strokeStyle = v.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, v.y, r, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'lightning': {
          ctx.strokeStyle = v.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x - 8, v.y * 0.6);
          ctx.lineTo(x + 6, v.y * 0.8);
          ctx.lineTo(x - 2, v.y + 20);
          ctx.stroke();
          ctx.fillStyle = 'rgba(230,245,255,0.25)';
          ctx.fillRect(x - 20, 0, 40, v.y + 20);
          break;
        }
        case 'blood':
        case 'spark':
        case 'dust': {
          ctx.fillStyle = v.color;
          const s = Math.max(1, v.size * (0.5 + k));
          ctx.fillRect(x - s / 2, v.y - s / 2, s, s);
          break;
        }
        case 'coin': {
          ctx.fillStyle = v.color;
          ctx.fillRect(x - 2, v.y - 2, 4, 4);
          break;
        }
        case 'heal': {
          ctx.fillStyle = v.color;
          ctx.fillRect(x - 1, v.y - 5, 2, 10);
          ctx.fillRect(x - 5, v.y - 1, 10, 2);
          break;
        }
        case 'splash': {
          ctx.fillStyle = v.color;
          ctx.fillRect(x - 2, v.y, 4, 2);
          break;
        }
        case 'flame': {
          const s = Math.max(1, v.size * (0.6 + k));
          ctx.fillStyle = v.color;
          ctx.beginPath();
          ctx.moveTo(x, v.y - s * 2);
          ctx.lineTo(x + s, v.y);
          ctx.lineTo(x, v.y + s);
          ctx.lineTo(x - s, v.y);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(255,240,190,0.7)';
          ctx.fillRect(x - 1, v.y - 1, 2, 2);
          break;
        }
        case 'shield': {
          const r = Math.max(2, (1 - k) * v.size * 2 + 6);
          ctx.strokeStyle = v.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, v.y, r, Math.PI * 0.15, Math.PI * 0.85);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x, v.y, r, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
          break;
        }
        case 'marrow': {
          const s = Math.max(2, v.size * (0.8 + (1 - k) * 0.6));
          ctx.fillStyle = v.color;
          ctx.beginPath();
          ctx.moveTo(x, v.y - s);
          ctx.lineTo(x + s * 0.65, v.y);
          ctx.lineTo(x, v.y + s);
          ctx.lineTo(x - s * 0.65, v.y);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#F0E6FF';
          ctx.fillRect(x - 1, v.y - 2, 2, 2);
          break;
        }
        default:
          break;
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawGuide(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const g = world.guide;
    if (!g.active || g.alpha <= 0.02) return;
    const x = this.sx(g.x, camera);
    if (!this.visible(x, 40)) return;
    ctx.globalAlpha = g.alpha * 0.9;
    const guideFrame = this.animFrame('spr_guide_spirit', 'float', world.elapsed, 7);
    if (this.drawSprite(ctx, 'spr_guide_spirit', guideFrame, x, g.y + 16)) {
      ctx.globalAlpha = 1;
      return;
    }
    const glow = ctx.createRadialGradient(x, g.y, 1, x, g.y, 14);
    glow.addColorStop(0, 'rgba(124,232,216,0.5)');
    glow.addColorStop(1, 'rgba(124,232,216,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 14, g.y - 14, 28, 28);
    ctx.fillStyle = '#7CE8D8';
    ctx.beginPath();
    ctx.ellipse(x, g.y, 3, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#D8FFF8';
    ctx.fillRect(x - 1, g.y - 3, 2, 3);
    // 拖尾
    for (let i = 1; i <= 3; i++) {
      ctx.globalAlpha = g.alpha * (0.35 / i);
      ctx.fillRect(x - 1 + Math.sin(world.elapsed * 3 + i) * 2, g.y + i * 5, 2, 3);
    }
    ctx.globalAlpha = 1;
  }

  // ────────────────────────────── 筑基雷劫 ──────────────────────────────
  private drawTribulation(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const t = world.tribulation;
    const hall = world.structures.find((s) => s.kind === 'hall');
    if (!hall) return;
    const x = this.sx(hall.x, camera);
    const golden = t.tier === 2;
    if (t.active) {
      const cloudAlpha = Math.min(golden ? 0.88 : 0.75, t.timer * 0.4);
      const cg = ctx.createLinearGradient(0, 0, 0, 170);
      cg.addColorStop(0, golden ? `rgba(18,12,30,${cloudAlpha})` : `rgba(24,30,44,${cloudAlpha})`);
      cg.addColorStop(1, 'rgba(40,52,70,0)');
      ctx.fillStyle = cg;
      ctx.fillRect(0, 0, VIEW.width, 170);
      for (let i = 0; i < 6; i++) {
        const cx = x - 90 + i * 36 + Math.sin(world.elapsed * 0.8 + i) * 8;
        ctx.fillStyle = golden
          ? `rgba(70,42,96,${0.3 + Math.sin(world.elapsed * 2 + i) * 0.1})`
          : `rgba(70,86,108,${0.28 + Math.sin(world.elapsed * 2 + i) * 0.08})`;
        ctx.beginPath();
        ctx.ellipse(cx, 52 + Math.sin(i * 1.7) * 12, 38, 13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const interval = golden ? 6 : 4.4;
      const warn = Math.max(0, Math.min(interval, t.nextBolt - t.timer));
      if (warn < 0.5) {
        const flash = (1 - warn / 0.5) * 0.32;
        ctx.fillStyle = golden
          ? `rgba(210,190,255,${flash})`
          : `rgba(207,232,255,${flash})`;
        ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      }
      if (golden && t.overlapBloodMoon) {
        ctx.fillStyle = `rgba(110,16,28,${0.1 + Math.sin(world.elapsed * 4) * 0.05})`;
        ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      }
    }
    if (world.hallLevel >= 3 && world.hallLit) {
      const alpha = world.daoFoundation ? 0.62 : t.active ? 0.3 : 0.4;
      ctx.save();
      ctx.translate(x, VIEW.groundY - 3);
      ctx.scale(1, 0.28);
      ctx.strokeStyle = `rgba(124,232,216,${alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(world.elapsed * 0.25);
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI / 4) * i;
        ctx.fillStyle = `rgba(207,232,255,${alpha})`;
        ctx.fillRect(Math.cos(a) * 44 - 1, Math.sin(a) * 44 - 1, 2, 2);
      }
      // 金丹道统：外层金色道纹
      if (world.daoFoundation) {
        ctx.strokeStyle = `rgba(244,211,94,${0.35 + Math.sin(world.elapsed * 1.6) * 0.12})`;
        ctx.beginPath();
        ctx.arc(0, 0, 58, 0, Math.PI * 2);
        ctx.stroke();
        ctx.rotate(-world.elapsed * 0.4);
        for (let i = 0; i < 12; i++) {
          const a = (Math.PI / 6) * i;
          ctx.fillStyle = 'rgba(255,240,190,0.55)';
          ctx.fillRect(Math.cos(a) * 58 - 1, Math.sin(a) * 58 - 1, 2, 2);
        }
      }
      ctx.restore();
    }
  }

  // ────────────────────────────── 交互气泡 ──────────────────────────────
  private drawBubbles(
    ctx: CanvasRenderingContext2D,
    world: World,
    camera: Camera,
    focus: FocusInfo | null,
  ): void {
    const dt = Math.max(0, Math.min(0.1, world.elapsed - this.lastElapsed));
    this.lastElapsed = world.elapsed;
    if (!focus) {
      this.bubbleId = '';
      this.bubbleAlpha = Math.max(0, this.bubbleAlpha - dt / 0.15);
      return;
    }
    if (this.bubbleId !== focus.id) {
      this.bubbleId = focus.id;
      this.bubbleAlpha = 0;
    }
    this.bubbleAlpha = Math.min(1, this.bubbleAlpha + dt / 0.15);

    let wx = 0;
    let top = 40;
    if (focus.id === 'boat') {
      wx = world.boat.x;
      top = 54;
    } else if (focus.id.startsWith('tree:')) {
      const id = Number(focus.id.slice(5));
      const tree = world.trees.find((t) => t.id === id);
      if (!tree) return;
      wx = tree.x;
      top = 74;
    } else if (focus.id.startsWith('vein:')) {
      const id = focus.id.slice(5);
      const vein = world.spiritVeins.find((v) => v.id === id);
      if (!vein) return;
      wx = vein.x;
      top = 52;
    } else if (focus.id.startsWith('habitat:')) {
      const type = focus.id.slice(8);
      const habitat = world.habitats.find((h) => h.mountType === type);
      if (!habitat) return;
      wx = habitat.x;
      top = 40;
    } else if (focus.id.startsWith('hermit:')) {
      const id = focus.id.slice(7);
      const hermit = world.hermits.find((h) => h.id === id);
      if (!hermit) return;
      wx = hermit.hutX;
      top = 46;
    } else {
      const s = world.structures.find((st) => st.id === focus.id);
      if (!s) return;
      wx = s.x;
      top = structureTop(s) + 8;
    }
    const x = this.sx(wx, camera);
    if (!this.visible(x, 60)) return;
    const y = VIEW.groundY - top;
    const scale = focus.scale ?? 1;
    const w = 30 * scale;
    const h = 9 * scale;
    const warn = focus.warn === true;
    const accent = warn ? '#E63946' : focus.enabled ? '#F4D35E' : '#6B7280';

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, this.bubbleAlpha));
    ctx.fillStyle = 'rgba(12,18,24,0.82)';
    ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.strokeStyle = warn
      ? `rgba(230,57,70,${0.6 + Math.sin(world.elapsed * 8) * 0.3})`
      : focus.enabled
        ? 'rgba(244,211,94,0.7)'
        : 'rgba(160,160,160,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - w / 2 + 0.5, y - h + 0.5, w - 1, h - 1);

    // 灵石 / 灵髓图标
    const ix = x - w / 2 + 8 * scale;
    const iy = y - h / 2;
    const marrow = (focus.marrowCost ?? 0) > 0;
    ctx.fillStyle = marrow ? '#B388FF' : accent;
    ctx.beginPath();
    ctx.moveTo(ix, iy - 4 * scale);
    ctx.lineTo(ix + 2 * scale, iy);
    ctx.lineTo(ix, iy + 4 * scale);
    ctx.lineTo(ix - 2 * scale, iy);
    ctx.closePath();
    ctx.fill();
    if (marrow) {
      ctx.fillStyle = '#EDE0FF';
      ctx.fillRect(ix - 1, iy - 2 * scale, 2, 2);
    }

    // 进度条：灵石计价时显示投入进度；纯灵髓门槛显示灵髓数量点
    const bx = x - w / 2 + 13 * scale;
    const bw = w - 17 * scale;
    if (focus.cost > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(bx, iy - 2 * scale, bw, 4 * scale);
      const ratio = Math.max(0, Math.min(1, focus.fed / focus.cost));
      ctx.fillStyle = accent;
      ctx.fillRect(bx, iy - 2 * scale, Math.round(bw * ratio), 4 * scale);
    } else if (marrow) {
      const need = Math.min(3, focus.marrowCost ?? 0);
      for (let i = 0; i < need; i++) {
        ctx.fillStyle = '#B388FF';
        ctx.fillRect(bx + i * (bw / 3) + 1, iy - 2 * scale, Math.max(2, bw / 3 - 2), 4 * scale);
      }
    }

    // 护庙古树：长按确认进度环
    if (focus.holdCost && focus.holdCost > 0) {
      const hr = Math.max(0, Math.min(1, (focus.hold ?? 0) / focus.holdCost));
      ctx.strokeStyle = '#FFB3B3';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ix, iy, 7 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hr);
      ctx.stroke();
    }

    // 小三角
    ctx.fillStyle = 'rgba(12,18,24,0.82)';
    ctx.beginPath();
    ctx.moveTo(x - 3, y);
    ctx.lineTo(x + 3, y);
    ctx.lineTo(x, y + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ────────────────────────────── 光照 ──────────────────────────────
  private applyLighting(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const light = world.time.light;
    const dark = 1 - light;
    if (dark > 0.02) {
      ctx.fillStyle = `rgba(8,12,30,${dark * 0.6})`;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }
    if (world.time.bloodMoon && world.settings.bloodFlash) {
      ctx.fillStyle = 'rgba(110,16,28,0.22)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }
    if (world.tribulation.active) {
      const t = Math.min(1, world.tribulation.timer / 2);
      ctx.fillStyle =
        world.tribulation.tier === 2
          ? `rgba(36,18,58,${0.22 * t})`
          : `rgba(10,16,30,${0.18 * t})`;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }

    // 灯火辉光
    const glows: { x: number; y: number; r: number; color: string }[] = [];
    const base = VIEW.groundY;
    for (const vein of world.spiritVeins) {
      if (vein.state !== 'active') continue;
      glows.push({
        x: vein.x,
        y: base - 26,
        r: 46,
        color: 'rgba(124,232,216,0.16)',
      });
    }
    for (const s of world.structures) {
      if (s.kind === 'hall') {
        const intensity = world.hallLit ? 1 : 0.35;
        glows.push({ x: s.x, y: base - 28, r: 52 + world.hallLevel * 6, color: `rgba(255,190,90,${0.22 * intensity})` });
      } else if (s.kind === 'camp' && s.active) {
        glows.push({ x: s.x + 14, y: base - 8, r: 24, color: 'rgba(255,150,70,0.2)' });
      } else if (s.kind === 'merchant' && s.active) {
        glows.push({ x: s.x + 16, y: base - 16, r: 18, color: 'rgba(255,170,70,0.16)' });
      } else if (s.kind === 'dock') {
        glows.push({ x: s.x + 22, y: base - 52, r: 30, color: 'rgba(255,220,140,0.22)' });
      } else if (s.kind === 'portal' && !s.destroyed && world.time.phase === 'night') {
        glows.push({ x: s.x, y: base - 30, r: 30, color: 'rgba(230,57,70,0.14)' });
      } else if (s.kind === 'wall' && s.talisman) {
        glows.push({ x: s.x, y: base - 30, r: 24, color: 'rgba(255,215,90,0.16)' });
      } else if (s.kind === 'vault' && world.vault.marrow > 0) {
        glows.push({ x: s.x, y: base - 18, r: 26, color: 'rgba(179,136,255,0.2)' });
      } else if (s.kind === 'chest' && s.variant === 'marrow' && !s.active) {
        glows.push({ x: s.x, y: base - 16, r: 22, color: 'rgba(179,136,255,0.16)' });
      } else if (s.kind === 'farm' && s.variant === 'cauldron') {
        glows.push({ x: s.x, y: base - 20, r: 26, color: 'rgba(255,150,70,0.2)' });
      } else if (s.kind === 'tower' && s.variant === 'thunder') {
        glows.push({ x: s.x, y: base - 60, r: 24, color: 'rgba(158,201,232,0.18)' });
      }
    }
    if (dark > 0.15) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const g of glows) {
        const sx = this.sx(g.x, camera);
        if (!this.visible(sx, 80)) continue;
        const grad = ctx.createRadialGradient(sx, g.y, 0, sx, g.y, g.r);
        grad.addColorStop(0, g.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(sx - g.r, g.y - g.r, g.r * 2, g.r * 2);
      }
      ctx.restore();
    }

    // 掌门微光
    const px = this.sx(world.player.x, camera);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pg = ctx.createRadialGradient(px, base - 24, 2, px, base - 24, 30);
    pg.addColorStop(0, `rgba(255,220,140,${0.06 + dark * 0.1})`);
    pg.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = pg;
    ctx.fillRect(px - 30, base - 54, 60, 60);
    ctx.restore();
  }
}

export const PLAYER_STAMINA = PLAYER.staminaMax;
export const WALL_HP_TABLE = WALL.hp;
