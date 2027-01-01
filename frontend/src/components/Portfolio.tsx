import type { CSSProperties } from "react";
import type { SimulationResponse } from "../types/etf";
import { formatSignedPct, formatSignedTwd, formatTwd, getTaiwanTrendClass } from "../utils/format";
import { adjustWeight, ETF_COLORS, type Weights } from "../utils/portfolio";
import { Button, Slider } from "glisse";

interface AllocationProps {
  tickers: string[];
  weights: Weights;
  initial: number;
  monthly: number;
  onChange?: (weights: Weights) => void;
  onReset?: () => void;
}

export function Allocation({tickers, weights, initial, monthly, onChange, onReset}: AllocationProps) {
  if (!tickers.length) return null;
  let edge = 0;
  const slices = tickers.map((t, i) => {
    const start = edge;
    edge += weights[t];
    return ETF_COLORS[i] + " " + start + "% " + edge + "%";
  });
  return (
    <section className="allocation tabular-nums" aria-label="投入配置">
      <div className="allocation-donut" aria-hidden="true"
        style={{background: "conic-gradient(" + slices.join(",") + ")"}}>
        <strong>{tickers.length} 檔</strong>
      </div>
      <div className="allocation-body">
        <div className="allocation-title">
          <strong>投入配置</strong>
          {onReset && tickers.length > 1 && (
            <Button size="md" onClick={onReset}>重設均分</Button>
          )}
        </div>
        {tickers.map((t, i) => (
          <div className="allocation-row" key={t}>
            <strong><i style={{background: ETF_COLORS[i]}} />{t}</strong>
            {onChange && tickers.length > 1 && (
              <Slider aria-label={t + " 配置比例"} min={1} max={101 - tickers.length}
                value={weights[t]} aria-valuetext={weights[t] + "%"} style={{"--lg-fill": ETF_COLORS[i]} as CSSProperties}
                onValueChange={value => onChange(adjustWeight(weights, t, value))} />
            )}
            <b>{weights[t]}%</b>
            <span>
              {initial > 0 && "單筆 " + formatTwd(initial * weights[t] / 100)}
              {initial > 0 && monthly > 0 && " · "}
              {monthly > 0 && "每月 " + formatTwd(monthly * weights[t] / 100)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function PlanSummary({ data }: {data: SimulationResponse}) {
  const totals = data.combined_portfolio ?? (data.params.tickers.length === 1 ? data.summaries[0] : null);
  if (!totals) return null;
  const forecast = "ending_value_base" in totals;
  const profit = forecast ? totals.total_profit_base : totals.total_profit;
  const rate = forecast ? totals.total_return_pct_base : totals.total_return_pct;
  const inflation = Boolean(data.params.inflation_pct);
  return (
    <section className="plan-summary tabular-nums" aria-label="配置結果">
      <h3>{data.combined_portfolio ? "整體配置" : data.params.tickers[0]} · {forecast ? data.params.years + " 年試算" : "歷史回測"}
        {data.mode === "historical" && data.series.some(s => s.record_source === "demo") && "（含示範資料）"}
      </h3>
      <dl>
        <div><dt>累積投入本金</dt><dd>{formatTwd(totals.total_invested)}</dd></div>
        <div><dt>{forecast ? "基準期末資產" : "回測期末市值"}</dt>
          <dd>{formatTwd(forecast ? totals.ending_value_base : totals.ending_value)}</dd></div>
        <div><dt>累積損益（{formatSignedPct(rate)}）</dt>
          <dd className={getTaiwanTrendClass(profit)}>{formatSignedTwd(profit)}</dd></div>
        {!forecast && <div><dt>最大回撤</dt><dd>{formatSignedPct(totals.max_drawdown_pct)}</dd></div>}
        {forecast && inflation && <div><dt>折算今日購買力</dt><dd>{formatTwd(totals.purchasing_power)}</dd></div>}
      </dl>
      {forecast && Boolean(data.params.shock_pct) && (
        <dl className="plan-shock">
          <div><dt>第 {data.params.shock_year} 年底跌 {data.params.shock_pct}% 後的期末資產</dt>
            <dd>{formatTwd(totals.ending_value_stressed)}</dd></div>
          <div><dt>與基準期末差額</dt>
            <dd>{formatSignedTwd(totals.ending_value_stressed - totals.ending_value_base)}</dd></div>
          {inflation && <div><dt>壓力情境購買力</dt><dd>{formatTwd(totals.stressed_purchasing_power)}</dd></div>}
        </dl>
      )}
    </section>
  );
}
