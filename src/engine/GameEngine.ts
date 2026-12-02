import { SynthAudioEngine } from '../audio/SynthAudioEngine';
import { DAY, PHASE_LABEL, PLAYER, SEASON_BY_ID, VIEW } from '../config/balance';
import { TUNING, exportTuningJson } from '../config/tuning';
import { PixelRenderer, type FocusInfo } from '../render/PixelRenderer';
import { Camera } from './Camera';
import { EventBus, type GameEvent } from './EventBus';
import { InputManager } from './InputManager';
import type { AccessibilitySettings, GameStatus, HudSnapshot, Telemetry, World } from './types';
import { addToast, countRole, createWorld, getStructure, requiredPortalIds, spawnCoin } from './WorldState';
import { seasonDayForDay, seasonForDay, updateTime } from './systems/DayNightSystem';
import { beginNight, checkOutcome, dawnRetreat, tickBoat, updateEnemies } from './systems/CombatWaveSystem';
import { updateBuildings, startTribulation, type InteractTarget } from './systems/BuildingSystem';
import { updateDisciples, updateWildlife } from './systems/DiscipleAISystem';
import { updateCoins, updateTools } from './systems/EconomySystem';
import { updatePlayer } from './systems/PlayerSystem';
import { updateProjectiles } from './systems/CombatCore';
import { clearSave, hasSave, inheritWorld, loadWorld, saveWorld } from './systems/SaveLoadSystem';
import { updateGuide } from './WorldState';

const FIXED_DT = 1 / 60;

function phaseRange(phase: string): [number, number] {
  switch (phase) {
    case 'dawn':
      return [0, DAY.dawn];
    case 'day':
      return [DAY.dawn, DAY.daylight];
    case 'dusk':
      return [DAY.daylight, DAY.daylight + DAY.dusk];
    default:
      return [DAY.daylight + DAY.dusk, DAY.length];
  }
}

function updateVfx(world: World, dt: number): void {
  for (let i = world.vfx.length - 1; i >= 0; i--) {
    const v = world.vfx[i]!;
    v.life -= dt;
    if (v.gravity !== 0) v.vy += v.gravity * dt;
    v.x += v.vx * dt;
    v.y += v.vy * dt;
    if (v.life <= 0) world.vfx.splice(i, 1);
  }
}

export class GameEngine {
  world: World;
  camera = new Camera();
  input = new InputManager();
  bus = new EventBus();
  renderer: PixelRenderer;
  audio = new SynthAudioEngine();

  private canvas: HTMLCanvasElement;
  private raf = 0;
  private lastTime = 0;
  private accumulator = 0;
  private listeners = new Set<() => void>();
  private snapshot: HudSnapshot;
  private lastSignature = '';
  private focusTarget: InteractTarget | null = null;
  private pendingSave = false;
  private saveExists = false;
  private started = false;
  private frameTimes: number[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new PixelRenderer(canvas);
    this.world = createWorld();
    this.world.status = 'title';
    this.world.time.phaseTime = 46;
    this.world.time.phase = 'day';
    this.world.time.light = 1;
    this.world.guide.active = false;
    this.world.player.x = -40;
    this.world.cameraX = -40;
    this.camera.reset(0);
    this.saveExists = hasSave();

    this.bus.on((event: GameEvent) => this.handleEvent(event));

    this.snapshot = this.buildSnapshot();
    this.lastSignature = this.signature(this.snapshot);
  }

  private handleEvent(event: GameEvent): void {
    switch (event.type) {
      case 'sfx': {
        const dist = event.x === undefined ? 0 : Math.abs(event.x - this.world.player.x);
        this.audio.play(event.name, dist);
        break;
      }
      case 'toast':
        addToast(this.world, event.text, event.kind);
        break;
      case 'shake':
        this.camera.addShakePreset({
          amplitudePx: event.amount,
          durationMs: event.durationMs ?? 160,
        });
        break;
      case 'rumble':
        this.input.vibrate(event.strong, event.durationMs);
        break;
      default:
        break;
    }
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.input.attach();
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.started = false;
    this.input.detach();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.listeners.clear();
  }

  private onVisibility = (): void => {
    if (document.visibilityState === 'hidden' && this.world.status === 'playing') {
      saveWorld(this.world);
      this.saveExists = true;
    }
  };

