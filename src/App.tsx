import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { GameEngine } from './engine/GameEngine';
import type { HudSnapshot } from './engine/types';
import { HudOverlay } from './ui/HudOverlay';
import { PauseMenu } from './ui/PauseMenu';
import { ResultModal } from './ui/ResultModal';
import { DevDebugPanel } from './ui/DevDebugPanel';
import { TitleScreen } from './ui/TitleScreen';
import { VIEW } from './config/balance';

const EMPTY_SNAPSHOT: HudSnapshot = {
  status: 'title',
  day: 1,
  season: 'spring',
  seasonName: '青阳春',
  phase: 'dawn',
  phaseLabel: '破晓',
  phaseProgress: 0,
  secondsLeftInPhase: 0,
  bloodMoonTonight: false,
  stones: 0,
  bagCap: 12,
  bank: 0,
  hallLevel: 0,
  hallLit: false,
  hasCrown: true,
  crownDropped: false,
  hint: '',
  toasts: [],
  victory: null,
  defeat: null,
  disciples: { vagrant: 0, peasant: 0, builder: 0, archer: 0, farmer: 0, knight: 0 },
  enemiesAlive: 0,
  portalsLeft: 2,
  boatStage: 'wreck',
  boatProgress: 0,
  tutorialStep: 0,
  speed: 1,
  saveExists: false,
  muted: false,
  stats: {
    treesChopped: 0,
    coinsEarned: 0,
    coinsSpent: 0,
    enemiesKilled: 0,
    portalsDestroyed: 0,
    disciplesRecruited: 0,
    daysSurvived: 0,
    deaths: 0,
    slotRefunds: 0,
    discipleDeaths: 0,
    rebalances: 0,
    sanctuaryChops: 0,
    marrowCollected: 0,
    marrowSpent: 0,
    veinsActivated: 0,
    mountsUnlocked: 0,
    hermitsRecruited: 0,
    tribulationsPassed: 0,
    siegeShots: 0,
    pillsBrewed: 0,
  },
  stamina: 100,
  staminaMax: 100,
  tired: false,
  bagWarning: false,
  settings: {
    screenShake: true,
    bloodFlash: true,
    largePrompts: false,
    gamepadVibration: true,
  },
  marrow: 0,
  marrowCap: 3,
  vaultMarrow: 0,
  mountType: 'deer',
  mountName: '青风灵鹿',
  mountSkillReady: true,
  carryingHermit: null,
  veinsActive: 0,
  veinsTotal: 4,
  veinsTeleportReady: false,
  daoFoundation: false,
  tribulationActive: false,
  tribulationTier: 1,
  tribulationRemaining: 0,
  tribulationOverlap: false,
  siegeUnits: 0,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [engine, setEngine] = useState<GameEngine | null>(null);
  const [scale, setScale] = useState(2);
  const [showDebug, setShowDebug] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (!canvasRef.current) return;
    const eng = new GameEngine(canvasRef.current);
    engineRef.current = eng;
    if (import.meta.env.DEV) {
      (window as unknown as { __game?: GameEngine }).__game = eng;
    }
    eng.start();
    setEngine(eng);

    // 开发/演示用直达参数
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === 'new') {
      eng.newGame();
      if (params.get('debug') === '1') setShowDebug(true);
      if (params.get('night') === '1') {
        eng.world.time.phaseTime = 170;
        eng.world.time.phase = 'night';
      }
      if (params.get('stones')) {
        eng.debugGiveStones(Number(params.get('stones')) || 20);
      }
      if (params.get('t')) {
        const t = Number(params.get('t')) || 0;
        eng.world.time.phaseTime = t;
        eng.world.time.phase = t < 10 ? 'dawn' : t < 140 ? 'day' : t < 160 ? 'dusk' : 'night';
        if (t >= 160) {
          eng.world.time.bloodMoon = params.get('blood') === '1';
          eng.world.time.bloodMoonNext = params.get('blood') === '1';
        }
      }
    } else if (params.get('autostart') === 'continue') {
      eng.continueGame();
    }

    const onKey = (e: KeyboardEvent): void => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (eng.getSnapshot().status === 'playing' || eng.getSnapshot().status === 'paused') {
          e.preventDefault();
          eng.togglePause();
          setShowDebug(false);
        }
      } else if (e.code === 'F1' || e.code === 'Backquote') {
        e.preventDefault();
        setShowDebug((v) => !v);
      } else if (e.code === 'KeyM') {
        eng.toggleMute();
      } else if (e.code === 'KeyH') {
        setShowHelp((v) => !v);
      }
    };
    const unlock = (): void => eng.unlockAudio();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    const resize = (): void => {
      const availableW = window.innerWidth - 24;
      const availableH = window.innerHeight - 24;
      const next = Math.max(
        1,
        Math.floor(Math.min(availableW / VIEW.width, availableH / VIEW.height)),
      );
      setScale(Math.min(5, next));
    };
    resize();
    window.addEventListener('resize', resize);

    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('resize', resize);
      eng.destroy();
      engineRef.current = null;
    };
  }, []);

  const subscribe = useCallback(
    (cb: () => void) => (engine ? engine.subscribe(cb) : () => undefined),
    [engine],
  );
  const getSnapshot = useCallback(
    () => engine?.getSnapshot() ?? EMPTY_SNAPSHOT,
    [engine],
  );
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);

  const stageW = VIEW.width * scale;
  const stageH = VIEW.height * scale;

  return (
    <div className="app">
      <div className="app-backdrop" />
      <div className="stage-wrap" style={{ width: stageW, height: stageH }}>
        <div className="stage" style={{ width: stageW, height: stageH }}>
          <canvas
            ref={canvasRef}
            className="game-canvas"
            style={{ width: stageW, height: stageH }}
          />
          <HudOverlay snapshot={snapshot} />

          {snapshot.status === 'title' && (
            <TitleScreen
              hasSave={snapshot.saveExists && engine !== null}
              onNew={() => engine?.newGame()}
              onContinue={() => engine?.continueGame()}
            />
          )}

          {snapshot.status === 'paused' && (
            <PauseMenu
              snapshot={snapshot}
              onResume={() => engine?.setPaused(false)}
              onSave={() => engine?.saveNow()}
              onRestart={() => engine?.restart('fresh')}
              onToggleMute={() => engine?.toggleMute()}
              onToggleSetting={(key) => engine?.setSetting(key, !snapshot.settings[key])}
            />
          )}

          {(snapshot.status === 'victory' || snapshot.status === 'defeat') && (
            <ResultModal
              snapshot={snapshot}
              onRestart={() => engine?.restart('fresh')}
              onInherit={() => engine?.restart('inherit')}
            />
          )}

          {showDebug && engine && snapshot.status !== 'title' && (
            <DevDebugPanel
              engine={engine}
              snapshot={snapshot}
              onClose={() => setShowDebug(false)}
            />
          )}

          {showHelp && (
            <div className="help-overlay" onClick={() => setShowHelp(false)}>
              <div className="help-card" onClick={(e) => e.stopPropagation()}>
                <h3>御山手札</h3>
                <ul>
                  <li><b>A / D · ← / →</b> 驾驭灵兽巡山，双击同向自动疾驰</li>
                  <li><b>Shift</b> 灵力疾驰；停步 0.45s 自动食草回气</li>
                  <li><b>S / ↓ / 空格</b> 短按投 1 枚灵石；长按 0.18s 后匀速连投</li>
                  <li><b>W / ↑</b> 灵兽神通：灵鹿踏云 / 狻猊吐息 / 灵龟护罩（CD 11–16s）</li>
                  <li><b>T</b> 大周天灵脉传送：站在已激活阵眼，消耗 1 灵石瞬移</li>
                  <li><b>Esc / P</b> 暂停；<b>M</b> 静音；<b>F1</b> 调试面板</li>
                </ul>
                <p className="help-tip">
                  白日经营、黄昏回撤、黑夜守墙。灵眼须先清理周边古树并立起阵墙，
                  投入 8 灵石由阵修布阵；三处共鸣解锁全图传送。主殿 Lv3 后可携 12 灵石
                  主动开启金丹雷劫——雷塔或金符能导引天雷，否则阵墙硬扛。
                  野外灵髓石匣与魔隙掉落「极品灵髓」，用于契约灵兽、迎请隐士。
                </p>
                <button className="ink-btn" onClick={() => setShowHelp(false)}>合上手札</button>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="app-footer">
        <span>灵脉双尊 0.3 · 灵脉深耕 · 第一重洞天「青云初境」</span>
        <span className="app-footer-hint">H 手札 · F1 调试 · M 静音</span>
      </div>
    </div>
  );
}
