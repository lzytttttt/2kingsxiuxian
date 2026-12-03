import type { ToastKind } from './types';

export type SfxName =
  | 'coin'
  | 'coinDropped'
  | 'build'
  | 'buildDone'
  | 'upgrade'
  | 'sword'
  | 'hit'
  | 'dusk'
  | 'bloodMoon'
  | 'dawn'
  | 'hurt'
  | 'crownLost'
  | 'crownBack'
  | 'portalBreak'
  | 'talisman'
  | 'error'
  | 'victory'
  | 'defeat'
  | 'eat'
  | 'harvest'
  | 'skid'
  | 'graze'
  | 'purseFull'
  | 'thunder'
  | 'talismanWave'
  | 'forge'
  | 'rebalance'
  | 'spawn'
  | 'crossbow'
  | 'skill';

export interface SfxEvent {
  type: 'sfx';
  name: SfxName;
  /** 世界坐标，用于简单声像/音量衰减；缺省为全局 */
  x?: number;
}

export interface ToastEvent {
  type: 'toast';
  text: string;
  kind: ToastKind;
}

export interface ShakeEvent {
  type: 'shake';
  amount: number;
  durationMs?: number;
}

export interface RumbleEvent {
  type: 'rumble';
  strong: number;
  durationMs: number;
}

export type GameEvent = SfxEvent | ToastEvent | ShakeEvent | RumbleEvent;

type Handler = (event: GameEvent) => void;

/** 强类型内部事件总线：系统通过它触发音效 / 震动 / 提示 */
export class EventBus {
  private handlers = new Set<Handler>();

  on(handler: Handler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  emit(event: GameEvent): void {
    for (const h of this.handlers) h(event);
  }

  sfx(name: SfxName, x?: number): void {
    if (x === undefined) this.emit({ type: 'sfx', name });
    else this.emit({ type: 'sfx', name, x });
  }

  toast(text: string, kind: ToastKind = 'info'): void {
    this.emit({ type: 'toast', text, kind });
  }

  shake(amount: number, durationMs = 160): void {
    this.emit({ type: 'shake', amount, durationMs });
  }

  rumble(strong: number, durationMs: number): void {
    this.emit({ type: 'rumble', strong, durationMs });
  }
}
