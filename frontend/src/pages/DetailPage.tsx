import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { fetchEtfDetail } from "../api/etfApi";
import { BadgeLevel } from "../components/BadgeLevel";
import {
  ArrowLeftIcon,
  CalculatorIcon,
  CheckIcon,
  CompareIcon,
} from "../components/Icons";
import { PriceChart } from "../components/PriceChart";
import { DIMENSION_ORDER, type EtfDetailResponse } from "../types/etf";
import {
  formatAum,
  formatDateTime,
  formatPct,
  formatPrice,
  formatSignedLots,
  formatSignedNumber,
  formatSignedPct,
  formatVolume,
  getMacroOutlookLevel,
  getTaiwanTrendClass,
} from "../utils/format";

interface DetailPageProps {
  selectedTickers: string[];
  onToggleCompare: (ticker: string) => void;
}

export function DetailPage({
  selectedTickers,
  onToggleCompare,
}: DetailPageProps) {
  const { ticker = "" } = useParams<{ ticker: string }>();
  const navigate = useNavigate();
  const [data, setData] = useState<EtfDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ticker) {
      setError("未提供有效的 ETF 代號");
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchEtfDetail(ticker, controller.signal)
      .then((res) => setData(res))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError(err instanceof Error ? err.message : "無法載入 ETF 詳情");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [ticker]);

  if (loading) {
    return (
      <div className="state-card">
        <h3>正在載入 {ticker.toUpperCase()} 詳細資料…</h3>
        <p>請稍候片刻。</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="state-card">
        <h3>找不到這檔台股 ETF</h3>
        <p>{error ?? "請確認 ETF 代號是否正確。"}</p>
        <Link to="/" className="btn btn-primary">
          返回台股 ETF 總覽
        </Link>
      </div>
    );
  }

  const { etf, overview_html, price_history, criteria } = data;
  const isSelected = selectedTickers.includes(etf.ticker);
  const atLimit = !isSelected && selectedTickers.length >= 4;
  const trendClass = getTaiwanTrendClass(etf.price_change);

  return (
    <div>
      <div className="breadcrumb-bar">
        <Link to="/" className="back-link">
          <ArrowLeftIcon size={16} />
          返回台股 ETF 總覽與篩選
        </Link>

        <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
          <Link
            to={`/planner?tickers=${encodeURIComponent(etf.ticker)}`}
            className="btn btn-secondary btn-sm"
          >
            <CalculatorIcon size={14} />
            帶入金額時間試算 →
          </Link>

          <button
            type="button"
            className={`compare-toggle-btn ${isSelected ? "selected" : ""}`}
            disabled={atLimit}
            onClick={() => onToggleCompare(etf.ticker)}
          >
            {isSelected ? <CheckIcon size={15} /> : <CompareIcon size={15} />}
            {isSelected ? "已在比較清單" : "加入並排比較"}
          </button>

          {selectedTickers.length >= 2 && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                navigate(
                  `/compare?tickers=${encodeURIComponent(
                    selectedTickers.join(",")
                  )}`
                )
              }
            >
              前往並排比較 ({selectedTickers.length}) →
            </button>
          )}
        </div>
      </div>

      <section className="detail-quote-card" aria-label="最新報價與基本資料">
        <div className="detail-quote-top">
          <div>
            <h1 className="detail-title">
              <span className="tabular-nums">{etf.ticker}</span> {etf.name}
            </h1>
            <div className="detail-meta-tags">
              <span className="meta-pill">{etf.category_label}</span>
              <span className="meta-pill">
                {etf.exchange_label}（{etf.exchange}）
              </span>
              <span className="meta-pill">{etf.issuer}</span>
              <span className="meta-pill">{etf.dividend_frequency_label}</span>
            </div>
            <p className="etf-summary" style={{ marginTop: "0.75rem" }}>
              {etf.summary}
            </p>
          </div>

          <div className="detail-price-box tabular-nums">
            <div className="detail-price-value">
              {formatPrice(etf.latest_price)}
            </div>
            <div className={`detail-price-change ${trendClass}`}>
              {formatSignedNumber(etf.price_change)} (
              {formatSignedPct(etf.price_change_pct)})
            </div>
            <div className="detail-price-source">
              {etf.price_source_label} · 更新：{formatDateTime(etf.price_updated_at)}
            </div>
          </div>
        </div>

        <div className="detail-facts-strip tabular-nums">
          <div className="fact-cell">
            <span className="fact-label">追蹤指數</span>
            <span className="fact-value">{etf.tracking_index}</span>
          </div>
          <div className="fact-cell">
            <span className="fact-label">總費用率 / 近一年殖利率</span>
            <span className="fact-value">
              {formatPct(etf.expense_ratio)} / {formatPct(etf.dividend_yield)}
            </span>
          </div>
          <div className="fact-cell">
            <span className="fact-label">近一年報酬 / 年化波動度</span>
            <span className="fact-value">
              {formatSignedPct(etf.annual_return_1y)} /{" "}
              {formatPct(etf.volatility_1y)}
            </span>
          </div>
          <div className="fact-cell">
            <span className="fact-label">基金規模 / 日均成交量</span>
            <span className="fact-value">
              {formatAum(etf.aum_billion)} / {formatVolume(etf.avg_daily_volume)}
            </span>
          </div>
          <div className="fact-cell">
            <span className="fact-label">近 5 日法人買賣超</span>
            <span
              className={`fact-value ${getTaiwanTrendClass(
                etf.institutional_net_buy_5d
              )}`}
            >
              {formatSignedLots(etf.institutional_net_buy_5d)}
            </span>
          </div>
          <div className="fact-cell">
            <span className="fact-label">20 日月線狀態</span>
            <span
              className={`fact-value ${
                etf.above_ma20 ? "trend-up" : "trend-down"
              }`}
            >
              {etf.above_ma20 ? "站上 20MA" : "跌破 20MA"}
            </span>
          </div>
          <div className="fact-cell fact-cell--wide">
            <span className="fact-label">環境面狀態</span>
            <div className="fact-macro-row">
              <BadgeLevel
                level={getMacroOutlookLevel(etf.macro_outlook)}
                label={etf.macro_outlook_label}
              />
              {etf.macro_summary && (
                <span className="fact-macro-summary">{etf.macro_summary}</span>
              )}
            </div>
          </div>
        </div>
      </section>

      <PriceChart
        ticker={etf.ticker}
        name={etf.name}
        history={price_history}
        priceSourceLabel={etf.price_source_label}
      />

      <section aria-label="四大面向三級燈號判定">
        <h2 className="section-heading">
          四大面向三級燈號判定（基本面・籌碼面・技術面・環境面）
        </h2>
        <p className="section-subcopy">
          從基本面、籌碼面、技術面與環境面各自獨立判定為優良、適中或留意，完整公開門檻依據，不計算單一總分。
        </p>

        <div className="dimensions-grid">
          {DIMENSION_ORDER.map((dimKey) => {
            const evalItem = etf.evaluation[dimKey];
            const crit = criteria[dimKey];
            return (
              <article key={dimKey} className="dimension-card">
                <div className="dimension-card-head">
                  <h3 className="dimension-card-title">{evalItem.title}</h3>
                  <BadgeLevel level={evalItem.level} label={evalItem.label} />
                </div>
                <div className="dimension-metric-big tabular-nums">
                  {evalItem.metric_text}
                </div>
                <p className="dimension-reason">{evalItem.reason}</p>
                <div className="dimension-rule tabular-nums">
                  <div>判定門檻：{evalItem.rule_text}</div>
                  {crit && (
                    <div style={{ marginTop: "0.25rem" }}>
                      優良：{crit.good} ｜ 適中：{crit.moderate} ｜ 留意：
                      {crit.caution}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {etf.analyst_note && etf.analyst_note.trim().length > 0 && (
        <aside className="analyst-note-box" aria-label="課程觀察短評">
          <div className="analyst-note-label">觀察短評</div>
          <div>{etf.analyst_note}</div>
        </aside>
      )}

      <section aria-label="基礎投資介紹">
        <h2 className="section-heading">基礎投資介紹與特性說明</h2>
        <p className="section-subcopy">
          以下內容由後端 Markdown 經安全白名單清理後呈現，僅供課程教學參考。
        </p>
        <article
          className="markdown-article"
          // overview_html is sanitized server-side via nh3 allowlist.
          dangerouslySetInnerHTML={{ __html: overview_html }}
        />
      </section>
    </div>
  );
}
