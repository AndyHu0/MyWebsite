import { Link } from "react-router-dom";
import { DIMENSION_ORDER, type EtfItem } from "../types/etf";
import {
  formatAum, formatDateTime, formatPct, formatPrice, formatSignedPct,
  formatVolume, getTaiwanTrendClass,
} from "../utils/format";
import { BadgeLevel } from "./BadgeLevel";
import { CalculatorIcon, CheckIcon, CompareIcon } from "./Icons";

interface ResultsProps {
  items: EtfItem[];
  layout: "cards" | "table";
  selected: ReadonlySet<string>;
  favorites: ReadonlySet<string>;
  onCompare: (ticker: string) => void;
  onFavorite: (ticker: string) => void;
}

export const MAX_COMPARE = 4;

const metrics = [
  { label: "近一年報酬", key: "annual_return_1y", format: formatSignedPct },
  { label: "殖利率", key: "dividend_yield", format: formatPct },
  { label: "費用率", key: "expense_ratio", format: formatPct },
  { label: "年化波動度", key: "volatility_1y", format: formatPct },
] as const;

function Sparkline({ etf }: { etf: EtfItem }) {
  const series = etf.recent_closes;
  if (!series || series.length < 2) {
    return <span className="spark-empty">收盤紀錄不足</span>;
  }
  const prices = series.map(point => point.close);
  const low = Math.min(...prices);
  const range = Math.max(...prices) - low;
  const end = series[series.length - 1];
  const change = (end.close / prices[0] - 1) * 100;
  const points = prices.map((price, i) => {
    const x = 3 + (i / (prices.length - 1)) * 144;
    const y = range === 0 ? 22 : 39 - (price - low) / range * 34;
    return `${x},${y}`;
  }).join(" ");
  const description = `${etf.price_source_label}，${series[0].date} 至 ${end.date} 收盤價變動 ${formatSignedPct(change)}`;
  return (
    <div className={`sparkline ${getTaiwanTrendClass(change)}`} title={description}>
      <svg viewBox="0 0 150 44" role="img" aria-label={description}>
        <polygon points={`3,44 ${points} 147,44`} fill="currentColor" opacity=".075" />
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.2"
          strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <span>近 {prices.length} 筆收盤</span> {formatSignedPct(change)}
    </div>
  );
}

function RatingDetails({ etf }: { etf: EtfItem }) {
  return (
    <details className="rating-details">
      <summary>
        <span>四面向評價</span>
        {DIMENSION_ORDER.map(key => {
          const dim = etf.evaluation[key];
          return (
            <span key={key} className="rating-pair">
              {dim.title} <BadgeLevel level={dim.level} label={dim.label} />
            </span>
          );
        })}
      </summary>
      <dl>
        {DIMENSION_ORDER.map(key => (
          <div key={key}><dt>{etf.evaluation[key].title}</dt><dd>{etf.evaluation[key].reason}</dd></div>
        ))}
      </dl>
    </details>
  );
}

