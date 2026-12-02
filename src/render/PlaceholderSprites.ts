import manifestRaw from '../config/assets_manifest.json';

export interface AssetSpec {
  id: string;
  category: string;
  name: string;
  src?: string;
  frameWidth: number;
  frameHeight: number;
  sheetWidth?: number;
  sheetHeight?: number;
  frameCount?: number;
  placeholderColor?: string;
  accentColor?: string;
  eyeColor?: string;
  badge?: string;
  variants?: string[];
  animations?: Record<string, number[]>;
  priority?: string;
  status?: string;
}

const manifest = manifestRaw as unknown as { assets: AssetSpec[] };

export const ASSETS: Record<string, AssetSpec> = {};
for (const a of manifest.assets) ASSETS[a.id] = a;

export function assetSpec(id: string): AssetSpec | undefined {
  return ASSETS[id];
}

export function assetColor(id: string, fallback = '#8D7B68'): string {
  return ASSETS[id]?.placeholderColor ?? fallback;
}

/** 像素风描边矩形（底部对齐 pivot 0.5,1.0） */
export function pxRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** 带 1px 深色描边的色块 */
export function outlinedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  outline = 'rgba(8,12,20,0.55)',
): void {
  pxRect(ctx, x, y, w, h, outline);
  pxRect(ctx, x + 1, y + 1, w - 2, h - 2, color);
}

export function pxLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  width = 1,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(Math.round(x0) + 0.5, Math.round(y0) + 0.5);
  ctx.lineTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5);
  ctx.stroke();
}

export function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const to = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function mix(hexA: string, hexB: string, t: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k);
}

export function lighten(hex: string, amount: number): string {
  return mix(hex, '#FFFFFF', amount);
}

export function darken(hex: string, amount: number): string {
  return mix(hex, '#080C14', amount);
}
