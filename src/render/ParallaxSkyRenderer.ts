import { DAY, VIEW } from '../config/balance';
import type { Camera } from '../engine/Camera';
import type { Season, World } from '../engine/types';
import { darken, hash01, lighten, mix } from './PlaceholderSprites';

interface SkyPalette {
  top: string;
  bottom: string;
  grass: string;
  tree: string;
  mountain: string;
}

const SEASON_LOOK: Record<Season, SkyPalette> = {
  spring: {
    top: '#88B8B0',
    bottom: '#D9E8D8',
    grass: '#4A7C59',
    tree: '#2B523F',
    mountain: '#8FA7A0',
  },
  summer: {
    top: '#7FB3C4',
    bottom: '#E8E0C1',
    grass: '#5B8A4E',
    tree: '#356B45',
    mountain: '#93A8A2',
  },
  autumn: {
    top: '#A3AEB8',
    bottom: '#E5CBA8',
    grass: '#7C7A3F',
    tree: '#8A4B2A',
    mountain: '#A2988A',
  },
  winter: {
    top: '#93AEC2',
    bottom: '#DCE8F0',
    grass: '#D8E4EC',
    tree: '#385566',
    mountain: '#B6C6D2',
  },
};

const NIGHT_TOP = '#12182B';
const NIGHT_BOTTOM = '#243454';
const DUSK_TOP = '#4A3F6B';
const DUSK_BOTTOM = '#D97D54';
const BLOOD_TOP = '#2A0810';
const BLOOD_BOTTOM = '#6E1423';

function shade(hex: string, light: number, amount = 0.72): string {
  const t = Math.max(0, 1 - light) * amount;
  return mix(hex, '#0A1024', t);
}

export class ParallaxSkyRenderer {
  drawBackground(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const look = SEASON_LOOK[world.time.season] ?? SEASON_LOOK.spring;
    const pal = this.skyPalette(world);
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW.groundY + 10);
    grad.addColorStop(0, pal.top);
    grad.addColorStop(0.55, mix(pal.top, pal.bottom, 0.6));
    grad.addColorStop(1, pal.bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    this.drawStars(ctx, world);
    this.drawSunMoon(ctx, world);
    this.drawClouds(ctx, world, camera);

    // 远景仙山
    this.ridge(ctx, camera, 0.1, 118, 30, shade(look.mountain, world.time.light, 0.62), 0.6);
    this.ridge(ctx, camera, 0.22, 150, 24, shade(darken(look.mountain, 0.22), world.time.light, 0.7), 1.4);
    // 中景竹海雾岚
    this.midForest(ctx, world, camera, look);
    // 地平线薄雾
    const haze = ctx.createLinearGradient(0, 168, 0, VIEW.groundY);
    haze.addColorStop(0, 'rgba(255,255,255,0)');
    haze.addColorStop(1, `rgba(255,255,255,${0.1 * world.time.light})`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, 168, VIEW.width, VIEW.groundY - 168);

    this.ground(ctx, world, camera, look);
  }

  private skyPalette(world: World): { top: string; bottom: string } {
    const look = SEASON_LOOK[world.time.season] ?? SEASON_LOOK.spring;
    const p = world.time.phaseTime;
    const blood = world.time.bloodMoon && world.settings.bloodFlash;
    const nightTop = blood ? BLOOD_TOP : NIGHT_TOP;
    const nightBottom = blood ? BLOOD_BOTTOM : NIGHT_BOTTOM;

    if (p < 10) {
      const k = p / 10;
      return { top: mix(nightTop, look.top, k), bottom: mix(nightBottom, look.bottom, k) };
    }
    if (p < 132) return { top: look.top, bottom: look.bottom };
    if (p < 160) {
      const k = (p - 132) / 28;
      return { top: mix(look.top, DUSK_TOP, k), bottom: mix(look.bottom, DUSK_BOTTOM, k) };
    }
    if (p < 170) {
      const k = (p - 160) / 10;
      return { top: mix(DUSK_TOP, nightTop, k), bottom: mix(DUSK_BOTTOM, nightBottom, k) };
    }
    if (p < 232) return { top: nightTop, bottom: nightBottom };
    const k = (p - 232) / 8;
    return { top: mix(nightTop, '#2A3550', k), bottom: mix(nightBottom, '#5A7590', k) };
  }

