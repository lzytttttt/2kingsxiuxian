import { useState } from 'react';
import type { GameEngine } from '../engine/GameEngine';
import type { HudSnapshot } from '../engine/types';
import { TUNING, TUNING_SLIDERS, resetTuning } from '../config/tuning';

interface Props {
  engine: GameEngine;
  snapshot: HudSnapshot;
  onClose: () => void;
}

export function DevDebugPanel({ engine, snapshot, onClose }: Props) {
  const [, setTick] = useState(0);
  const telemetry = engine.getTelemetry();

  return (
    <div className="debug-panel">
      <div className="debug-head">
        <span>开发调试 · DEV · v0.2</span>
        <button className="debug-close" onClick={onClose}>×</button>
      </div>

      <div className="debug-section">
        <div className="debug-label">时间倍率</div>
        <div className="debug-row">
          {[1, 2, 4].map((speed) => (
            <button
              key={speed}
              className={`debug-btn ${snapshot.speed === speed ? 'active' : ''}`}
              onClick={() => engine.setSpeed(speed)}
            >
              {speed}x
            </button>
          ))}
        </div>
      </div>

      <div className="debug-section">
        <div className="debug-label">资源与事件</div>
        <div className="debug-row">
          <button className="debug-btn" onClick={() => engine.debugGiveStones(20)}>赐予 20 灵石</button>
          <button className="debug-btn" onClick={() => engine.debugBloodMoon()}>今夜血月</button>
        </div>
        <div className="debug-row">
          <button className="debug-btn" onClick={() => engine.debugNextSeason()}>下一节气</button>
          <button className="debug-btn" onClick={() => engine.toggleMute()}>
            {snapshot.muted ? '开启音效' : '静音'}
          </button>
        </div>
        <div className="debug-row">
          <button className="debug-btn" onClick={() => engine.debugTribulation()}>主殿雷劫</button>
          <button className="debug-btn" onClick={() => engine.debugDamageWall('wall_west_1', 0.25)}>外墙残血</button>
        </div>
      </div>

      <div className="debug-section">
        <div className="debug-label">通关捷径（QA）</div>
        <div className="debug-row">
          <button className="debug-btn" onClick={() => engine.debugDestroyPortals()}>摧毁东侧魔隙</button>
          <button className="debug-btn" onClick={() => engine.debugCompleteBoat()}>修复灵舟</button>
        </div>
      </div>

      <div className="debug-section">
        <div className="debug-label">
          手感热调（tuning_params_v0_2）
          <button className="debug-mini" onClick={() => { resetTuning(); setTick((t) => t + 1); }}>重置</button>
          <button className="debug-mini" onClick={() => engine.exportTuning()}>导出</button>
        </div>
        <div className="debug-sliders">
          {TUNING_SLIDERS.map((spec) => {
            const section = TUNING[spec.section] as unknown as Record<string, number>;
            const value = section[spec.key] ?? 0;
            return (
              <label key={`${spec.section}.${spec.key}`} className="debug-slider">
                <span>{spec.label}</span>
                <input
                  type="range"
                  min={spec.min}
                  max={spec.max}
                  step={spec.step}
                  value={value}
                  onChange={(e) => {
                    section[spec.key] = Number(e.target.value);
                    setTick((t) => t + 1);
                  }}
                />
                <b>{Math.round(value * 10) / 10}</b>
              </label>
            );
          })}
        </div>
      </div>

      <div className="debug-section debug-info">
        <div><span>状态</span><b>{snapshot.status}</b></div>
        <div><span>日 / 节气</span><b>{snapshot.day} / {snapshot.seasonName}</b></div>
        <div><span>主殿</span><b>Lv.{snapshot.hallLevel} {snapshot.hallLit ? '已燃' : '熄灭'}</b></div>
        <div><span>灵石</span><b>{snapshot.stones}/{snapshot.bagCap} · 库 {snapshot.bank}</b></div>
        <div><span>耐力</span><b>{snapshot.stamina}/{snapshot.staminaMax}{snapshot.tired ? ' · 力竭' : ''}</b></div>
        <div><span>实体</span><b>魔 {snapshot.enemiesAlive} · 弟 {Object.values(snapshot.disciples).reduce((a, b) => a + b, 0)}</b></div>
        <div><span>灵舟</span><b>{snapshot.boatStage} {Math.round(snapshot.boatProgress * 100)}%</b></div>
        <div><span>遥测</span><b>{telemetry.fps} FPS · p99 {telemetry.p99FrameMs}ms</b></div>
        <div><span>0.2 指标</span><b>退石 {telemetry.slotRefunds} · AI 阵亡 {telemetry.discipleDeaths} · 调防 {telemetry.rebalances}</b></div>
      </div>
      <div className="debug-foot">F1 关闭 · 滑块即时生效 · 4x 加速验证寒溟冬与血月</div>
    </div>
  );
}
