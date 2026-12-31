import type { ProjectionSettings } from "../types/etf";
import { defaultProjection } from "../utils/portfolio";

interface Props {
  years: number;
  settings: ProjectionSettings;
  onChange: (settings: ProjectionSettings) => void;
}

export function ScenarioControls({ years, settings, onChange }: Props) {
  const { annual_return_pct: rate, inflation_pct: inflation, shock_pct: shock, shock_year } = settings;
  const update = (patch: Partial<ProjectionSettings>) => onChange({...settings, ...patch});
  return (
    <section className="scenario-controls" aria-label="未來情境設定">
      <div className="allocation-title">
        <strong>情境設定</strong>
        <button className="btn btn-ghost btn-sm" onClick={() => onChange(defaultProjection)}>恢復預設</button>
      </div>
      <div className="scenario-grid tabular-nums">
        <div>
          <label htmlFor="annual-rate">年化總報酬率 <b>{rate === null ? "依各檔估算" : rate + "%"}</b></label>
          <div className="preset-chips-row">
            {[null, -5, 0, 5].map(v => (
              <button key={String(v)} aria-pressed={rate === v} className={"preset-chip preset-chip--xs" + (rate === v ? " active" : "")}
                onClick={() => update({annual_return_pct: v})}>{v === null ? "自動" : v + "%"}</button>
            ))}
          </div>
          <input id="annual-rate" type="range" min={-30} max={30} step={0.1} value={rate ?? 0}
            aria-valuetext={rate === null ? "自動估算" : rate + "%"}
            onChange={e => update({annual_return_pct: Number(e.target.value)})} />
          <small>拖曳自訂 −30% 至 30%，各檔套用同一費後報酬率。</small>
        </div>
        <div>
          <label htmlFor="inflation">年通膨率 <b>{inflation}%</b></label>
          <div className="preset-chips-row">
            {[0, 2, 3, 5].map(v => (
              <button key={v} aria-pressed={inflation === v} className={"preset-chip preset-chip--xs" + (inflation === v ? " active" : "")}
                onClick={() => update({inflation_pct: v})}>{v + "%"}</button>
            ))}
          </div>
          <input id="inflation" type="range" min={0} max={10} step={0.1} value={inflation}
            aria-valuetext={inflation + "%"} onChange={e => update({inflation_pct: Number(e.target.value)})} />
          <small>以今天的物價衡量期末資產，投入金額維持不變。</small>
        </div>
        <div>
          <label htmlFor="shock-year">市場壓力測試 <b>{shock ? "跌 " + shock + "%" : "關閉"}</b></label>
          <div className="preset-chips-row">
            {[0, 20, 30, 50].map(v => (
              <button key={v} aria-pressed={shock === v} className={"preset-chip preset-chip--xs" + (shock === v ? " active" : "")}
                onClick={() => update({shock_pct: v})}>{v ? "−" + v + "%" : "無"}</button>
            ))}
          </div>
          <select id="shock-year" disabled={!shock} value={Math.min(years, shock_year)}
            onChange={e => update({shock_year: Number(e.target.value)})}>
            {Array.from({length: years}, (_, i) => <option key={i} value={i+1}>第 {i+1} 年底</option>)}
          </select>
          <small>持倉一次下跌，已領現金不受影響，之後照常投入。</small>
        </div>
      </div>
      <details>
        <summary>試算假設與公式</summary>
        <p>自動年化報酬取類型假設的 70% 加近一年報酬的 30%，上限 13.5%，扣除費用率後最低 −30%。類型假設為市值型 8.5%、高股息 7.2%、債券 4.5%、主題型 9.5%。保守與樂觀情境各減、加近一年波動率的 20%（限 1.2 至 3.8 個百分點）。</p>
        <p>月報酬率 ＝ (1 ＋ 年化總報酬率)^(1/12) − 1。每月月初按比例投入，不再平衡。配息再投入時按總報酬複利計算，自訂同一報酬率會使各檔曲線重疊。</p>
        <p>領現時依殖利率（上限 10%）拆分價差和配息，現金不計息，負報酬期間可能比再投入保留更多資產。壓力情境於指定年底結算當月報酬後扣除跌幅，後續恢復原假設。</p>
        <p>今日購買力 ＝ 期末資產 ÷ (1 ＋ 年通膨率)^年數。以上未計交易成本與個人稅負。</p>
      </details>
    </section>
  );
}
