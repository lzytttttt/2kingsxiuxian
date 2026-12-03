import { useState } from 'react';
import type { AccessibilitySettings, HudSnapshot } from '../engine/types';

interface Props {
  snapshot: HudSnapshot;
  onResume: () => void;
  onSave: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onToggleSetting: (key: keyof AccessibilitySettings) => void;
}

export function PauseMenu({
  snapshot,
  onResume,
  onSave,
  onRestart,
  onToggleMute,
  onToggleSetting,
}: Props) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="modal-screen pause-screen">
      <div className="modal-card pause-card">
        <div className="modal-eyebrow">青云初境</div>
        <h2 className="modal-title">暂歇 · 云海观澜</h2>
        <div className="pause-stats">
          <span>第 {snapshot.day} 日 · {snapshot.seasonName}</span>
          <span>袋中灵石 {snapshot.stones}</span>
          <span>极品灵髓 {snapshot.marrow}/{snapshot.marrowCap}</span>
          <span>{snapshot.mountName}</span>
          <span>灵脉 {snapshot.veinsActive}/{snapshot.veinsTotal}</span>
        </div>

        <div className="pause-actions">
          <button className="ink-btn primary" onClick={onResume}>继续修行</button>
          <button className="ink-btn" onClick={onSave}>存档于黎明</button>
          <button className="ink-btn" onClick={onToggleMute}>
            音效 · {snapshot.muted ? '已关闭' : '开启'}
          </button>
          {confirming ? (
            <div className="confirm-row">
              <span>确认舍弃本局？</span>
              <button className="ink-btn danger" onClick={onRestart}>确认重开</button>
              <button className="ink-btn ghost" onClick={() => setConfirming(false)}>再想想</button>
            </div>
          ) : (
            <button className="ink-btn danger-ghost" onClick={() => setConfirming(true)}>重开本局</button>
          )}
        </div>

        <div className="keymap">
          <div><b>A / D</b><span>巡山移动（双击同向疾驰）</span></div>
          <div><b>Shift</b><span>灵力疾驰</span></div>
          <div><b>S / ↓ / 空格</b><span>短按投 1 枚 · 长按连投</span></div>
          <div><b>W / ↑</b><span>灵兽神通（按坐骑变化）</span></div>
          <div><b>T</b><span>大周天灵脉传送（站在已激活阵眼）</span></div>
          <div><b>Esc</b><span>暂停 / 继续</span></div>
          <div><b>M</b><span>静音</span></div>
        </div>

        <div className="pause-access">
          <span className="pause-access-title">无障碍与视听</span>
          <button
            className={`ink-btn small ${snapshot.settings.screenShake ? '' : 'off'}`}
            onClick={() => onToggleSetting('screenShake')}
          >
            屏幕震动 · {snapshot.settings.screenShake ? '开' : '关'}
          </button>
          <button
            className={`ink-btn small ${snapshot.settings.bloodFlash ? '' : 'off'}`}
            onClick={() => onToggleSetting('bloodFlash')}
          >
            血月红闪 · {snapshot.settings.bloodFlash ? '开' : '关'}
          </button>
          <button
            className={`ink-btn small ${snapshot.settings.largePrompts ? 'on' : ''}`}
            onClick={() => onToggleSetting('largePrompts')}
          >
            槽位提示 · {snapshot.settings.largePrompts ? '1.5x' : '标准'}
          </button>
          <button
            className={`ink-btn small ${snapshot.settings.gamepadVibration ? 'on' : 'off'}`}
            onClick={() => onToggleSetting('gamepadVibration')}
          >
            手柄震动 · {snapshot.settings.gamepadVibration ? '开' : '关'}
          </button>
        </div>
      </div>
    </div>
  );
}
