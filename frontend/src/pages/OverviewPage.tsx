import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { fetchEtfs } from "../api/etfApi";
import { BadgeLevel } from "../components/BadgeLevel";
import { FilterPanel } from "../components/FilterPanel";
import {
  CalculatorIcon,
  CheckIcon,
  CompareIcon,
  SlidersIcon,
} from "../components/Icons";
import { ComparePage } from "./ComparePage";
import { DIMENSION_ORDER, type EtfItem } from "../types/etf";
import {
  DEFAULT_ETF_FILTER,
  filterAndSortEtfs,
  type EtfFilterState,
} from "../utils/filterEtfs";
import {
  formatAum,
  formatPrice,
  formatSignedPct,
  getTaiwanTrendClass,
} from "../utils/format";

interface OverviewPageProps {
  selectedTickers: string[];
  onToggleCompare: (ticker: string) => void;
  onSetSelectedTickers: (tickers: string[]) => void;
  onClearCompare: () => void;
}

const MAX_COMPARE = 4;
const PAGE_SIZE = 24;

export function OverviewPage({
  selectedTickers,
  onToggleCompare,
  onSetSelectedTickers,
  onClearCompare,
}: OverviewPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView: "list" | "compare" =
    searchParams.get("view") === "compare" ? "compare" : "list";

  const [etfs, setEtfs] = useState<EtfItem[]>([]);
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
        // Drop any stale selected tickers that admin may have hidden
        const visibleSet = new Set(data.etfs.map((e) => e.ticker));
        const pruned = selectedTickers.filter((t) => visibleSet.has(t));
        if (pruned.length !== selectedTickers.length) {
          onSetSelectedTickers(pruned);
        }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredEtfs = useMemo(
    () => filterAndSortEtfs(etfs, filter),
    [etfs, filter]
  );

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

  const switchView = (nextView: "list" | "compare") => {
    if (nextView === "compare") {
      const nextParams: Record<string, string> = { view: "compare" };
      if (selectedTickers.length > 0) {
        nextParams.tickers = selectedTickers.join(",");
      }
      setSearchParams(nextParams, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div>
      <header className="page-header-clean">
        <h1>ETF 總覽與比較</h1>
        <p>瀏覽全市場台股 ETF，直接勾選 2 至 4 檔即可切換至並排比較。</p>
      </header>

      <div className="planner-primary-tabs" role="tablist" aria-label="總覽與比較切換">
        <button
          type="button"
          role="tab"
          aria-selected={activeView === "list"}
          className={`planner-primary-tab ${activeView === "list" ? "active" : ""}`}
          onClick={() => switchView("list")}
        >
          <SlidersIcon size={15} />
          瀏覽與篩選
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeView === "compare"}
          className={`planner-primary-tab ${
            activeView === "compare" ? "active" : ""
          }`}
          onClick={() => switchView("compare")}
        >
          <CompareIcon size={15} />
          多檔並排比較
          {selectedTickers.length > 0 && (
            <span className="nav-count-pill tabular-nums">
              {selectedTickers.length}
            </span>
          )}
        </button>
      </div>

      {activeView === "compare" ? (
        <ComparePage
          selectedTickers={selectedTickers}
          onSetSelectedTickers={onSetSelectedTickers}
          embedded
          initialEtfs={etfs}
        />
      ) : (
        <>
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
            </div>
          ) : filteredEtfs.length === 0 ? (
            <div className="state-card">
              <h3>沒有符合條件的台股 ETF</h3>
              <p>可以放寬篩選條件，或一鍵恢復預設清單。</p>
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
                  const atLimit =
                    !isSelected && selectedTickers.length >= MAX_COMPARE;
                  const trendClass = getTaiwanTrendClass(etf.price_change);

                  return (
                    <article
                      key={etf.ticker}
                      className={`etf-card etf-card--clean ${
                        isSelected ? "etf-card--selected" : ""
                      }`}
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
                          </div>
                        </div>

                        <div className="etf-price-block tabular-nums">
                          <div className="etf-price-main">
                            {formatPrice(etf.latest_price)}
                          </div>
                          <div className={`etf-price-delta ${trendClass}`}>
                            {formatSignedPct(etf.price_change_pct)}
                          </div>
                        </div>
                      </div>

                      <p className="etf-summary etf-summary--compact">
                        {etf.summary}
                      </p>

                      <div className="etf-badges-row">
                        {DIMENSION_ORDER.map((dimKey) => {
                          const dim = etf.evaluation[dimKey];
                          return (
                            <div key={dimKey} className="etf-badge-pair">
                              <span className="etf-badge-name">{dim.title}</span>
                              <BadgeLevel level={dim.level} label={dim.label} />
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
                          {isSelected ? (
                            <CheckIcon size={15} />
                          ) : (
                            <CompareIcon size={15} />
                          )}
                          {isSelected ? "已選比較" : "加入比較"}
                        </button>

                        <div className="etf-card-footer-links">
                          <Link
                            to={`/planner?tickers=${encodeURIComponent(etf.ticker)}`}
                            className="detail-link detail-link--subtle"
                          >
                            <CalculatorIcon size={14} />
                            試算
                          </Link>
                          <Link
                            to={`/etf/${encodeURIComponent(etf.ticker)}`}
                            className="detail-link"
                          >
                            詳情 →
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>

              {totalPages > 1 && (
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
                    第 <strong>{safePage}</strong> / <strong>{totalPages}</strong> 頁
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
              )}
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
                    <span
                      key={ticker}
                      className="selected-ticker-chip tabular-nums"
                    >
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
                  onClick={() => switchView("compare")}
                >
                  {selectedTickers.length < 2
                    ? "請再選 1 檔比較"
                    : `開始並排比較 (${selectedTickers.length}) →`}
                </button>
              </div>
            </aside>
          )}
        </>
      )}
    </div>
  );
}