  private frame = (timestamp: number): void => {
    const dtRaw = (timestamp - this.lastTime) / 1000;
    const dt = Math.min(0.1, Number.isFinite(dtRaw) ? Math.max(0, dtRaw) : 0);
    this.lastTime = timestamp;
    this.frameTimes.push(dt * 1000);
    if (this.frameTimes.length > 240) this.frameTimes.shift();

    this.input.pollGamepad();
    if (this.input.consumeGamepadPause()) {
      if (this.world.status === 'playing' || this.world.status === 'paused') this.togglePause();
    }

    const w = this.world;
    this.camera.shakeEnabled = w.settings.screenShake;
    if (w.status === 'playing') {
      this.accumulator += dt * w.time.timeScale;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 8 && w.status === 'playing') {
        this.step(FIXED_DT);
        // 按键的「刚按下」状态由第一个逻辑帧消费；无逻辑帧时保留到下一帧，避免高速刷新下丢输入
        this.input.endFrame();
        this.accumulator -= FIXED_DT;
        steps += 1;
      }
      if (steps >= 8) this.accumulator = 0;
    } else {
      this.accumulator = 0;
      this.input.endFrame();
    }

    const sprinting = w.player.mount === 'run';
    const lookAhead = sprinting
      ? TUNING.cameraAndJuice.lookAheadRunPx
      : TUNING.cameraAndJuice.lookAheadWalkPx;
    const camTarget = w.status === 'title' ? 0 : w.player.x + w.player.facing * lookAhead;
    this.camera.update(camTarget, dt, w.status === 'title');
    w.cameraX = this.camera.x;
    this.renderer.render(w, this.camera, this.focusInfo());
    this.publish();

