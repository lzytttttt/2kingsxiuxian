interface Props {
  hasSave: boolean;
  onNew: () => void;
  onContinue: () => void;
}

export function TitleScreen({ hasSave, onNew, onContinue }: Props) {
  return (
    <div className="title-screen">
      <div className="title-vignette" />
      <div className="title-inner">
        <div className="title-eyebrow">SPIRIT VEIN · TWO SOVEREIGNS</div>
        <h1 className="game-title">灵脉双尊</h1>
        <div className="title-seal">第一重洞天 · 青云初境 · 凡尘灵岛</div>
        <p className="title-desc">
          灵脉断绝，天魔窥世。自渡海灵舟残骸中苏醒的掌门道尊，重燃聚灵火坛，
          点化四方散修，御魔潮、筑山门，率御剑阵修摧毁魔隙，修复灵舟横渡云海。
        </p>
        <div className="title-actions">
          <button className="ink-btn primary" onClick={onNew}>开始新局</button>
          <button className="ink-btn" disabled={!hasSave} onClick={onContinue}>
            继续修行
          </button>
        </div>
        <div className="title-controls">
          <span><b>A / D</b> 巡山</span>
          <span><b>Shift</b> 疾驰</span>
          <span><b>S</b> 投石</span>
          <span><b>W</b> 踏云</span>
          <span><b>Esc</b> 暂停</span>
          <span><b>H</b> 手札</span>
        </div>
        <div className="title-version">v0.2 体验精雕 · 程序化像素占位渲染 · 无字引导</div>
      </div>
    </div>
  );
}