export function EtfResults({ items, layout, selected, favorites, onCompare, onFavorite }: ResultsProps) {
  function favoriteButton(ticker: string) {
    const saved = favorites.has(ticker);
    return (
      <button className="save-etf" type="button" onClick={() => onFavorite(ticker)}
        aria-label={`收藏 ${ticker}`} aria-pressed={saved} title={saved ? "取消收藏" : "加入本機收藏"}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill={saved ? "currentColor" : "none"}
          stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="m12 2 3 6.4 7 .9-5.1 4.9 1.3 7-6.2-3.4-6.2 3.4 1.3-7L2 9.3l7-.9Z" />
        </svg>
      </button>
    );
  }

  function compareButton(ticker: string) {
    const active = selected.has(ticker);
    const disabled = !active && selected.size >= MAX_COMPARE;
    return (
      <button type="button" className={`compare-toggle-btn ${active ? "selected" : ""}`}
        disabled={disabled} aria-pressed={active}
        aria-label={`${active ? "移除比較" : "加入比較"} ${ticker}`}
        title={disabled ? "最多比較 4 檔，請先移除一檔" : active ? "從比較清單移除" : "加入並排比較"}
        onClick={() => onCompare(ticker)}>
        {active ? <CheckIcon size={15} /> : <CompareIcon size={15} />}
        <span>{active ? "已選比較" : "加入比較"}</span>
      </button>
    );
  }

  function price(etf: EtfItem) {
    return (
      <div className="market-quote">
        <strong>{formatPrice(etf.latest_price)}</strong>
        <span className={getTaiwanTrendClass(etf.price_change_pct)}>
          {formatSignedPct(etf.price_change_pct)}
        </span>
      </div>
    );
  }

  if (layout === "table") {
    return (
      <>
        <p className="table-hint">左右捲動查看完整指標、報價時間與試算入口 →</p>
        <div className="explore-scroll" tabIndex={0} role="region" aria-label="ETF 表格，可左右捲動">
          <table className="explore-table">
            <thead>
              <tr>
                <th scope="col">代號 / 名稱</th>
                <th scope="col">比較</th>
                <th scope="col">收盤 / 日漲跌</th>
                <th scope="col">收盤走勢</th>
                {metrics.map(metric => <th scope="col" key={metric.key}>{metric.label}</th>)}
                <th scope="col">基金規模</th>
                <th scope="col">日均成交量</th>
                <th scope="col">配息</th>
                <th scope="col">更新時間</th>
                <th scope="col">試算</th>
              </tr>
            </thead>
            <tbody>
              {items.map(etf => (
                <tr key={etf.ticker} className={selected.has(etf.ticker) ? "chosen" : ""}>
                  <th scope="row">
                    <div className="explore-name">
                      {favoriteButton(etf.ticker)}
                      <Link to={`/etf/${encodeURIComponent(etf.ticker)}`}>
                        <strong>{etf.ticker}</strong>{etf.name}
                      </Link>
                    </div>
                  </th>
                  <td>{compareButton(etf.ticker)}</td>
                  <td>{price(etf)}<small>{etf.price_source_label}</small></td>
                  <td><Sparkline etf={etf} /></td>
                  {metrics.map(metric => (
                    <td key={metric.key} className={metric.key === "annual_return_1y" ? getTaiwanTrendClass(etf[metric.key]) : ""}>
                      {metric.format(etf[metric.key])}
                    </td>
                  ))}
                  <td>{formatAum(etf.aum_billion)}</td>
                  <td>{formatVolume(etf.avg_daily_volume)}</td>
                  <td>{etf.dividend_frequency_label}</td>
                  <td>{formatDateTime(etf.price_updated_at)}</td>
                  <td><Link to={`/planner?tickers=${encodeURIComponent(etf.ticker)}`}>試算 →</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  return (
    <section className="etf-grid" aria-label="台股 ETF 清單">
      {items.map(etf => {
        const code = encodeURIComponent(etf.ticker);
        return (
          <article key={etf.ticker} className={`etf-card etf-card--clean ${selected.has(etf.ticker) ? "etf-card--selected" : ""}`}>
            <div className="etf-card-header">
              <div>
                <Link className="etf-ticker-row" to={`/etf/${code}`}>
                  <strong className="etf-ticker">{etf.ticker}</strong>
                  <span className="etf-name">{etf.name}</span>
                </Link>
                <div className="etf-meta-line">
                  <span className="meta-pill">{etf.category_label}</span>
                  {etf.dividend_frequency_label} · 規模 {formatAum(etf.aum_billion)}
                </div>
              </div>
              {favoriteButton(etf.ticker)}
            </div>
            <div className="quote-row">
              <div>
                {price(etf)}
                <small>{etf.price_source_label} · {formatDateTime(etf.price_updated_at)}</small>
              </div>
              <Sparkline etf={etf} />
            </div>
            <dl className="card-metrics">
              {metrics.map(metric => (
                <div key={metric.key}>
                  <dt>{metric.label}</dt>
                  <dd className={metric.key === "annual_return_1y" ? getTaiwanTrendClass(etf[metric.key]) : ""}>
                    {metric.format(etf[metric.key])}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="etf-summary etf-summary--compact">{etf.summary}</p>
            <RatingDetails etf={etf} />
            <div className="etf-card-footer">
              {compareButton(etf.ticker)}
              <div className="etf-card-footer-links">
                <Link to={`/planner?tickers=${code}`} className="detail-link detail-link--subtle">
                  <CalculatorIcon size={14} /> 試算
                </Link>
                <Link to={`/etf/${code}`} className="detail-link">詳情 →</Link>
              </div>
            </div>
          </article>
        );
      })}
    </section>
  );
}
