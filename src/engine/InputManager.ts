/**
 * 键盘 / 手柄统一输入抽象。
 * v0.2：增加按键释放边沿、按住时长查询、Gamepad API 映射与 Dual-Rumble 震动。
 */
import { TUNING } from '../config/tuning';

export type Action = 'left' | 'right' | 'run' | 'down' | 'up' | 'pause' | 'confirm' | 'teleport';

const KEY_MAP: Record<string, Action> = {
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'run',
  ShiftRight: 'run',
  KeyS: 'down',
  ArrowDown: 'down',
  Space: 'down',
  KeyW: 'up',
  ArrowUp: 'up',
  KeyT: 'teleport',
  Escape: 'pause',
  KeyP: 'pause',
  Enter: 'confirm',
};

interface GamepadMapping {
  left: boolean;
  right: boolean;
  run: boolean;
  down: boolean;
  up: boolean;
  teleport: boolean;
}

export class InputManager {
  private down = new Set<Action>();
  private pressed = new Set<Action>();
  private released = new Set<Action>();
  private downAt = new Map<Action, number>();
  private virtualDown = new Set<Action>();
  private virtualPressed = new Set<Action>();
  private virtualReleased = new Set<Action>();
  private gamepadValid = false;
  private gamepadPrev: GamepadMapping = {
    left: false,
    right: false,
    run: false,
    down: false,
    up: false,
    teleport: false,
  };
  private gamepadPauseEdge = false;
  /** v0.3：暂停菜单可关闭手柄震动 */
  vibrationEnabled = true;

  private onKeyDown = (e: KeyboardEvent): void => {
    const action = KEY_MAP[e.code];
    if (!action) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!this.down.has(action)) {
      this.pressed.add(action);
      this.downAt.set(action, performance.now());
    }
    this.down.add(action);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const action = KEY_MAP[e.code];
    if (!action) return;
    if (!this.down.has(action)) return;
    this.down.delete(action);
    this.released.add(action);
    this.downAt.delete(action);
  };

  private onBlur = (): void => {
    this.down.clear();
    this.pressed.clear();
    this.released.clear();
    this.downAt.clear();
    this.virtualDown.clear();
    this.virtualPressed.clear();
    this.virtualReleased.clear();
    this.gamepadPrev = { left: false, right: false, run: false, down: false, up: false, teleport: false };
  };

  attach(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.onBlur();
  }

  /** 每渲染帧调用一次：轮询手柄并生成虚拟按键边沿 */
  pollGamepad(): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads.length > 0 ? pads[0] : null;
    this.gamepadValid = !!pad && pad.connected;
    if (!pad) {
      if (
        this.gamepadPrev.left ||
        this.gamepadPrev.right ||
        this.gamepadPrev.down ||
        this.gamepadPrev.up ||
        this.gamepadPrev.teleport
      ) {
        this.applyGamepad({
          left: false,
          right: false,
          run: false,
          down: false,
          up: false,
          teleport: false,
        });
      }
      return;
    }

    const dead = TUNING.inputFeel.gamepadDeadzone;
    const axis = pad.axes[0] ?? 0;
    const left = axis < -dead || !!pad.buttons[14]?.pressed;
    const right = axis > dead || !!pad.buttons[15]?.pressed;
    const run =
      !!pad.buttons[4]?.pressed ||
      !!pad.buttons[5]?.pressed ||
      Math.abs(axis) > TUNING.inputFeel.gamepadSprintStickThreshold;
    // A / Cross 投石；X / Square 灵兽神通；Y / Triangle 灵脉传送
    const down = !!pad.buttons[0]?.pressed || !!pad.buttons[13]?.pressed;
    const up = !!pad.buttons[2]?.pressed;
    const teleport = !!pad.buttons[3]?.pressed;

    this.applyGamepad({ left, right, run, down, up, teleport });

    const start = pad.buttons[9];
    if (start && start.pressed && !this.gamepadStartPrev) this.gamepadPauseEdge = true;
    this.gamepadStartPrev = !!start?.pressed;
  }

  private gamepadStartPrev = false;

  private applyGamepad(next: GamepadMapping): void {
    const map: [Action, boolean, boolean][] = [
      ['left', this.gamepadPrev.left, next.left],
      ['right', this.gamepadPrev.right, next.right],
      ['run', this.gamepadPrev.run, next.run],
      ['down', this.gamepadPrev.down, next.down],
      ['up', this.gamepadPrev.up, next.up],
      ['teleport', this.gamepadPrev.teleport, next.teleport],
    ];
    for (const [action, prev, cur] of map) {
      if (cur && !prev) {
        this.virtualPressed.add(action);
        this.virtualDown.add(action);
      } else if (!cur && prev) {
        this.virtualDown.delete(action);
        this.virtualReleased.add(action);
      }
    }
    this.gamepadPrev = next;
  }

  isDown(action: Action): boolean {
    return this.down.has(action) || this.virtualDown.has(action);
  }

  wasPressed(action: Action): boolean {
    return this.pressed.has(action) || this.virtualPressed.has(action);
  }

  wasReleased(action: Action): boolean {
    return this.released.has(action) || this.virtualReleased.has(action);
  }

  /** 键盘按住时长（毫秒）；手柄返回 0 */
  holdMs(action: Action): number {
    const at = this.downAt.get(action);
    if (at === undefined) return 0;
    return Math.max(0, performance.now() - at);
  }

  consumeGamepadPause(): boolean {
    if (!this.gamepadPauseEdge) return false;
    this.gamepadPauseEdge = false;
    return true;
  }

  get hasGamepad(): boolean {
    return this.gamepadValid;
  }

  /** Dual-Rumble：投满槽位轻震、金符/金印强震；可在暂停菜单关闭 */
  vibrate(strong: number, durationMs: number): void {
    if (!this.vibrationEnabled) return;
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads.length > 0 ? pads[0] : null;
    const actuator = pad?.vibrationActuator as
      | { playEffect?: (type: string, params: Record<string, number>) => Promise<unknown> }
      | undefined;
    if (!actuator?.playEffect) return;
    try {
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: durationMs,
        weakMagnitude: Math.min(1, strong * 0.35),
        strongMagnitude: Math.min(1, strong),
      });
    } catch {
      /* 忽略不支持的手柄 */
    }
  }

  /** 每逻辑帧末调用，清除单帧边沿 */
  endFrame(): void {
    this.pressed.clear();
    this.released.clear();
    this.virtualPressed.clear();
    this.virtualReleased.clear();
  }

  clear(): void {
    this.down.clear();
    this.pressed.clear();
    this.released.clear();
    this.downAt.clear();
    this.virtualDown.clear();
    this.virtualPressed.clear();
    this.virtualReleased.clear();
  }
}
