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
            <span className={`marrow-chip ${s.marrow > 0 ? 'has' : ''}`} title="极品灵髓 · 上限 3">
              髓 <b>{s.marrow}</b>/{s.marrowCap}
            </span>
            {s.vaultMarrow > 0 && (
              <span className="vault-pill" title="宗门藏宝阁 · 跨局保留">
                阁 {s.vaultMarrow}
              </span>
            )}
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
          <div className="v03-row">
            <span className="mount-chip" title="当前灵兽坐骑">
              {s.mountName}
            </span>
            <span className={`skill-chip ${s.mountSkillReady ? 'ready' : ''}`} title="W · 灵兽神通">
              W 神通
            </span>
            <span className="vein-chip" title="地脉灵眼共鸣">
              灵脉 <b>{s.veinsActive}</b>/{s.veinsTotal}
            </span>
            {s.veinsTeleportReady && <span className="teleport-chip">T 传送</span>}
            {s.daoFoundation && <span className="dao-chip">金丹道统</span>}
            {s.siegeUnits > 0 && <span className="siege-chip">弩车 {s.siegeUnits}</span>}
            {s.carryingHermit && <span className="hermit-chip">护送隐士</span>}
          </div>
        </div>
      </div>

      {s.tribulationActive && (
        <div className={`tribulation-banner ${s.tribulationOverlap ? 'overlap' : ''}`}>
          <b>{s.tribulationTier === 2 ? '金丹雷劫' : '筑基雷劫'}</b>
          <span>余 {s.tribulationRemaining}s</span>
          {s.tribulationOverlap && <em>血煞天劫 · 奖励翻倍</em>}
        </div>
      )}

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
            <span className="quest-label">地脉灵脉</span>
            <span className={s.veinsActive >= 3 ? 'quest-done' : 'quest-value'}>
              {s.veinsActive} 处共鸣{s.veinsActive >= 3 ? ' · 大周天' : s.veinsActive >= 1 ? ' · 小周天' : ''}
            </span>
          </div>
          <div className="quest-line">
            <span className="quest-label">金丹道统</span>
            <span className={s.daoFoundation ? 'quest-done' : 'quest-value'}>
              {s.daoFoundation ? '已铸金丹' : s.hallLevel >= 3 ? '可启雷劫' : '待主殿 Lv3'}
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
