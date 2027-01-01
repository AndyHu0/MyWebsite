import { Link } from "react-router-dom";
import {
  formatCompactTwd, formatDateTime, formatSignedPct, formatSignedTwd, formatTwd, getTaiwanTrendClass,
} from "../utils/format";
import { ETF_COLORS } from "../utils/portfolio";
import { dividendLabel, modeLabel, reportCsv, type Report } from "../utils/reports";
import { ArrowLeftIcon } from "./Icons";

function downloadCsv(report: Report) {
  const url = URL.createObjectURL(new Blob([reportCsv(report)], {type: "text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "ETF-" + report.plan.tickers.join("-") + "-" + report.savedAt.slice(0, 10) + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Curve({ report }: {report: Report}) {
  const { points, plan } = report;
  const max = Math.max(1, ...points.map(p => Math.max(p.value, p.invested, p.stress ?? 0)));
  function line(key: "invested" | "value" | "stress") {
    return points.map((p, i) => [
      800 * i / (points.length - 1), 180 - (p[key] ?? 0) / max * 175,
    ].join(",")).join(" ");
  }
  const years = plan.mode === "future";
  return (
    <figure className="report-curve" aria-label="資產與累積本金走勢">
      <figcaption className="my-row">
        <h2>資產走勢</h2>
        <span className="curve-keys">
          <span>資產</span><span>本金</span>
          {!!plan.projection.shock_pct && <span>壓力情境</span>}
        </span>
      </figcaption>
      <div className="curve-frame">
        <div className="curve-scale">
          <span>{formatCompactTwd(max)}</span><span>{formatCompactTwd(max / 2)}</span><span>0</span>
        </div>
        <div className="curve-plot">
          <svg viewBox="0 0 800 180" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="balance-gradient" x2="0" y2="1">
                <stop stopColor="var(--accent)" stopOpacity=".28" />
                <stop offset="1" stopColor="var(--accent)" stopOpacity=".02" />
              </linearGradient>
            </defs>
            {[5, 92.5, 180].map(y => <line key={y} x1="0" x2="800" y1={y} y2={y} stroke="var(--border-subtle)" />)}
            <polygon fill="url(#balance-gradient)" points={"0,180 " + line("value") + " 800,180"} />
            <polyline points={line("invested")} stroke="#7d8899" strokeDasharray="5 4" />
            <polyline points={line("value")} stroke="var(--accent)" />
            {!!plan.projection.shock_pct && <polyline points={line("stress")} stroke="#b4630a" strokeDasharray="8 4" />}
          </svg>
          <div className="my-row">
            <span>{points[0].label}</span>
            {years && <span>{points[Math.floor(points.length / 2)].label}</span>}
            <span>{points[points.length - 1].label}</span>
          </div>
        </div>
      </div>
    </figure>
  );
}

export function ReportView({ report: r }: {report: Report}) {
  const p = r.plan;
  const overall = r.end - r.invested;
  return (
    <div className="report-page tabular-nums">
      <div className="my-row report-actions">
        <Link to="/my" className="back-link"><ArrowLeftIcon />我的投資</Link>
        <div className="my-actions">
          <Link to={"/planner?report=" + r.id} className="btn btn-secondary btn-sm">重新試算</Link>
          <button className="btn btn-secondary btn-sm" onClick={() => downloadCsv(r)}>下載 CSV</button>
          <button className="btn btn-primary btn-sm" onClick={() => window.print()}>列印／存成 PDF</button>
        </div>
      </div>
      <article className="report-paper">
        <header>
          <div className="my-row">
            <span className="report-kicker">台股 ETF 指南　／　投資規劃報告</span>
            <span className="report-mode">{modeLabel(r)}</span>
          </div>
          <h1>{r.name}</h1>
          <p>儲存於 {formatDateTime(r.savedAt)} · 依當時資料試算，未連結實際持倉。</p>
        </header>
        <dl className="report-main">
          <div><dt>累積投入本金</dt><dd>{formatTwd(r.invested)}</dd></div>
          <div><dt>{p.mode === "future" ? "基準期末資產" : "回測期末市值"}</dt><dd>{formatTwd(r.end)}</dd></div>
          <div><dt>累積損益</dt><dd className={getTaiwanTrendClass(overall)}>{formatSignedTwd(overall)}</dd></div>
          <div><dt>累積報酬率</dt><dd className={getTaiwanTrendClass(r.rate)}>{formatSignedPct(r.rate)}</dd></div>
        </dl>
        <Curve report={r} />
        <section>
          <div className="my-row">
            <h2>投入配置</h2>
            <span className="report-terms">
              {p.initialAmount > 0 && "單筆 " + formatTwd(p.initialAmount) + " · "}
              {p.monthlyAmount > 0 && "每月 " + formatTwd(p.monthlyAmount) + " · "}
              {dividendLabel(p)}
            </span>
          </div>
          <div className="saved-bar" aria-hidden="true">{r.funds.map((f,i) => (
            <span key={f.ticker} style={{width:p.weights[f.ticker]+"%", background:ETF_COLORS[i]}} />
          ))}</div>
          {r.funds.map((f,i) => (
            <div className="report-fund" key={f.ticker}>
              <span><i style={{background:ETF_COLORS[i]}} /><b>{f.ticker}</b> {f.name}</span>
              <b>{p.weights[f.ticker]}%</b>
              <span>{f.basis}</span>
            </div>
          ))}
        </section>
        <section>
          <h2>{p.mode === "future" ? "購買力與市場風險" : "回測風險"}</h2>
          <dl className="report-risk">
            {r.purchasingPower !== undefined &&
              <div><dt>年通膨 {p.projection.inflation_pct}% 下的今日購買力</dt><dd>{formatTwd(r.purchasingPower)}</dd></div>}
            {r.stressEnd !== undefined && <>
              <div><dt>第 {p.projection.shock_year} 年底跌 {p.projection.shock_pct}% 後的期末資產</dt><dd>{formatTwd(r.stressEnd)}</dd></div>
              <div><dt>與基準期末差額</dt><dd>{formatSignedTwd(r.stressEnd - r.end)}</dd></div>
              <div><dt>壓力情境購買力</dt><dd>{formatTwd(r.stressPower)}</dd></div>
            </>}
            {r.drawdown !== undefined &&
              <div><dt>區間最大回撤（不含新增投入）</dt><dd>{formatSignedPct(r.drawdown)}</dd></div>}
          </dl>
          <p>{r.note}</p>
          {p.mode === "future" && <p>以固定年化報酬率按月複利，有定期投入時於月初投入。未計交易成本與個人稅負。</p>}
        </section>
        <footer>{r.disclaimer}</footer>
      </article>
    </div>
  );
}
