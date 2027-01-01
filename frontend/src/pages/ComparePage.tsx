import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { fetchEtfCompare, fetchEtfs } from "../api/etfApi";
import { BadgeLevel } from "../components/BadgeLevel";
import { CompareChart } from "../components/CompareChart";
import {
  ArrowLeftIcon,
  CalculatorIcon,
  CheckIcon,
  SearchIcon,
} from "../components/Icons";
import {
  DIMENSION_ORDER,
  type EtfCompareResponse,
  type EtfItem,
} from "../types/etf";
import {
  formatAum,
  formatDateTime,
  formatPct,
  formatPrice,
  formatSignedLots,
  formatSignedPct,
  formatVolume,
  getMacroOutlookLevel,
  getTaiwanTrendClass,
} from "../utils/format";
import { Button } from "glisse";

interface ComparePageProps {
  selectedTickers: string[];
  onSetSelectedTickers: (tickers: string[]) => void;
  embedded?: boolean;
  initialEtfs?: EtfItem[];
}

function parseTickersParam(raw: string | null): string[] {
  if (!raw) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(",")) {
    const clean = part.trim().toUpperCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
    if (result.length >= 4) {
      break;
    }
  }
  return result;
}

export function ComparePage({
  selectedTickers,
  onSetSelectedTickers,
  embedded = false,
  initialEtfs,
}: ComparePageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [allEtfs, setAllEtfs] = useState<EtfItem[]>(initialEtfs ?? []);
  const [compareData, setCompareData] = useState<EtfCompareResponse | null>(
    null
  );
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");

  useEffect(() => {
    if (initialEtfs && initialEtfs.length > 0) {
      setAllEtfs(initialEtfs);
    }
  }, [initialEtfs]);

  const urlTickers = useMemo(
    () => parseTickersParam(searchParams.get("tickers")),
    [searchParams]
  );

  // Sync URL -> shared state if URL has tickers; otherwise push shared state to URL
  useEffect(() => {
    if (urlTickers.length > 0) {
      const same =
        urlTickers.length === selectedTickers.length &&
        urlTickers.every((t, i) => t === selectedTickers[i]);
      if (!same) {
        onSetSelectedTickers(urlTickers);
      }
    } else if (selectedTickers.length >= 2) {
      const nextParams: Record<string, string> = {
        tickers: selectedTickers.join(","),
      };
      if (embedded) nextParams.view = "compare";
      setSearchParams(nextParams, { replace: true });
    }
  }, [urlTickers, selectedTickers, onSetSelectedTickers, setSearchParams, embedded]);

  // Load full list of ETFs if not passed from parent
  useEffect(() => {
    if (initialEtfs && initialEtfs.length > 0) {
      if (
        urlTickers.length === 0 &&
        selectedTickers.length === 0 &&
        initialEtfs.length >= 2
      ) {
        const defaults = [initialEtfs[0].ticker, initialEtfs[1].ticker];
        onSetSelectedTickers(defaults);
        const nextParams: Record<string, string> = { tickers: defaults.join(",") };
        if (embedded) nextParams.view = "compare";
        setSearchParams(nextParams, { replace: true });
      }
      return;
    }

    const controller = new AbortController();
    fetchEtfs(controller.signal)
      .then((res) => {
        setAllEtfs(res.etfs);
        if (
          urlTickers.length === 0 &&
          selectedTickers.length === 0 &&
          res.etfs.length >= 2
        ) {
          const defaults = [res.etfs[0].ticker, res.etfs[1].ticker];
          onSetSelectedTickers(defaults);
          const nextParams: Record<string, string> = { tickers: defaults.join(",") };
          if (embedded) nextParams.view = "compare";
          setSearchParams(nextParams, { replace: true });
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError(err instanceof Error ? err.message : "無法載入 ETF 清單");
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEtfs?.length]);

  const activeTickers = urlTickers.length > 0 ? urlTickers : selectedTickers;
  const activeKey = activeTickers.join(",");
  const [pickerOpen, setPickerOpen] = useState(activeTickers.length < 2);
  const showPicker = pickerOpen || activeTickers.length < 2;

  const etfByTicker = useMemo(
    () => new Map(allEtfs.map((e) => [e.ticker, e])),
    [allEtfs]
  );

  const popularEtfs = useMemo(() => {
    return [...allEtfs]
      .sort((a, b) => {
        if (b.avg_daily_volume !== a.avg_daily_volume) {
          return b.avg_daily_volume - a.avg_daily_volume;
        }
        if (b.aum_billion !== a.aum_billion) {
          return b.aum_billion - a.aum_billion;
        }
        return a.ticker.localeCompare(b.ticker);
      })
      .slice(0, 10);
  }, [allEtfs]);

  const pickerResults = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) {
      return {
        isSearching: false,
        totalMatches: popularEtfs.length,
        items: popularEtfs,
      };
    }

    const matched = allEtfs.filter((etf) => {
      const haystack =
        `${etf.ticker} ${etf.name} ${etf.category_label} ${etf.tracking_index}`.toLowerCase();
      return haystack.includes(q);
    });

    matched.sort((a, b) => {
      const aTicker = a.ticker.toLowerCase();
      const bTicker = b.ticker.toLowerCase();
      const aExact = aTicker === q ? 2 : aTicker.startsWith(q) ? 1 : 0;
      const bExact = bTicker === q ? 2 : bTicker.startsWith(q) ? 1 : 0;
      if (bExact !== aExact) {
        return bExact - aExact;
      }
      return b.avg_daily_volume - a.avg_daily_volume;
    });

    return {
      isSearching: true,
      totalMatches: matched.length,
      items: matched.slice(0, 12),
    };
  }, [allEtfs, pickerQuery, popularEtfs]);

  // Fetch comparison data whenever 2-4 tickers are active
  useEffect(() => {
    if (activeTickers.length < 2 || activeTickers.length > 4) {
      setCompareData(null);
      setLoadingCompare(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoadingCompare(true);
    setError(null);

    fetchEtfCompare(activeTickers, controller.signal)
      .then((res) => setCompareData(res))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setCompareData(null);
        setError(err instanceof Error ? err.message : "無法載入比較資料");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingCompare(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);

  const handleToggleTicker = (ticker: string) => {
    const exists = activeTickers.includes(ticker);
    let next: string[];
    if (exists) {
      next = activeTickers.filter((t) => t !== ticker);
    } else {
      if (activeTickers.length >= 4) {
        return;
      }
      next = [...activeTickers, ticker];
    }
    onSetSelectedTickers(next);
    const nextParams: Record<string, string> = {};
    if (embedded) nextParams.view = "compare";
    if (next.length > 0) nextParams.tickers = next.join(",");
    setSearchParams(nextParams, { replace: true });
  };

  const isLeader = (list: string[] | undefined, ticker: string) =>
    Boolean(list && list.includes(ticker));

  return (
    <div>
      {!embedded && (
        <>
          <div className="breadcrumb-bar">
            <Link to="/etfs" className="back-link">
              <ArrowLeftIcon size={16} />
              返回 ETF 總覽
            </Link>

            {activeTickers.length >= 1 && (
              <Link
                to={`/planner?tickers=${encodeURIComponent(activeTickers.join(","))}`}
                className="btn btn-secondary btn-sm"
              >
                <CalculatorIcon size={14} />
                帶入金額時間試算 →
              </Link>
            )}
          </div>

          <header className="page-header-clean">
            <h1>多檔並排比較</h1>
            <p>挑選 2 至 4 檔台股 ETF，同場對照含息報酬走勢與四大面向燈號。</p>
          </header>
        </>
      )}

      <section className="compare-selector-panel" aria-label="選擇比較標的">
        <div className="compare-selector-head">
          <span className="match-counter tabular-nums">
            已選 <strong>{activeTickers.length}</strong> / 4 檔
          </span>
          {embedded && activeTickers.length >= 1 ? (
            <Link
              to={`/planner?tickers=${encodeURIComponent(activeTickers.join(","))}`}
              className="btn btn-primary btn-sm"
            >
              <CalculatorIcon size={14} />
              帶入金額時間試算 →
            </Link>
          ) : (
            <span className="filter-inline-label">
              網址已同步更新，可直接分享目前比較組合
            </span>
          )}
        </div>

        <div className="compare-selected-row" aria-label="目前選取的比較標的">
          {activeTickers.length === 0 ? (
            <span className="compare-empty-hint">
              尚未選取標的，請於下方搜尋或點選熱門 ETF 加入比較。
            </span>
          ) : (
            activeTickers.map((ticker) => {
              const item = etfByTicker.get(ticker);
              return (
                <span
                  key={ticker}
                  className="compare-selected-chip tabular-nums"
                >
                  <strong>{ticker}</strong>
                  {item ? ` ${item.name}` : ""}
                  <button
                    type="button"
                    className="compare-selected-remove"
                    aria-label={`移除 ${ticker}`}
                    onClick={() => handleToggleTicker(ticker)}
                  >
                    ×
                  </button>
                </span>
              );
            })
          )}
        </div>

        {activeTickers.length >= 2 && (
          <button type="button" className="picker-toggle" aria-expanded={showPicker}
            aria-controls="compare-picker" onClick={() => setPickerOpen(!pickerOpen)}>
            {showPicker ? "收起選股區 −" : "調整比較標的 ＋"}
          </button>
        )}
        <div id="compare-picker" hidden={!showPicker}>
          <div className="compare-picker-search-row">
            <div className="search-field compare-picker-search">
              <span className="search-field-icon">
                <SearchIcon size={16} />
              </span>
              <input
                type="search"
                className="search-input"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="搜尋代號、名稱或類型"
                aria-label="搜尋代號或名稱加入比較"
              />
            </div>
            {pickerQuery.trim() !== "" && (
              <Button
                type="button"
                size="md"
                onClick={() => setPickerQuery("")}
              >
                清除搜尋
              </Button>
            )}
          </div>

          <div className="compare-picker-caption tabular-nums">
            {pickerResults.isSearching
              ? pickerResults.totalMatches > 12
                ? `符合「${pickerQuery.trim()}」共 ${pickerResults.totalMatches} 檔（顯示前 12 檔）`
                : `符合「${pickerQuery.trim()}」共 ${pickerResults.totalMatches} 檔`
              : `熱門成交量快速挑選（前 ${pickerResults.items.length} 檔・共收錄 ${allEtfs.length} 檔）`}
          </div>

          {pickerResults.items.length === 0 ? (
            <p className="compare-picker-empty">
              找不到符合「{pickerQuery.trim()}」的台股 ETF，請嘗試其他代號或關鍵字。
            </p>
          ) : (
            <div className="compare-chips-wrap">
              {pickerResults.items.map((etf) => {
                const active = activeTickers.includes(etf.ticker);
                const disabled = !active && activeTickers.length >= 4;
                return (
                  <button
                    key={etf.ticker}
                    type="button"
                    className={`chip-btn tabular-nums ${active ? "active" : ""}`}
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => handleToggleTicker(etf.ticker)}
                  >
                    {active && <CheckIcon size={14} />}
                    {etf.ticker} {etf.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {error && <div className="error-banner">{error}</div>}

      {activeTickers.length < 2 ? (
        <div className="state-card">
          <h3>請至少選擇 2 檔台股 ETF</h3>
          <p>點選上方代號標籤即可即時載入含息還原走勢疊圖與四大面向對照表。</p>
        </div>
      ) : loadingCompare ? (
        <div className="state-card">
          <h3>正在計算正規化走勢與比較數據…</h3>
          <p>請稍候片刻。</p>
        </div>
      ) : compareData ? (
        <>
          <section className="compare-insights" aria-label="比較重點">
            {([
              ["lowest_expense", "最低費用率", "expense_ratio"],
              ["highest_yield", "最高殖利率", "dividend_yield"],
              ["highest_return", "最高近一年報酬", "annual_return_1y"],
              ["lowest_volatility", "最低年化波動度", "volatility_1y"],
            ] as const).map(([key, label, field]) => {
              const leaders = compareData.etfs.filter(e => compareData.highlights[key].includes(e.ticker));
              if (!leaders.length) return null;
              return (
                <div key={key}>
                  {label}
                  <strong>{key === "highest_return" ? formatSignedPct(leaders[0][field]) : formatPct(leaders[0][field])}</strong>
                  <span>{leaders.map(e => e.ticker).join("、")}</span>
                </div>
              );
            })}
          </section>
          <CompareChart
            series={compareData.normalized_series}
            commonDates={compareData.common_dates}
          />

          <section aria-label="四大面向與量化數據對照表">
            <h2 className="section-heading">四大面向燈號與量化指標對照</h2>
            <p className="section-subcopy">
              綠底標示組內各項最高或最低值。高殖利率不代表高總報酬，請搭配波動度與費用率一併評估。
            </p>

            <div className="compare-table-wrap" role="region" aria-label="比較明細，可左右捲動" tabIndex={0}>
              <table className="compare-table">
                <thead>
                  <tr>
                    <th scope="col">比較項目</th>
                    {compareData.etfs.map((etf) => (
                      <th key={etf.ticker} scope="col">
                        <Link to={`/etf/${encodeURIComponent(etf.ticker)}`}>
                          <span className="compare-col-ticker tabular-nums">
                            {etf.ticker}
                          </span>
                          <span className="compare-col-name">{etf.name}</span>
                        </Link>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  <tr className="table-section-divider">
                    <td colSpan={compareData.etfs.length + 1}>
                      基本特性與最新市場報價
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">分類 / 掛牌市場</th>
                    {compareData.etfs.map((etf) => (
                      <td key={etf.ticker}>
                        {etf.category_label} · {etf.exchange_label}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">配息頻率</th>
                    {compareData.etfs.map((etf) => (
                      <td key={etf.ticker}>{etf.dividend_frequency_label}</td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">報價來源 / 更新時間</th>
                    {compareData.etfs.map(etf => (
                      <td key={etf.ticker}>
                        {etf.price_source_label}<br />{formatDateTime(etf.price_updated_at)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">最新收盤價 / 漲跌幅</th>
                    {compareData.etfs.map((etf) => (
                      <td key={etf.ticker}>
                        <div>{formatPrice(etf.latest_price)}</div>
                        <div className={getTaiwanTrendClass(etf.price_change)}>
                          {formatSignedPct(etf.price_change_pct)}
                        </div>
                      </td>
                    ))}
                  </tr>

                  <tr className="table-section-divider">
                    <td colSpan={compareData.etfs.length + 1}>
                      四大面向三級燈號（基本面・籌碼面・技術面・環境面）
                    </td>
                  </tr>
                  {DIMENSION_ORDER.map((dimKey) => (
                    <tr key={dimKey}>
                      <th scope="row">
                        {compareData.etfs[0]?.evaluation[dimKey]?.title ?? dimKey}
                      </th>
                      {compareData.etfs.map((etf) => {
                        const evalItem = etf.evaluation[dimKey];
                        return (
                          <td key={etf.ticker}>
                            <BadgeLevel
                              level={evalItem.level}
                              label={evalItem.label}
                            />
                            <div
                              style={{
                                fontSize: "0.8rem",
                                color: "var(--ink-secondary)",
                                marginTop: "0.3rem",
                              }}
                            >
                              {evalItem.metric_text}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}

                  <tr className="table-section-divider">
                    <td colSpan={compareData.etfs.length + 1}>
                      單項量化指標比較（高亮標示該項領先）
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">總費用率（越低越佳）</th>
                    {compareData.etfs.map((etf) => {
                      const best = isLeader(
                        compareData.highlights.lowest_expense,
                        etf.ticker
                      );
                      return (
                        <td
                          key={etf.ticker}
                          className={best ? "leader-cell" : undefined}
                        >
                          {formatPct(etf.expense_ratio)}
                          {best && <span className="leader-tag">最低</span>}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th scope="row">近一年年化殖利率</th>
                    {compareData.etfs.map((etf) => {
                      const best = isLeader(
                        compareData.highlights.highest_yield,
                        etf.ticker
                      );
                      return (
                        <td
                          key={etf.ticker}
                          className={best ? "leader-cell" : undefined}
                        >
                          {formatPct(etf.dividend_yield)}
                          {best && <span className="leader-tag">最高</span>}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th scope="row">近一年參考報酬率</th>
                    {compareData.etfs.map((etf) => {
                      const best = isLeader(
                        compareData.highlights.highest_return,
                        etf.ticker
                      );
                      return (
                        <td
                          key={etf.ticker}
                          className={best ? "leader-cell" : undefined}
                        >
                          {formatSignedPct(etf.annual_return_1y)}
                          {best && <span className="leader-tag">最高</span>}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th scope="row">近一年年化波動度（越低越穩）</th>
                    {compareData.etfs.map((etf) => {
                      const best = isLeader(
                        compareData.highlights.lowest_volatility,
                        etf.ticker
                      );
                      return (
                        <td
                          key={etf.ticker}
                          className={best ? "leader-cell" : undefined}
                        >
                          {formatPct(etf.volatility_1y)}
                          {best && <span className="leader-tag">最低</span>}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th scope="row">基金規模</th>
                    {compareData.etfs.map((etf) => {
                      const best = isLeader(
                        compareData.highlights.largest_aum,
                        etf.ticker
                      );
                      return (
                        <td
                          key={etf.ticker}
                          className={best ? "leader-cell" : undefined}
                        >
                          {formatAum(etf.aum_billion)}
                          {best && <span className="leader-tag">最大</span>}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th scope="row">日均成交量</th>
                    {compareData.etfs.map((etf) => {
                      const best = isLeader(
                        compareData.highlights.highest_volume,
                        etf.ticker
                      );
                      return (
                        <td
                          key={etf.ticker}
                          className={best ? "leader-cell" : undefined}
                        >
                          {formatVolume(etf.avg_daily_volume)}
                          {best && <span className="leader-tag">最高</span>}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th scope="row">近 5 日三大法人買賣超</th>
                    {compareData.etfs.map((etf) => (
                      <td
                        key={etf.ticker}
                        className={getTaiwanTrendClass(
                          etf.institutional_net_buy_5d
                        )}
                      >
                        {formatSignedLots(etf.institutional_net_buy_5d)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">20 日月線狀態</th>
                    {compareData.etfs.map((etf) => (
                      <td
                        key={etf.ticker}
                        className={etf.above_ma20 ? "trend-up" : "trend-down"}
                      >
                        {etf.above_ma20 ? "站上 20MA" : "跌破 20MA"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">環境面狀態</th>
                    {compareData.etfs.map((etf) => (
                      <td key={etf.ticker}>
                        <BadgeLevel
                          level={getMacroOutlookLevel(etf.macro_outlook)}
                          label={etf.macro_outlook_label}
                        />
                        {etf.macro_summary && (
                          <div
                            style={{
                              fontSize: "0.8rem",
                              color: "var(--ink-secondary)",
                              marginTop: "0.3rem",
                              lineHeight: 1.45,
                            }}
                          >
                            {etf.macro_summary}
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">追蹤指數</th>
                    {compareData.etfs.map((etf) => (
                      <td
                        key={etf.ticker}
                        style={{
                          fontSize: "0.84rem",
                          color: "var(--ink-secondary)",
                        }}
                      >
                        {etf.tracking_index}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
