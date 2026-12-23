import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { fetchEtfs } from "../api/etfApi";
import { BadgeLevel } from "../components/BadgeLevel";
import { FilterPanel } from "../components/FilterPanel";
import {
  BookOpenIcon,
  CalculatorIcon,
  ChartIcon,
  CheckIcon,
  CompareIcon,
  InfoIcon,
  SparklesIcon,
} from "../components/Icons";
import { DIMENSION_ORDER, type EtfItem } from "../types/etf";
import {
  DEFAULT_ETF_FILTER,
  filterAndSortEtfs,
  type EtfFilterState,
} from "../utils/filterEtfs";
import {
  formatAum,
  formatDateTime,
  formatPrice,
  formatSignedNumber,
  formatSignedPct,
  getTaiwanTrendClass,
} from "../utils/format";

interface OverviewPageProps {
  selectedTickers: string[];
  onToggleCompare: (ticker: string) => void;
  onClearCompare: () => void;
}

const MAX_COMPARE = 4;
const PAGE_SIZE = 24;

export function OverviewPage({
  selectedTickers,
  onToggleCompare,
  onClearCompare,
}: OverviewPageProps) {
  const navigate = useNavigate();
  const [etfs, setEtfs] = useState<EtfItem[]>([]);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<EtfFilterState>(DEFAULT_ETF_FILTER);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchEtfs(controller.signal)
      .then((data) => {
        setEtfs(data.etfs);
        setLastUpdatedAt(data.last_updated_at);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError(err instanceof Error ? err.message : "無法載入台股 ETF 資料");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  const filteredEtfs = useMemo(
    () => filterAndSortEtfs(etfs, filter),
    [etfs, filter]
  );

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [filter]);

  const totalPages = Math.max(1, Math.ceil(filteredEtfs.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedEtfs = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredEtfs.slice(start, start + PAGE_SIZE);
  }, [filteredEtfs, safePage]);

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const selectedSet = useMemo(
    () => new Set(selectedTickers),
    [selectedTickers]
  );

  const etfByTicker = useMemo(
    () => new Map(etfs.map((e) => [e.ticker, e])),
    [etfs]
  );

  const handleGoCompare = () => {
    if (selectedTickers.length < 2) {
      return;
    }
    navigate(`/compare?tickers=${encodeURIComponent(selectedTickers.join(","))}`);
  };

  return (
    <div>
      <header className="editorial-hero">
        <div>
          <div className="hero-eyebrow">
            <InfoIcon size={14} />
            台灣股市 ETF 量化評析・全台幣計價
          </div>
          <h1 className="hero-title">台股 ETF 總覽與條件篩選</h1>
          <p className="hero-lead">
            透過即時滑桿篩選費用率、殖利率、基金規模與波動度，並以公開透明的「基本面、籌碼面、技術面、環境面」四大面向三級燈號檢視各檔
            ETF 特性。本站不計算單一總分，協助你依自身投資目標客觀並排比較。
          </p>
        </div>

        <div className="hero-meta-box tabular-nums">
          <span>
            收錄標的：<strong>{etfs.length} 檔台股 ETF</strong>
          </span>
          <span>
            報價更新：<strong>{formatDateTime(lastUpdatedAt)}</strong>
          </span>
          <span>僅顯示後端排程快取報價（台股慣例：紅漲綠跌）</span>
        </div>
      </header>

      <section className="onboarding-strip" aria-label="新手入門與試算導覽">
        <div className="onboarding-strip-text">
          <strong>第一次接觸台股 ETF？</strong>
          <span>先看 3 分鐘白話圖解，或直接做動態問答讓 AI 幫你規劃並對照投入金額與時間。</span>
        </div>
        <div className="onboarding-strip-actions">
          <Link to="/guide" className="btn btn-secondary btn-sm">
            <BookOpenIcon size={14} />
            認識 ETF
          </Link>
          <Link to="/planner" className="btn btn-primary btn-sm">
            <SparklesIcon size={14} />
            試算與 AI 解析 →
          </Link>
        </div>
      </section>

      <FilterPanel
        filter={filter}
        onChange={setFilter}
        matchedCount={filteredEtfs.length}
        totalCount={etfs.length}
      />

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <div className="state-card">
          <h3>正在載入台股 ETF 資料…</h3>
          <p>請稍候片刻。</p>
        </div>
      ) : filteredEtfs.length === 0 ? (
        <div className="state-card">
          <h3>沒有符合目前條件的台股 ETF</h3>
          <p>
            目前的滑桿門檻或燈號條件較為嚴格，建議放寬數值或一鍵重設所有篩選條件。
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setFilter(DEFAULT_ETF_FILTER)}
          >
            重設篩選條件
          </button>
        </div>
      ) : (
        <>
          <section className="etf-grid" aria-label="台股 ETF 清單">
            {paginatedEtfs.map((etf) => {
              const isSelected = selectedSet.has(etf.ticker);
              const atLimit = !isSelected && selectedTickers.length >= MAX_COMPARE;
              const trendClass = getTaiwanTrendClass(etf.price_change);

              return (
                <article
                  key={etf.ticker}
                  className={`etf-card ${isSelected ? "etf-card--selected" : ""}`}
                >
                  <div className="etf-card-header">
                    <div>
                      <div className="etf-ticker-row">
                        <Link
                          to={`/etf/${encodeURIComponent(etf.ticker)}`}
                          className="etf-ticker tabular-nums"
                        >
                          {etf.ticker}
                        </Link>
                        <Link
                          to={`/etf/${encodeURIComponent(etf.ticker)}`}
                          className="etf-name"
                        >
                          {etf.name}
                        </Link>
                      </div>
                      <div className="etf-meta-line tabular-nums">
                        <span className="meta-pill">{etf.category_label}</span>
                        <span>{etf.dividend_frequency_label}</span>
                        <span>·</span>
                        <span>規模 {formatAum(etf.aum_billion)}</span>
                        <span>·</span>
                        <span>{etf.price_source_label}</span>
                      </div>
                    </div>

                    <div className="etf-price-block tabular-nums">
                      <div className="etf-price-main">
                        {formatPrice(etf.latest_price)}
                      </div>
                      <div className={`etf-price-delta ${trendClass}`}>
                        {formatSignedNumber(etf.price_change)} (
                        {formatSignedPct(etf.price_change_pct)})
                      </div>
                    </div>
                  </div>

                  <p className="etf-summary">{etf.summary}</p>

                  <div className="etf-eval-grid">
                    {DIMENSION_ORDER.map((dimKey) => {
                      const dim = etf.evaluation[dimKey];
                      return (
                        <div key={dimKey} className="etf-eval-item">
                          <div className="etf-eval-top">
                            <span className="etf-eval-title">{dim.title}</span>
                            <BadgeLevel level={dim.level} label={dim.label} />
                          </div>
                          <span className="etf-eval-metric tabular-nums">
                            {dim.metric_text}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="etf-card-footer">
                    <button
                      type="button"
                      className={`compare-toggle-btn ${
                        isSelected ? "selected" : ""
                      }`}
                      disabled={atLimit}
                      onClick={() => onToggleCompare(etf.ticker)}
                      title={
                        atLimit
                          ? "最多可同時比較 4 檔 ETF"
                          : isSelected
                          ? "從比較清單移除"
                          : "加入並排比較"
                      }
                    >
                      {isSelected ? <CheckIcon size={15} /> : <CompareIcon size={15} />}
                      {isSelected ? "已加入比較" : "加入比較"}
                    </button>

                    <div className="etf-card-footer-links">
                      <Link
                        to={`/planner?tickers=${encodeURIComponent(etf.ticker)}`}
                        className="detail-link detail-link--subtle"
                        title={`將 ${etf.ticker} 帶入金額與時間試算`}
                      >
                        <CalculatorIcon size={14} />
                        試算
                      </Link>
                      <Link
                        to={`/etf/${encodeURIComponent(etf.ticker)}`}
                        className="detail-link"
                      >
                        <ChartIcon size={15} />
                        詳情與走勢 →
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          <nav className="pagination-bar" aria-label="ETF 清單分頁導覽">
            <button
              type="button"
              className="pagination-btn"
              disabled={safePage <= 1}
              onClick={() => handlePageChange(safePage - 1)}
            >
              上一頁
            </button>
            <span className="pagination-status tabular-nums">
              第 <strong>{safePage}</strong> / <strong>{totalPages}</strong> 頁（共{" "}
              <strong>{filteredEtfs.length}</strong> 檔）
            </span>
            <button
              type="button"
              className="pagination-btn"
              disabled={safePage >= totalPages}
              onClick={() => handlePageChange(safePage + 1)}
            >
              下一頁
            </button>
          </nav>
        </>
      )}

      {selectedTickers.length > 0 && (
        <aside className="floating-compare-bar" aria-label="已選取比較清單">
          <div className="floating-compare-left">
            <span className="floating-compare-label tabular-nums">
              已選 {selectedTickers.length} / {MAX_COMPARE} 檔：
            </span>
            {selectedTickers.map((ticker) => {
              const item = etfByTicker.get(ticker);
              return (
                <span key={ticker} className="selected-ticker-chip tabular-nums">
                  <strong>{ticker}</strong>
                  {item ? ` ${item.name}` : ""}
                  <button
                    type="button"
                    className="selected-ticker-remove"
                    aria-label={`移除 ${ticker}`}
                    onClick={() => onToggleCompare(ticker)}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>

          <div className="floating-compare-actions">
            <button
              type="button"
              className="floating-clear-btn"
              onClick={onClearCompare}
            >
              清空
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={selectedTickers.length < 2}
              onClick={handleGoCompare}
            >
              {selectedTickers.length < 2
                ? "請再選 1 檔比較"
                : `開始並排比較 (${selectedTickers.length}) →`}
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
