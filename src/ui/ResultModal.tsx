import type { HudSnapshot } from '../engine/types';

interface Props {
  snapshot: HudSnapshot;
  onRestart: () => void;
  onInherit: () => void;
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h} 时 ${m} 分` : `${m} 分 ${s} 秒`;
}

export function ResultModal({ snapshot, onRestart, onInherit }: Props) {
  const victory = snapshot.status === 'victory';
  const v = snapshot.victory;
  const d = snapshot.defeat;

  return (
    <div className={`modal-screen result-screen ${victory ? 'victory' : 'defeat'}`}>
      <div className={`modal-card result-card ${victory ? 'is-victory' : 'is-defeat'}`}>
        <div className="modal-eyebrow">{victory ? '第一重洞天 · 圆满' : '道统纪元 · 终章'}</div>
        <h2 className="modal-title">
          {victory ? '御舟渡海 · 初境圆满' : '道印蒙尘 · 道统倾覆'}
        </h2>
        <p className="result-desc">
          {victory
            ? '灵舟乘风，云海开道。你携宗门弟子与藏宝阁灵髓越过第一重洞天，遥望第二重洞天的赤霞与药香。'
            : d?.reason ?? '护道金印沉入魔渊，山门灯火次第熄灭。'}
        </p>

        <div className="result-stats">
          <div>
            <span className="stat-label">历时</span>
            <span className="stat-value">{v ? `${v.day} 日` : `${snapshot.day} 日`}</span>
          </div>
          <div>
            <span className="stat-label">单局时长</span>
            <span className="stat-value">{formatTime(v ? v.elapsed : d?.elapsed ?? 0)}</span>
          </div>
          <div>
            <span className="stat-label">门人弟子</span>
            <span className="stat-value">{v ? v.disciples : Object.values(snapshot.disciples).reduce((a, b) => a + b, 0)}</span>
          </div>
          <div>
            <span className="stat-label">摧毁魔隙</span>
            <span className="stat-value">{snapshot.stats.portalsDestroyed}</span>
          </div>
          <div>
            <span className="stat-label">累计灵石</span>
            <span className="stat-value">{snapshot.stats.coinsEarned}</span>
          </div>
          <div>
            <span className="stat-label">斩魔</span>
            <span className="stat-value">{snapshot.stats.enemiesKilled}</span>
          </div>
          <div>
            <span className="stat-label">极品灵髓</span>
            <span className="stat-value">{snapshot.stats.marrowCollected}</span>
          </div>
          <div>
            <span className="stat-label">灵脉共鸣</span>
            <span className="stat-value">{snapshot.veinsActive}/{snapshot.veinsTotal}</span>
          </div>
          <div>
            <span className="stat-label">金丹道统</span>
            <span className="stat-value">{snapshot.daoFoundation ? '已铸' : '未成'}</span>
          </div>
        </div>

        <div className="result-actions">
          {victory ? (
            <button className="ink-btn primary" onClick={onRestart}>再启青云初境</button>
          ) : (
            <>
              <button className="ink-btn primary" onClick={onRestart}>重开青云初境</button>
              <button className="ink-btn" onClick={onInherit}>传承遗迹再起（保留半数残垣）</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