  private drawStars(ctx: CanvasRenderingContext2D, world: World): void {
    const alpha = Math.max(0, 1 - world.time.light * 1.1);
    if (alpha <= 0.02) return;
    for (let i = 0; i < 60; i++) {
      const x = hash01(i * 3.3) * VIEW.width;
      const y = hash01(i * 7.7 + 13) * 120;
      const twinkle = 0.55 + Math.sin(world.elapsed * 1.6 + i) * 0.35;
      ctx.fillStyle = `rgba(214,232,255,${alpha * twinkle})`;
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  }

  private drawSunMoon(ctx: CanvasRenderingContext2D, world: World): void {
    const p = world.time.phaseTime;
    const blood = world.time.bloodMoon && world.settings.bloodFlash;
    let cx = 0;
    let cy = 0;
    let color = '#FFE9A8';
    let glow = 'rgba(255,220,140,0.22)';
    let visible = false;
    let radius = 12;

    if (p < 160) {
      const k = p / 160;
      cx = 50 + k * 380;
      cy = 150 - Math.sin(Math.PI * k) * 104;
      visible = true;
      const dusk = Math.max(0, (p - 120) / 40);
      color = mix('#FFF2C4', '#FF9E5E', dusk);
      glow = `rgba(255,${Math.round(200 - dusk * 80)},120,0.2)`;
    } else {
      const k = (p - 160) / 80;
      cx = 430 - k * 380;
      cy = 120 - Math.sin(Math.PI * Math.min(1, k)) * 74;
      color = blood ? '#E63946' : '#DCEBFF';
      glow = blood ? 'rgba(230,57,70,0.28)' : 'rgba(180,210,255,0.18)';
      visible = true;
      radius = blood ? 15 : 10;
    }
    if (!visible) return;

    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, radius * 3.4);
    g.addColorStop(0, glow);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - radius * 3.4, cy - radius * 3.4, radius * 6.8, radius * 6.8);

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(Math.round(cx), Math.round(cy), radius, 0, Math.PI * 2);
    ctx.fill();

    if (blood) {
      ctx.fillStyle = 'rgba(90,10,18,0.55)';
      ctx.beginPath();
      ctx.arc(Math.round(cx) + 4, Math.round(cy) - 2, 3, 0, Math.PI * 2);
      ctx.arc(Math.round(cx) - 5, Math.round(cy) + 3, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawClouds(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const light = world.time.light;
    const alpha = 0.1 + light * 0.2;
    for (let i = 0; i < 6; i++) {
      const base = hash01(i * 5.1) * 900;
      const drift = world.elapsed * (2 + i * 0.4);
      const x = ((base - drift - camera.x * 0.06) % 640 + 640) % 640 - 80;
      const y = 24 + hash01(i * 9.7) * 60;
      const w = 44 + hash01(i * 2.3) * 58;
      ctx.fillStyle = `rgba(255,255,255,${alpha})`;
      ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), 4);
      ctx.fillRect(Math.round(x + 8), Math.round(y - 4), Math.round(w * 0.6), 4);
      ctx.fillRect(Math.round(x + 18), Math.round(y + 4), Math.round(w * 0.7), 3);
    }
  }

