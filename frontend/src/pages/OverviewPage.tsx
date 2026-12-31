import { useFavorites } from "../utils/useFavorites";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { fetchEtfs } from "../api/etfApi";
import { EtfResults, MAX_COMPARE } from "../components/EtfResults";
import { FilterPanel } from "../components/FilterPanel";
import {
  CompareIcon,
  SlidersIcon,
} from "../components/Icons";
import { ComparePage } from "./ComparePage";
import type { EtfItem } from "../types/etf";
import {
  DEFAULT_ETF_FILTER,
  filterAndSortEtfs,
  type EtfFilterState,
} from "../utils/filterEtfs";
import "../styles/explorer.css";

interface OverviewPageProps {
  selectedTickers: string[];
  onToggleCompare: (ticker: string) => void;
  onSetSelectedTickers: (tickers: string[]) => void;
  onClearCompare: () => void;
}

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
  const [layout, setLayout] = useState<"cards" | "table">("cards");
  const { favorites, storageError, toggleFavorite } = useFavorites();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchEtfs(controller.signal, true)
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
    () => filterAndSortEtfs(etfs, filter, favorites),
    [etfs, filter, favorites]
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
    <div className="explorer">
      <div className="explorer-top">
        <header className="page-header-clean">
          <h1>ETF 總覽與比較</h1>
          <p>挑選 2～4 檔並排比較，星號收藏保存在此瀏覽器。</p>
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
            layout={layout}
            onLayout={setLayout}
          />

          {storageError && <p role="status">此瀏覽器無法儲存收藏，離開這個頁面後收藏將不會保留。</p>}

          {loading ? (
            <div className="state-card">
              <h3>正在載入台股 ETF 資料…</h3>
            </div>
          ) : error ? (
            <div className="error-banner" role="alert">{error}</div>
          ) : filteredEtfs.length === 0 ? (
            <div className="state-card">
              <h3>{filter.favoritesOnly && !favorites.size ? "尚未收藏 ETF" : "沒有符合條件的台股 ETF"}</h3>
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
              <EtfResults
                items={paginatedEtfs}
                layout={layout}
                selected={selectedSet}
                favorites={favorites}
                onFavorite={toggleFavorite}
                onCompare={onToggleCompare}
              />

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
                      {item && <span className="selected-name">{item.name}</span>}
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
