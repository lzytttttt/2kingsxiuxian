import type { HudSnapshot } from '../engine/types';

const BOAT_LABEL: Record<string, string> = {
  wreck: '残骸待修',
  keel: '龙骨已立',
  planks: '打造船板',
  ready: '待推入海',
  pushed: '推向渡口',
  dock: '待启航',
  launched: '已启航',
};

const ROLE_ITEMS: { key: keyof HudSnapshot['disciples']; label: string; title: string }[] = [
  { key: 'vagrant', label: '散', title: '凡尘散修' },
  { key: 'peasant', label: '杂', title: '外门杂役' },
  { key: 'builder', label: '阵', title: '阵修弟子' },
  { key: 'archer', label: '御', title: '御剑弟子' },
  { key: 'farmer', label: '植', title: '灵植弟子' },
  { key: 'knight', label: '护', title: '金丹护法' },
];

export function HudOverlay({ snapshot }: { snapshot: HudSnapshot }) {
  const s = snapshot;
  if (s.status === 'title') return null;

  const phasePct = Math.round(s.phaseProgress * 100);
  const boatPct = Math.round(s.boatProgress * 100);

  return (
    <div className="hud">
      <div className="hud-top">
        <div className="panel day-panel">
          <div className="day-line">
            <span className="day-num">第 {s.day} 日</span>
            <span className="season-tag">{s.seasonName}</span>
          </div>
          <div className="phase-line">
            <span className={`phase-dot phase-${s.phase}`} />
            <span className="phase-name">{s.phaseLabel}</span>
            <span className="phase-left">{Math.ceil(s.secondsLeftInPhase)}s</span>
          </div>
          <div className="phase-bar">
            <i style={{ width: `${phasePct}%` }} />
          </div>
          {s.bloodMoonTonight && <div className="blood-flag">血煞天劫夜</div>}
        </div>

        <div className="panel resource-panel">
          <div className="res-row">
            <span className="stone-icon">◈</span>
            <span className={`stone-value ${s.bagWarning ? 'stone-full' : ''}`}>{s.stones}</span>
            <span className="stone-cap">/ {s.bagCap}</span>
            {s.bagWarning && <span className="bag-full-pill">袋满</span>}
            {s.bank > 0 && <span className="bank-pill">聚宝堂 {s.bank}</span>}
            <span className={`crown-chip ${s.hasCrown ? 'crown-ok' : 'crown-lost'}`}>印</span>
          </div>
          <div className="roles">
            {ROLE_ITEMS.map((r) => (
              <span key={r.key} title={r.title} className={`role role-${r.key}`}>
                {r.label}
                <b>{s.disciples[r.key]}</b>
              </span>
            ))}
            <span className="enemy-count">魔<b>{s.enemiesAlive}</b></span>
          </div>
        </div>
      </div>

      <div className="toast-stack">
        {s.toasts.slice(-4).map((t) => (
          <div
            key={t.id}
            className={`toast toast-${t.kind}`}
            style={{ opacity: Math.min(1, t.ttl / 0.8) }}
          >
            {t.text}
          </div>
        ))}
      </div>

      {!s.hasCrown && (
        <div className="crown-alert">
          {s.crownDropped ? '护道金印遗落在地 · 速速拾回' : '道印被夺 · 截杀夺印魔物'}
        </div>
      )}

      <div className="hud-bottom">
        <div className="panel quest-panel">
          <div className="quest-line">
            <span className="quest-label">东侧魔隙</span>
            <span className={s.portalsLeft > 0 ? 'quest-warn' : 'quest-done'}>
              {s.portalsLeft > 0 ? `${s.portalsLeft} 处未净` : '已尽数摧毁'}
            </span>
          </div>
          <div className="quest-line">
            <span className="quest-label">渡海灵舟</span>
            <span className="quest-value">{BOAT_LABEL[s.boatStage] ?? s.boatStage}</span>
          </div>
          <div className="boat-bar">
            <i style={{ width: `${boatPct}%` }} />
          </div>
        </div>
        <div className="hint-bar">{s.hint}</div>
      </div>
    </div>
  );
}