  private ridge(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    parallax: number,
    baseY: number,
    amp: number,
    color: string,
    seedOffset: number,
  ): void {
    const offset = camera.x * parallax + seedOffset * 100;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, VIEW.height);
    for (let x = 0; x <= VIEW.width + 4; x += 4) {
      const wx = x + offset;
      const h =
        Math.sin(wx * 0.011) * amp +
        Math.sin(wx * 0.027 + 1.7) * amp * 0.42 +
        Math.sin(wx * 0.0047 + 0.8) * amp * 0.65;
      ctx.lineTo(x, baseY - h);
    }
    ctx.lineTo(VIEW.width, VIEW.height);
    ctx.closePath();
    ctx.fill();
  }

  private midForest(
    ctx: CanvasRenderingContext2D,
    world: World,
    camera: Camera,
    look: SkyPalette,
  ): void {
    const light = world.time.light;
    const color = shade(darken(look.tree, 0.15), light, 0.7);
    const leaf = shade(mix(look.tree, '#FFFFFF', 0.28), light, 0.72);
    const farTree = shade(darken(look.tree, 0.4), light, 0.66);

    // 远景松林剪影
    for (let i = 0; i < 44; i++) {
      const wx = i * 47 + hash01(i * 3.9) * 30;
      const x = (((wx - camera.x * 0.62) % 600) + 600) % 600 - 50;
      const h = 9 + hash01(i * 4.7) * 11;
      ctx.fillStyle = farTree;
      ctx.beginPath();
      ctx.moveTo(x, 194);
      ctx.lineTo(x + 4, 194 - h);
      ctx.lineTo(x + 8, 194);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x + 3, 194 - h * 0.4, 2, h * 0.4);
    }

    // 竹海（视差 0.45）
    const offset = camera.x * 0.45;
    for (let i = 0; i < 30; i++) {
      const wx = i * 74 + hash01(i * 4.4) * 46;
      const x = (((wx - offset) % 660) + 660) % 660 - 60;
      const h = 26 + hash01(i * 8.1) * 34;
      const baseY = 195;
      const stalks = 2 + (i % 2);
      for (let k = 0; k < stalks; k++) {
        const bx = x + k * 4;
        const bh = h - k * 5;
        ctx.fillStyle = k === 0 ? color : shade(darken(look.tree, 0.28), light, 0.72);
        ctx.fillRect(Math.round(bx), Math.round(baseY - bh), 2, Math.round(bh));
        // 竹节
        ctx.fillStyle = leaf;
        for (let n = 1; n < 4; n++) {
          ctx.fillRect(Math.round(bx), Math.round(baseY - (bh * n) / 4), 2, 1);
        }
        // 竹叶簇
        const sway = Math.sin(world.elapsed * 0.9 + i + k) * 1.2;
        ctx.fillStyle = leaf;
        ctx.fillRect(Math.round(bx - 3 + sway), Math.round(baseY - bh + 5), 4, 2);
        ctx.fillRect(Math.round(bx + 2 + sway), Math.round(baseY - bh + 12), 4, 2);
        ctx.fillRect(Math.round(bx - 4 + sway), Math.round(baseY - bh + 20), 3, 2);
        ctx.fillRect(Math.round(bx + 2 + sway), Math.round(baseY - bh + 27), 3, 1);
      }
    }

    // 薄雾
    ctx.fillStyle = `rgba(230,240,238,${0.05 + (1 - light) * 0.02})`;
    ctx.fillRect(0, 186, VIEW.width, 10);
  }

  private ground(
    ctx: CanvasRenderingContext2D,
    world: World,
    camera: Camera,
    look: SkyPalette,
  ): void {
    const light = world.time.light;
    const winter = world.time.season === 'winter';
    const grassBase = winter ? '#D8E4EC' : look.grass;
    const grassFar = shade(mix(grassBase, '#FFFFFF', 0.2), light, 0.55);
    const grassMid = shade(grassBase, light, 0.42);
    const soil = winter ? '#AFC3D2' : shade('#4A362A', light, 0.45);
    const bush = shade(darken(grassBase, 0.3), light, 0.5);
    const blade = winter ? '#EAF3F8' : shade(mix(grassBase, '#FFFFFF', 0.35), light, 0.38);

    // 远坡草甸
    ctx.fillStyle = grassFar;
    ctx.fillRect(0, 185, VIEW.width, 10);
    // 主草地
    ctx.fillStyle = grassMid;
    ctx.fillRect(0, 193, VIEW.width, 11);
    // 岸沿土壤
    ctx.fillStyle = soil;
    ctx.fillRect(0, 202, VIEW.width, 3);
    ctx.fillStyle = shade(darken(grassBase, 0.4), light, 0.55);
    ctx.fillRect(0, VIEW.groundY - 1, VIEW.width, 1);

    // 灌木与野花（随镜头 1:1 移动）
    const span = VIEW.width + 90;
    for (let i = 0; i < 46; i++) {
      const wx = i * 37 + hash01(i * 3.7) * 26;
      const x = (((wx - camera.x) % span) + span) % span - 45;
      const y = 195 + Math.floor(hash01(i * 5.3) * 5);
      const s = 3 + Math.floor(hash01(i * 7.9) * 4);
      ctx.fillStyle = bush;
      ctx.fillRect(x, y, s, 3);
      ctx.fillRect(x + 1, y - 1, s - 1, 1);
      if (hash01(i * 9.1) > 0.72) {
        ctx.fillStyle = winter ? '#FFFFFF' : hash01(i * 2.2) > 0.5 ? '#F2D06B' : '#D98CA4';
        ctx.fillRect(x + 2, y - 2, 1, 1);
      }
    }

    // 草叶（贴近水岸）
    const start = Math.floor(camera.leftEdge / 9) * 9 - 20;
    for (let wx = start; wx < camera.rightEdge + 20; wx += 9) {
      const sx = Math.round(wx - camera.x + VIEW.width / 2);
      const h = 2 + Math.floor(hash01(wx * 0.37) * 4);
      const lean = hash01(wx * 0.91) > 0.5 ? 1 : -1;
      ctx.fillStyle = blade;
      ctx.fillRect(sx, VIEW.groundY - 2 - h, 1, h);
      ctx.fillRect(sx + lean, VIEW.groundY - 3 - h, 1, 2);
      if (h > 4) ctx.fillRect(sx - lean, VIEW.groundY - 1 - h, 1, 1);
    }

    // 岸边碎石
    for (let i = 0; i < 26; i++) {
      const wx = i * 19 + hash01(i * 3.7) * 12;
      const sx = Math.round(wx - camera.x + VIEW.width / 2);
      if (sx < -4 || sx > VIEW.width + 4) continue;
      ctx.fillStyle = winter ? '#C9D8E4' : 'rgba(40,48,44,0.4)';
      ctx.fillRect(sx, VIEW.groundY - 1 - Math.floor(hash01(i) * 2), 2, 1);
    }
  }

  /** 灵湖水面 + 主景实时倒影 + 前景芦苇 */
  drawWater(
    ctx: CanvasRenderingContext2D,
    reflect: HTMLCanvasElement,
    world: World,
    camera: Camera,
  ): void {
    const top = VIEW.groundY;
    const light = world.time.light;
    const winter = world.time.season === 'winter';
    const waterTop = winter ? mix('#3E6272', '#0A1024', (1 - light) * 0.7) : mix('#2E5A66', '#0A1024', (1 - light) * 0.75);
    const waterBottom = winter
      ? mix('#274A5E', '#080C14', (1 - light) * 0.7)
      : mix('#17333A', '#080C14', (1 - light) * 0.75);
    const grad = ctx.createLinearGradient(0, top, 0, VIEW.height);
    grad.addColorStop(0, waterTop);
    grad.addColorStop(1, waterBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, top, VIEW.width, VIEW.height - top);

    // 倒影条带
    const strips = 17;
    const h = 4;
    for (let i = 0; i < strips; i++) {
      const sy = Math.round((i * (reflect.height - h)) / Math.max(1, strips - 1));
      const dy = top + i * h;
      const wave = Math.sin(i * 0.55 + world.elapsed * 1.7) * 1.7 + Math.sin(i * 0.21 - world.elapsed * 1.1) * 1.1;
      ctx.globalAlpha = Math.max(0.06, 0.5 - i * 0.024);
      ctx.drawImage(reflect, 0, sy, reflect.width, h, Math.round(wave), dy, VIEW.width, h);
    }
    ctx.globalAlpha = 1;

    // 水面高光
    for (let i = 0; i < 14; i++) {
      const y = top + 3 + i * 4.4;
      const wave = Math.sin(world.elapsed * 1.3 + i * 0.6) * 14;
      ctx.fillStyle = `rgba(220,240,238,${0.045 + (1 - world.time.light) * 0.02})`;
      ctx.fillRect(30 + wave + i * 7, Math.round(y), 26 - i, 1);
    }

    // 前景芦苇
    const offset = camera.x * 1;
    for (let i = 0; i < 18; i++) {
      const wx = i * 53 + hash01(i * 2.9) * 30;
      const sx = ((wx - offset) % 540 + 540) % 540 - 30;
      const h = 12 + hash01(i * 6.1) * 16;
      ctx.strokeStyle = 'rgba(18,26,24,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, VIEW.groundY + 2);
      ctx.quadraticCurveTo(sx + 3, VIEW.groundY - h * 0.6, sx + 6, VIEW.groundY - h);
      ctx.stroke();
      ctx.fillStyle = 'rgba(60,72,50,0.5)';
      ctx.fillRect(sx + 5, VIEW.groundY - h - 1, 2, 3);
    }
  }

  drawVignette(ctx: CanvasRenderingContext2D): void {
    const g = ctx.createRadialGradient(VIEW.width / 2, VIEW.height / 2, 100, VIEW.width / 2, VIEW.height / 2, 300);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(6,10,16,0.42)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
}