    this.raf = requestAnimationFrame(this.frame);
  };

  private step(dt: number): void {
    const w = this.world;
    const bus = this.bus;

    this.tickToasts(dt);
    if (w.hitstop > 0) {
      w.hitstop = Math.max(0, w.hitstop - dt);
      return;
    }

    const events = updateTime(w, dt, bus);
    if (events.newDay) {
      dawnRetreat(w);
      this.pendingSave = true;
    }
    if (events.enteredNight) beginNight(w, bus);

    const focus = updatePlayer(w, dt, this.input, bus);
    this.focusTarget = focus;

    updateBuildings(w, dt, bus);
    updateDisciples(w, dt, bus);
    updateEnemies(w, dt, bus);
    updateWildlife(w, dt, bus);
    updateCoins(w, dt, bus);
    updateTools(w, dt);
    updateProjectiles(w, dt, bus);
    updateVfx(w, dt);
    updateGuide(w, dt);
    tickBoat(w, dt);

    const before = w.status;
    checkOutcome(w, bus);
    if (before === 'playing' && w.status !== 'playing') {
      this.onGameEnd(w.status);
    }

    if (this.pendingSave) {
      this.pendingSave = false;
      this.saveExists = saveWorld(w) || this.saveExists;
    }
  }

  private onGameEnd(status: GameStatus): void {
    if (status === 'victory') {
      this.audio.play('victory');
      clearSave();
      this.saveExists = false;
    } else if (status === 'defeat') {
      this.audio.play('defeat');
      clearSave();
      this.saveExists = false;
    }
  }

  private tickToasts(dt: number): void {
    const toasts = this.world.toasts;
    for (let i = toasts.length - 1; i >= 0; i--) {
      const t = toasts[i]!;
      t.ttl -= dt;
      if (t.ttl <= 0) toasts.splice(i, 1);
    }
  }

  private focusInfo(): FocusInfo | null {
    const f = this.focusTarget;
    if (!f) return null;
    const w = this.world;
    const vagrantNear = w.disciples.some(
      (d) => !d.gone && d.role === 'vagrant' && Math.abs(d.x - w.player.x) < 90,
    );
    if (vagrantNear) return null;
    const holdCost = f.holdCost > 0 ? f.holdCost : 0;
    return {
      id: f.id,
      cost: f.cost,
      fed: f.fed,
      enabled: f.enabled,
      label: f.label,
      warn: f.warn,
      priority: f.priority,
      hold: w.player.sanctuaryHold,
      holdCost,
      scale: w.settings.largePrompts ? 1.5 : 1,
    };
  }

  // ───────────────────────── 公共 API ─────────────────────────
  newGame(): void {
    this.audio.init();
    clearSave();
    this.saveExists = false;
    this.world = createWorld();
    this.world.status = 'playing';
    this.primeOpening(this.world);
    this.camera.reset(this.world.player.x);
    this.focusTarget = null;
    this.accumulator = 0;
  }

  /** 新局从白昼开始，避免玩家在破晓暗光中误判场景 */
  private primeOpening(world: World): void {
    world.time.phase = 'day';
    world.time.phaseTime = 18;
    world.time.light = 1;
  }

  continueGame(): boolean {
    const loaded = loadWorld();
    if (!loaded) return false;
    this.audio.init();
    loaded.status = 'playing';
    this.world = loaded;
    this.camera.reset(this.world.player.x);
    this.focusTarget = null;
    this.accumulator = 0;
    return true;
  }

  restart(mode: 'fresh' | 'inherit'): void {
    const old = this.world;
    this.audio.init();
    clearSave();
    this.saveExists = false;
    if (mode === 'inherit') {
      this.world = inheritWorld(old);
    } else {
      this.world = createWorld();
    }
    this.world.status = 'playing';
    this.primeOpening(this.world);
    this.camera.reset(this.world.player.x);
    this.focusTarget = null;
    this.accumulator = 0;
    this.bus.toast(mode === 'inherit' ? '道统轮回，依残垣再起' : '重开青云初境', 'good');
  }

  togglePause(): void {
    const w = this.world;
    if (w.status === 'playing') {
      w.status = 'paused';
      this.saveExists = saveWorld(w) || this.saveExists;
    } else if (w.status === 'paused') {
      w.status = 'playing';
      this.audio.init();
    }
  }

  setPaused(paused: boolean): void {
    if (paused && this.world.status === 'playing') this.world.status = 'paused';
    else if (!paused && this.world.status === 'paused') this.world.status = 'playing';
  }

  saveNow(): boolean {
    const ok = saveWorld(this.world);
    if (ok) this.saveExists = true;
    this.bus.toast(ok ? '已存档于黎明记忆' : '存档失败（浏览器限制）', ok ? 'good' : 'bad');
    return ok;
  }

  hasSave(): boolean {
    return this.saveExists;
  }

  toggleMute(): void {
    this.audio.setMuted(!this.audio.muted);
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  unlockAudio(): void {
    this.audio.init();
  }

  setSpeed(speed: number): void {
    this.world.time.timeScale = speed;
  }

  setSetting(key: keyof AccessibilitySettings, value: boolean): void {
    this.world.settings[key] = value;
    if (key === 'screenShake') this.camera.shakeEnabled = value;
    this.bus.toast(
      key === 'screenShake'
        ? `屏幕震动：${value ? '开启' : '关闭'}`
        : key === 'bloodFlash'
          ? `血月强红闪：${value ? '开启' : '关闭'}`
          : `交互槽位提示：${value ? '放大 1.5x' : '标准'}`,
      'info',
    );
  }

  /** 导出当前热调参数（供策划粘贴回 tuning_params_v0_2.json） */
  exportTuning(): string {
    const json = exportTuningJson();
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(json).catch(() => undefined);
    }
    this.bus.toast('调参 JSON 已复制到剪贴板', 'good');
    return json;
  }

  getTelemetry(): Telemetry {
    const times = this.frameTimes.slice().sort((a, b) => a - b);
    const avg = times.length > 0 ? times.reduce((s, v) => s + v, 0) / times.length : 0;
    const p99 = times.length > 0 ? times[Math.min(times.length - 1, Math.floor(times.length * 0.99))]! : 0;
    return {
      fps: avg > 0 ? Math.round(1000 / avg) : 0,
      p99FrameMs: Math.round(p99 * 10) / 10,
      avgFrameMs: Math.round(avg * 10) / 10,
      entityCount:
        this.world.enemies.length + this.world.disciples.length + this.world.coins.length + this.world.vfx.length,
      slotRefunds: this.world.stats.slotRefunds,
      discipleDeaths: this.world.stats.discipleDeaths,
      rebalances: this.world.stats.rebalances,
    };
  }

  debugGiveStones(n = 20): void {
    for (let i = 0; i < n; i++) {
      if (this.world.bag < this.world.bagCap) this.world.bag += 1;
      else spawnCoin(this.world, this.world.player.x + (Math.random() - 0.5) * 24, VIEW.groundY - 26, 1);
    }
    this.bus.toast(`调试：赐予 ${n} 枚灵石`, 'good');
  }

  debugBloodMoon(): void {
    this.world.time.bloodMoonNext = true;
    this.bus.toast('调试：今夜血煞天劫', 'warn');
  }

  debugNextSeason(): void {
    const w = this.world;
    const day = w.time.day;
    const next = day + (DAY.daysPerSeason - ((day - 1) % DAY.daysPerSeason));
    w.time.day = next;
    w.time.season = seasonForDay(next);
    w.time.seasonDay = seasonDayForDay(next);
    w.time.phaseTime = 20;
    w.time.phase = 'day';
    this.bus.toast(`调试：跳转至 ${SEASON_BY_ID(w.time.season).name}`, 'info');
  }

  debugDestroyPortals(): void {
    for (const id of requiredPortalIds()) {
      const s = getStructure(this.world, id);
      if (s && !s.destroyed) {
        s.hp = 0;
        s.destroyed = true;
        s.level = 0;
        s.variant = 'ruin';
        this.world.stats.portalsDestroyed += 1;
      }
    }
    this.world.time.bloodMoonNext = true;
    this.bus.toast('调试：东侧魔隙尽数摧毁', 'good');
  }

  debugCompleteBoat(): void {
    const b = this.world.boat;
    b.keel = true;
    b.plankCoins = 20;
    b.built = true;
    b.buildTime = 0;
    this.bus.toast('调试：灵舟修复完毕', 'good');
  }

  debugTribulation(): void {
    const hall = getStructure(this.world, 'sect_hall');
    if (hall) {
      this.world.hallLit = true;
      hall.level = 3;
      this.world.hallLevel = 3;
    }
    startTribulation(this.world, this.bus);
  }

  debugDamageWall(id: string, ratio = 0.2): void {
    const s = getStructure(this.world, id);
    if (!s || s.kind !== 'wall') return;
    s.hp = Math.max(1, Math.round(s.maxHp * ratio));
    this.bus.toast(`调试：${id} 血量降至 ${Math.round(s.hp)}`, 'warn');
  }

  // ───────────────────────── 快照 ─────────────────────────
  getSnapshot = (): HudSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private publish(): void {
    const snap = this.buildSnapshot();
    const sig = this.signature(snap);
    if (sig !== this.lastSignature) {
      this.lastSignature = sig;
      this.snapshot = snap;
      for (const l of this.listeners) l();
    }
  }

  private buildSnapshot(): HudSnapshot {
    const w = this.world;
    const t = w.time;
    const [ps, pe] = phaseRange(t.phase);
    const focus = this.focusTarget;
    const vagrantNear = w.disciples.some(
      (d) => !d.gone && d.role === 'vagrant' && Math.abs(d.x - w.player.x) < 90,
    );
    let hint = '';
    if (w.status === 'playing') {
      if (!w.player.crown) hint = '护道金印遗落在地，速速赶回拾取！';
      else if (vagrantNear) hint = '身旁有凡尘散修：投下 1 灵石即可点化入宗';
      else if (focus) {
        hint =
          focus.holdCost > 0
            ? `${focus.label} · 按住 ${focus.holdCost.toFixed(1)} 秒确认`
            : focus.enabled
              ? `${focus.label} · 需 ${focus.cost} 灵石（袋中 ${w.bag}）`
              : `${focus.label} · ${focus.reason}`;
      } else if (w.bag >= w.bagCap) {
        hint = '储物袋已满，多余灵石会坠地';
      } else if (w.tutorialStep === 0) {
        hint = '行至聚灵火坛，按住 S / ↓ 投入 3 灵石点燃';
      } else if (w.tutorialStep === 1) {
        hint =
          w.bag <= 2
            ? '灵石见底：东西林间各藏一只灵石宝箱，先补给出'
            : '在徘徊散修身旁投下 1 灵石，点化为外门杂役';
      } else if (w.tutorialStep === 2) {
        if (w.hallLevel < 1) {
          hint =
            w.bag >= 6
              ? '回到火坛投入 6 灵石，将主殿升为青木山门'
              : '主殿升级需 6 灵石：沿林间寻找灵石宝箱补给';
        } else {
          hint = '杂役会自行领取法器；前往 ±520 土堆营造阵墙';
        }
      } else if (w.time.phase === 'dusk') {
        hint = '暮鼓已响：弟子回撤，御剑弟子登台守夜';
      } else if (w.time.phase === 'night') {
        hint = '魔潮来袭：守住阵墙，护道金印不可失';
      } else {
        hint = 'A / D 巡山 · Shift 疾驰 · S 投石建造 · W 神驹踏云';
      }
    }

    let boatStage = 'wreck';
    let boatProgress = 0;
    const b = w.boat;
    if (b.activated) boatStage = 'launched';
    else if (b.atDock) boatStage = 'dock';
    else if (b.pushed) boatStage = 'pushed';
    else if (b.built) boatStage = 'ready';
    else if (b.keel) boatStage = 'keel';
    boatProgress = Math.min(
      1,
      ((b.keel ? 10 : 0) + b.plankCoins + (b.built ? 20 - b.plankCoins : 0) + (b.pushed ? 2 : 0) + (b.activated ? 10 : 0)) / 42,
    );

    const portalsLeft = requiredPortalIds().filter((id) => getStructure(w, id)?.destroyed !== true).length;

    return {
      status: w.status,
      day: t.day,
      season: t.season,
      seasonName: SEASON_BY_ID(t.season).name,
      phase: t.phase,
      phaseLabel: PHASE_LABEL[t.phase] ?? '',
      phaseProgress: Math.max(0, Math.min(1, (t.phaseTime - ps) / (pe - ps))),
      secondsLeftInPhase: Math.max(0, pe - t.phaseTime),
      bloodMoonTonight: t.bloodMoonNext || t.bloodMoon,
      stones: w.bag,
      bagCap: w.bagCap,
      bank: w.bank,
      hallLevel: w.hallLevel,
      hallLit: w.hallLit,
      hasCrown: w.player.crown,
      crownDropped: w.crown.dropped && !w.player.crown,
      hint,
      toasts: w.toasts.map((x) => ({ ...x })),
      victory: w.victory,
      defeat: w.defeat,
      disciples: {
        vagrant: countRole(w, 'vagrant'),
        peasant: countRole(w, 'peasant'),
        builder: countRole(w, 'builder'),
        archer: countRole(w, 'archer'),
        farmer: countRole(w, 'farmer'),
        knight: countRole(w, 'knight'),
      },
      enemiesAlive: w.enemies.filter((e) => !e.gone).length,
      portalsLeft,
      boatStage,
      boatProgress,
      tutorialStep: w.tutorialStep,
      speed: t.timeScale,
      saveExists: this.saveExists,
      muted: this.audio.muted,
      stats: { ...w.stats },
      stamina: Math.round(w.player.stamina),
      staminaMax: w.player.staminaMax,
      tired: w.player.tiredTimer > 0,
      bagWarning: w.bagCap > 0 && w.bag / w.bagCap >= TUNING.sceneInteraction.purseWarningRatio,
      settings: { ...w.settings },
    };
  }

  private signature(s: HudSnapshot): string {
    return [
      s.status,
      s.day,
      s.season,
      s.phase,
      Math.round(s.phaseProgress * 40),
      s.bloodMoonTonight ? 1 : 0,
      s.stones,
      s.bagCap,
      s.bank,
      s.hallLevel,
      s.hallLit ? 1 : 0,
      s.hasCrown ? 1 : 0,
      s.crownDropped ? 1 : 0,
      s.hint,
      s.toasts.map((t) => `${t.id}:${Math.ceil(t.ttl)}`).join('|'),
      s.disciples.vagrant,
      s.disciples.peasant,
      s.disciples.builder,
      s.disciples.archer,
      s.disciples.farmer,
      s.disciples.knight,
      s.enemiesAlive,
      s.portalsLeft,
      s.boatStage,
      Math.round(s.boatProgress * 20),
      s.tutorialStep,
      s.speed,
      s.saveExists ? 1 : 0,
      s.muted ? 1 : 0,
      s.stats.coinsEarned,
      s.stats.enemiesKilled,
      s.bagWarning ? 1 : 0,
      s.settings.screenShake ? 1 : 0,
      s.settings.bloodFlash ? 1 : 0,
      s.settings.largePrompts ? 1 : 0,
    ].join(',');
  }
}

export { FIXED_DT, PLAYER };
