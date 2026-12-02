import { VIEW } from '../config/balance';
import { TUNING } from '../config/tuning';
import { clamp } from './rng';

interface ShakeState {
  amplitude: number;
  remaining: number;
  duration: number;
}

/** 横向平滑跟随相机 + 前瞻目标 + 边界钳制 + 预设震屏 */
export class Camera {
  x = 0;
  offsetY = 0;
  /** 无障碍：关闭屏幕震动 */
  shakeEnabled = true;

  private shake: ShakeState = { amplitude: 0, remaining: 0, duration: 0 };
  private shakeX = 0;
  private shakeY = 0;
  private seed = 1;

  reset(x: number): void {
    const half = VIEW.width / 2;
    this.x = clamp(x, VIEW.worldMinX + half, VIEW.worldMaxX - half);
    this.shake = { amplitude: 0, remaining: 0, duration: 0 };
    this.shakeX = 0;
    this.shakeY = 0;
  }

  update(targetX: number, dt: number, instant = false): void {
    const half = VIEW.width / 2;
    const target = clamp(targetX, VIEW.worldMinX + half, VIEW.worldMaxX - half);
    if (instant) {
      this.x = target;
    } else {
      // 临界阻尼一阶插值：帧率无关，转向时平滑而不过冲
      const k = 1 - Math.exp(-TUNING.cameraAndJuice.cameraLerpSpeed * dt);
      this.x += (target - this.x) * k;
      this.x = clamp(this.x, VIEW.worldMinX + half, VIEW.worldMaxX - half);
    }

    if (this.shake.remaining > 0) {
      this.shake.remaining = Math.max(0, this.shake.remaining - dt);
      const t = this.shake.duration > 0 ? this.shake.remaining / this.shake.duration : 0;
      const falloff = t * t;
      this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
      const nx = ((this.seed >>> 8) / 0x7fffff) * 2 - 1;
      this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
      const ny = ((this.seed >>> 8) / 0x7fffff) * 2 - 1;
      this.shakeX = nx * this.shake.amplitude * falloff;
      this.shakeY = ny * this.shake.amplitude * 0.5 * falloff;
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  addShake(amount: number): void {
    this.addShakePreset({ amplitudePx: amount, durationMs: 160 });
  }

  /** 预设震屏：幅度/时长来自 tuning_params_v0_2.json */
  addShakePreset(preset: { amplitudePx: number; durationMs: number }): void {
    if (!this.shakeEnabled || preset.amplitudePx <= 0) return;
    const duration = preset.durationMs / 1000;
    if (preset.amplitudePx >= this.shake.amplitude || this.shake.remaining <= 0) {
      this.shake = { amplitude: preset.amplitudePx, remaining: duration, duration };
    } else {
      this.shake.remaining = Math.max(this.shake.remaining, duration);
    }
  }

  get shakeOffset(): number {
    return this.shakeX;
  }

  get shakeOffsetY(): number {
    return this.shakeY;
  }

  get shakeActive(): boolean {
    return this.shake.remaining > 0;
  }

  /** 世界坐标 → 屏幕坐标 */
  screenX(worldX: number): number {
    return worldX - this.x + VIEW.width / 2 + this.shakeX;
  }

  get leftEdge(): number {
    return this.x - VIEW.width / 2;
  }

  get rightEdge(): number {
    return this.x + VIEW.width / 2;
  }
}
