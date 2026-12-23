import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  fetchAiStatus,
  fetchEtfs,
  requestAiRecommendation,
  runSimulation,
} from "../api/etfApi";
import { AdvisorWizard } from "../components/AdvisorWizard";
import { AiResultPanel } from "../components/AiResultPanel";
import {
  CalculatorIcon,
  InfoIcon,
  SearchIcon,
  SparklesIcon,
} from "../components/Icons";
import { SimulationChart } from "../components/SimulationChart";
import type {
  AdvisorProfile,
  AiRecommendResponse,
  EtfItem,
  InvestType,
  QaTranscriptEntry,
  SimulationMode,
  SimulationResponse,
} from "../types/etf";
import {
  formatPct,
  formatSignedPct,
  formatSignedTwd,
  formatTwd,
  getTaiwanTrendClass,
} from "../utils/format";

const FUTURE_YEAR_OPTIONS = [1, 3, 5, 10, 20];
const HISTORICAL_YEAR_OPTIONS = [1, 2, 3];
const MONTHLY_QUICK = [3_000, 5_000, 10_000, 20_000];
const LUMP_QUICK = [50_000, 100_000, 300_000, 500_000];

function parseTickersQuery(raw: string | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const clean = part.trim().toUpperCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
    if (out.length >= 4) break;
  }
  return out;
}

export function PlannerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const simulatorSectionRef = useRef<HTMLElement | null>(null);
  const aiSectionRef = useRef<HTMLDivElement | null>(null);

  const [allEtfs, setAllEtfs] = useState<EtfItem[]>([]);
  const [pickerQuery, setPickerQuery] = useState("");
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [aiModel, setAiModel] = useState("gemini-2.5-flash");

  // Simulator parameters
  const initialTickersFromUrl = useMemo(
    () => parseTickersQuery(searchParams.get("tickers")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [simTickers, setSimTickers] = useState<string[]>(initialTickersFromUrl);
  const [simWeights, setSimWeights] = useState<Record<string, number> | null>(
    null
  );
  const [simMode, setSimMode] = useState<SimulationMode>("future");
  const [investType, setInvestType] = useState<InvestType>("dca");
  const [initialAmount, setInitialAmount] = useState<number>(100_000);
  const [monthlyAmount, setMonthlyAmount] = useState<number>(10_000);
  const [years, setYears] = useState<number>(10);
  const [reinvestDividends, setReinvestDividends] = useState<boolean>(true);
  const [showCombined, setShowCombined] = useState<boolean>(true);

  const [simData, setSimData] = useState<SimulationResponse | null>(null);
  const [simLoading, setSimLoading] = useState<boolean>(false);
  const [simError, setSimError] = useState<string | null>(null);

  // AI advisor state
  const [aiResult, setAiResult] = useState<AiRecommendResponse | null>(null);
  const [aiResultId, setAiResultId] = useState<number>(0);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [wizardKey, setWizardKey] = useState<number>(0);

  // Load ETF list & AI status on mount
  useEffect(() => {
    const controller = new AbortController();
    fetchEtfs(controller.signal)
      .then((res) => {
        setAllEtfs(res.etfs);
        if (initialTickersFromUrl.length === 0 && res.etfs.length > 0) {
          const preferred = ["0050", "00878"].filter((t) =>
            res.etfs.some((e) => e.ticker === t)
          );
          const defaults =
            preferred.length >= 2
              ? preferred
              : res.etfs.slice(0, Math.min(2, res.etfs.length)).map((e) => e.ticker);
          setSimTickers(defaults);
        }
      })
      .catch(() => {
        // Ignore; error handled on simulation call if needed.
      });

    fetchAiStatus(controller.signal)
      .then((st) => {
        setAiConfigured(st.configured);
        setAiModel(st.model);
      })
      .catch(() => {
        setAiConfigured(false);
      });

    return () => controller.abort();
  }, [initialTickersFromUrl.length]);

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
        return b.aum_billion - a.aum_billion;
      })
      .slice(0, 10);
  }, [allEtfs]);

  const pickerResults = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) {
      return { isSearching: false, items: popularEtfs, total: popularEtfs.length };
    }
    const matched = allEtfs.filter((e) =>
      `${e.ticker} ${e.name} ${e.category_label} ${e.tracking_index}`
        .toLowerCase()
        .includes(q)
    );
    matched.sort((a, b) => {
      const aExact = a.ticker.toLowerCase() === q ? 2 : a.ticker.toLowerCase().startsWith(q) ? 1 : 0;
      const bExact = b.ticker.toLowerCase() === q ? 2 : b.ticker.toLowerCase().startsWith(q) ? 1 : 0;
      if (bExact !== aExact) return bExact - aExact;
      return b.avg_daily_volume - a.avg_daily_volume;
    });
    return {
      isSearching: true,
      items: matched.slice(0, 12),
      total: matched.length,
    };
  }, [allEtfs, pickerQuery, popularEtfs]);

  const effectiveYears =
    simMode === "historical" ? Math.min(3, Math.max(1, years)) : years;

  const amountValidationHint = useMemo(() => {
    const cleanInit = Math.round(initialAmount);
    const cleanMonthly = Math.round(monthlyAmount);
    if (investType === "lump_sum" && cleanInit < 1000) {
      return "單筆投入金額至少需為 NT$1,000 才可進行試算。";
    }
    if (investType === "dca" && cleanMonthly < 1000) {
      return "每月定期定額金額至少需為 NT$1,000 才可進行試算。";
    }
    if (investType === "both" && (cleanInit < 1000 || cleanMonthly < 1000)) {
      return "單筆＋定期定額模式下，單筆與每月金額皆至少需為 NT$1,000。";
    }
    return null;
  }, [investType, initialAmount, monthlyAmount]);

  // Debounced simulation request whenever valid simulator inputs change
  useEffect(() => {
    if (simTickers.length === 0) {
      setSimData(null);
      setSimError(null);
      return;
    }
    if (amountValidationHint) {
      setSimError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSimLoading(true);
      setSimError(null);
      runSimulation(
        {
          tickers: simTickers,
          weights: simWeights,
          mode: simMode,
          invest_type: investType,
          initial_amount: investType === "dca" ? 0 : Math.round(initialAmount),
          monthly_amount: investType === "lump_sum" ? 0 : Math.round(monthlyAmount),
          years: effectiveYears,
          reinvest_dividends: reinvestDividends,
        },
        controller.signal
      )
        .then((res) => setSimData(res))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setSimError(err instanceof Error ? err.message : "無法計算試算結果");
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSimLoading(false);
          }
        });
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    simTickers,
    simWeights,
    simMode,
    investType,
    initialAmount,
    monthlyAmount,
    effectiveYears,
    reinvestDividends,
    amountValidationHint,
  ]);

  const applySuggestedSimulation = (res: AiRecommendResponse) => {
    const s = res.suggested_simulation;
    const targetMode = res.simulation_preview.mode;
    setSimMode(targetMode);
    setSimTickers(s.tickers);
    setSimWeights(s.weights);
    setInvestType(s.invest_type);
    if (s.initial_amount > 0) setInitialAmount(Math.round(s.initial_amount));
    if (s.monthly_amount > 0) setMonthlyAmount(Math.round(s.monthly_amount));
    setYears(targetMode === "historical" ? Math.min(3, Math.max(1, s.years)) : s.years);
    setReinvestDividends(s.reinvest_dividends);
    setShowCombined(true);
    setSearchParams({ tickers: s.tickers.join(",") }, { replace: true });
  };

  const handleWizardSubmit = async (
    profile: AdvisorProfile,
    transcript: QaTranscriptEntry[]
  ) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestAiRecommendation({
        mode: "qa",
        profile,
        qa_transcript: transcript,
      });
      setAiResult(res);
      setAiResultId((n) => n + 1);
      if (res.auto_apply_simulation) {
        applySuggestedSimulation(res);
      }
    } catch (err: unknown) {
      setAiError(
        err instanceof Error ? err.message : "無法取得 AI 解析，請稍後再試。"
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleAnalyzeCurrentSimulation = async () => {
    if (simTickers.length === 0 || amountValidationHint) return;
    setAiLoading(true);
    setAiError(null);
    aiSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

    try {
      const res = await requestAiRecommendation({
        mode: "analyze_simulation",
        simulation: {
          tickers: simTickers,
          weights: simWeights,
          mode: simMode,
          invest_type: investType,
          initial_amount: investType === "dca" ? 0 : Math.round(initialAmount),
          monthly_amount: investType === "lump_sum" ? 0 : Math.round(monthlyAmount),
          years: effectiveYears,
          reinvest_dividends: reinvestDividends,
        },
      });
      setAiResult(res);
      setAiResultId((n) => n + 1);
    } catch (err: unknown) {
      setAiError(
        err instanceof Error ? err.message : "無法取得 AI 解析，請稍後再試。"
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleToggleTicker = (ticker: string) => {
    setSimWeights(null);
    const next = simTickers.includes(ticker)
      ? simTickers.filter((t) => t !== ticker)
      : simTickers.length >= 4
      ? simTickers
      : [...simTickers, ticker];
    setSimTickers(next);
    if (next.length > 0) {
      setSearchParams({ tickers: next.join(",") }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const handleModeSwitch = (nextMode: SimulationMode) => {
    setSimMode(nextMode);
    if (nextMode === "historical" && years > 3) {
      setYears(3);
    } else if (nextMode === "future" && years <= 3) {
      setYears(10);
    }
  };

  return (
    <div className="planner-page">
      <header className="editorial-hero">
        <div>
          <div className="hero-eyebrow">
            <SparklesIcon size={14} />
            動態問答 × Google Gemini AI × 金額與時間雙模式對照
          </div>
          <h1 className="hero-title">ETF 投入金額時間試算與 AI 解析</h1>
          <p className="hero-lead">
            先透過依回答動態分支的問答整理你的自身條件，由 AI 結合站內 ETF
            數據說明適合關注的標的、怎麼買與大約成效；並直接於下方工作台對照不同金額與年限的「未來模擬試算」與「真實歷史回測」。
          </p>
        </div>

        <div className="hero-meta-box">
          <span>支援 1–4 檔台股 ETF 同步對照</span>
          <span>未來 1–20 年複利試算 ＋ 近 1–3 年歷史回測</span>
          <Link to="/guide" className="detail-link" style={{ marginTop: "0.25rem" }}>
            名詞還不熟？先看 3 分鐘認識 ETF →
          </Link>
        </div>
      </header>

      <div ref={aiSectionRef} className="planner-ai-anchor">
        {aiError && <div className="error-banner">{aiError}</div>}

        {aiLoading && (
          <div className="ai-notice-bar" role="status" aria-live="polite">
            <SparklesIcon size={16} />
            <span>
              正在結合站內台股 ETF 數據與試算結果產生 AI 解析，請稍候片刻…
            </span>
          </div>
        )}

        {aiResult ? (
          <AiResultPanel
            key={aiResultId}
            result={aiResult}
            onRestartWizard={() => {
              setAiResult(null);
              setAiError(null);
              setWizardKey((k) => k + 1);
            }}
            onApplyToSimulator={() => {
              applySuggestedSimulation(aiResult);
              simulatorSectionRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              });
            }}
          />
        ) : (
          <AdvisorWizard
            key={wizardKey}
            loading={aiLoading}
            aiConfigured={aiConfigured}
            aiModel={aiModel}
            onSubmit={handleWizardSubmit}
            onSkipToSimulator={() =>
              simulatorSectionRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              })
            }
          />
        )}
      </div>

      <section
        ref={simulatorSectionRef}
        className="simulator-workbench"
        aria-label="ETF 投入金額與時間對照工作台"
      >
        <div className="simulator-head">
          <div>
            <h2 className="section-heading">
              <CalculatorIcon size={19} style={{ verticalAlign: "-3px", marginRight: "0.45rem" }} />
              ETF 投入金額與時間對照工作台
            </h2>
            <p className="section-subcopy">
              自由挑選 1 至 4 檔台股 ETF，即時調整投入方式、金額與時間長度，比較未來複利區間或過去 1–3 年歷史回測。
            </p>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={simTickers.length === 0 || aiLoading || Boolean(amountValidationHint)}
            onClick={handleAnalyzeCurrentSimulation}
          >
            <SparklesIcon size={14} />
            {aiLoading ? "AI 解析中…" : "請 AI 解析目前試算組合"}
          </button>
        </div>

        <div className="sim-mode-tabs" role="tablist" aria-label="試算模式切換">
          <button
            type="button"
            role="tab"
            aria-selected={simMode === "future"}
            className={`sim-mode-tab ${simMode === "future" ? "active" : ""}`}
            onClick={() => handleModeSwitch("future")}
          >
            未來模擬試算（全市場適用・1–20 年）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={simMode === "historical"}
            className={`sim-mode-tab ${simMode === "historical" ? "active" : ""}`}
            onClick={() => handleModeSwitch("historical")}
          >
            真實歷史回測（1–3 年收盤／含息走勢）
          </button>
        </div>

        <div className="compare-selector-panel">
          <div className="compare-selector-head">
            <span className="match-counter tabular-nums">
              已選 <strong>{simTickers.length}</strong> / 4 檔對照標的
            </span>
            {simWeights && simTickers.length >= 2 && (
              <div className="sim-weight-controls">
                <span className="meta-pill tabular-nums">
                  AI 權重：
                  {Object.entries(simWeights)
                    .map(([tk, w]) => `${tk} ${w}%`)
                    .join(" / ")}
                </span>
                <label className="sim-checkbox-label">
                  <input
                    type="checkbox"
                    checked={showCombined}
                    onChange={(e) => setShowCombined(e.target.checked)}
                  />
                  顯示加權組合線
                </label>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSimWeights(null)}
                >
                  清除權重
                </button>
              </div>
            )}
          </div>

          <div className="compare-selected-row">
            {simTickers.length === 0 ? (
              <span className="compare-empty-hint">
                請點選下方熱門 ETF 或搜尋代號加入試算（最多 4 檔）。
              </span>
            ) : (
              simTickers.map((tk) => {
                const item = etfByTicker.get(tk);
                return (
                  <span key={tk} className="compare-selected-chip tabular-nums">
                    <strong>{tk}</strong>
                    {item ? ` ${item.name}` : ""}
                    <button
                      type="button"
                      className="compare-selected-remove"
                      aria-label={`移除 ${tk}`}
                      onClick={() => handleToggleTicker(tk)}
                    >
                      ×
                    </button>
                  </span>
                );
              })
            )}
          </div>

          <div className="compare-picker-search-row">
            <div className="search-field compare-picker-search">
              <span className="search-field-icon">
                <SearchIcon size={16} />
              </span>
              <input
                type="search"
                className="search-input"
                placeholder="搜尋台股 ETF 代號或名稱（例如 0050、006208、00878、美債）"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
              />
            </div>
            {pickerQuery.trim() && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPickerQuery("")}
              >
                清除搜尋
              </button>
            )}
          </div>

          <div className="compare-chips-wrap">
            {pickerResults.items.map((etf) => {
              const isSelected = simTickers.includes(etf.ticker);
              const disabled = !isSelected && simTickers.length >= 4;
              return (
                <button
                  key={etf.ticker}
                  type="button"
                  className={`chip-btn tabular-nums ${isSelected ? "active" : ""}`}
                  disabled={disabled}
                  onClick={() => handleToggleTicker(etf.ticker)}
                >
                  <strong>{etf.ticker}</strong> {etf.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="sim-controls-card">
          <div className="sim-control-row">
            <span className="sim-control-label">投入方式</span>
            <div className="preset-chips-row">
              {(
                [
                  { key: "dca", label: "每月定期定額" },
                  { key: "lump_sum", label: "單筆投入" },
                  { key: "both", label: "單筆＋定期定額" },
                ] as Array<{ key: InvestType; label: string }>
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className={`preset-chip ${investType === opt.key ? "active" : ""}`}
                  onClick={() => setInvestType(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="sim-inputs-grid">
            {(investType === "lump_sum" || investType === "both") && (
              <div className="sim-input-box">
                <label className="sim-control-label" htmlFor="sim-initial">
                  單筆投入金額（NT$）
                </label>
                <input
                  id="sim-initial"
                  type="number"
                  min={1000}
                  max={50000000}
                  step={1}
                  className="wizard-number-input tabular-nums"
                  value={initialAmount}
                  onChange={(e) =>
                    setInitialAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))
                  }
                />
                <div className="preset-chips-row">
                  {LUMP_QUICK.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      className={`preset-chip preset-chip--xs tabular-nums ${
                        initialAmount === amt ? "active" : ""
                      }`}
                      onClick={() => setInitialAmount(amt)}
                    >
                      {(amt / 10000).toFixed(0)}萬
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(investType === "dca" || investType === "both") && (
              <div className="sim-input-box">
                <label className="sim-control-label" htmlFor="sim-monthly">
                  每月定期定額（NT$）
                </label>
                <input
                  id="sim-monthly"
                  type="number"
                  min={1000}
                  max={5000000}
                  step={1}
                  className="wizard-number-input tabular-nums"
                  value={monthlyAmount}
                  onChange={(e) =>
                    setMonthlyAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))
                  }
                />
                <div className="preset-chips-row">
                  {MONTHLY_QUICK.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      className={`preset-chip preset-chip--xs tabular-nums ${
                        monthlyAmount === amt ? "active" : ""
                      }`}
                      onClick={() => setMonthlyAmount(amt)}
                    >
                      ${amt.toLocaleString("zh-TW")}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="sim-input-box">
              <span className="sim-control-label">
                {simMode === "future" ? "模擬投資年限" : "歷史回測區間"}
              </span>
              <div className="preset-chips-row">
                {(simMode === "future"
                  ? FUTURE_YEAR_OPTIONS
                  : HISTORICAL_YEAR_OPTIONS
                ).map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    className={`preset-chip tabular-nums ${
                      effectiveYears === yr ? "active" : ""
                    }`}
                    onClick={() => setYears(yr)}
                  >
                    {yr} 年
                  </button>
                ))}
              </div>
              <label className="sim-checkbox-label" style={{ marginTop: "0.6rem" }}>
                <input
                  type="checkbox"
                  checked={reinvestDividends}
                  onChange={(e) => setReinvestDividends(e.target.checked)}
                />
                <span>
                  {simMode === "future"
                    ? "配息再投入（複利滾存）"
                    : "採用含息還原價（模擬股息再投入）"}
                </span>
              </label>
            </div>
          </div>
        </div>

        {amountValidationHint && (
          <div className="ai-notice-bar" role="status">
            <InfoIcon size={16} />
            <span>{amountValidationHint}</span>
          </div>
        )}

        {simError && <div className="error-banner">{simError}</div>}

        {simLoading && !simData ? (
          <div className="state-card">
            <h3>正在精算對照曲線…</h3>
            <p>請稍候片刻。</p>
          </div>
        ) : simData ? (
          <>
            {simData.unavailable_tickers.length > 0 && (
              <div className="ai-notice-bar" role="status">
                <InfoIcon size={16} />
                <div>
                  <strong>部分標的不適用於歷史回測：</strong>
                  {simData.unavailable_tickers
                    .map((u) => `${u.ticker} ${u.name}（${u.reason}）`)
                    .join("；")}
                </div>
              </div>
            )}

            <SimulationChart data={simData} showCombined={showCombined} />

            {simData.summaries.length > 0 && (
              <div className="sim-summary-grid tabular-nums">
                {simData.mode === "future"
                  ? simData.summaries.map((item) => (
                      <article key={item.ticker} className="sim-summary-card">
                        <div className="sim-summary-top">
                          <div>
                            <Link
                              to={`/etf/${encodeURIComponent(item.ticker)}`}
                              className="etf-ticker"
                            >
                              {item.ticker}
                            </Link>{" "}
                            <span className="etf-name">{item.name}</span>
                          </div>
                          <span className="meta-pill">{item.category_label}</span>
                        </div>

                        <div className="sim-summary-big">
                          <span>{simData.params.years} 年中性預估總資產</span>
                          <strong>{formatTwd(item.ending_value_base)}</strong>
                        </div>

                        <div className="sim-summary-rows">
                          <div>
                            <span>累積投入本金</span>
                            <strong>{formatTwd(item.total_invested)}</strong>
                          </div>
                          <div>
                            <span>預估總損益</span>
                            <strong
                              className={getTaiwanTrendClass(item.total_profit_base)}
                            >
                              {formatSignedTwd(item.total_profit_base)} (
                              {formatSignedPct(item.total_return_pct_base)})
                            </strong>
                          </div>
                          <div>
                            <span>保守 ～ 樂觀區間</span>
                            <strong>
                              {formatTwd(item.ending_value_conservative)} ～{" "}
                              {formatTwd(item.ending_value_optimistic)}
                            </strong>
                          </div>
                          <div>
                            <span>
                              {simData.params.reinvest_dividends
                                ? "約當累積配息貢獻"
                                : "累積現金股息"}
                            </span>
                            <strong>{formatTwd(item.cumulative_dividends)}</strong>
                          </div>
                          <div>
                            <span>推估年化報酬 / 費用率</span>
                            <strong>
                              {formatPct(item.assumed_annual_return_pct)} /{" "}
                              {formatPct(item.expense_ratio)}
                            </strong>
                          </div>
                        </div>
                      </article>
                    ))
                  : simData.summaries.map((item) => (
                      <article key={item.ticker} className="sim-summary-card">
                        <div className="sim-summary-top">
                          <div>
                            <Link
                              to={`/etf/${encodeURIComponent(item.ticker)}`}
                              className="etf-ticker"
                            >
                              {item.ticker}
                            </Link>{" "}
                            <span className="etf-name">{item.name}</span>
                          </div>
                          <span className="meta-pill">
                            {item.record_source_label}
                          </span>
                        </div>

                        <div className="sim-summary-big">
                          <span>期末實際總市值</span>
                          <strong>{formatTwd(item.ending_value)}</strong>
                        </div>

                        <div className="sim-summary-rows">
                          <div>
                            <span>累積投入本金（{item.contributions_count} 次）</span>
                            <strong>{formatTwd(item.total_invested)}</strong>
                          </div>
                          <div>
                            <span>期間總損益</span>
                            <strong
                              className={getTaiwanTrendClass(item.total_profit)}
                            >
                              {formatSignedTwd(item.total_profit)} (
                              {formatSignedPct(item.total_return_pct)})
                            </strong>
                          </div>
                          <div>
                            <span>區間年化參考報酬</span>
                            <strong
                              className={getTaiwanTrendClass(
                                item.annualized_return_pct
                              )}
                            >
                              {formatSignedPct(item.annualized_return_pct)}
                            </strong>
                          </div>
                          <div>
                            <span>最大回撤（Max Drawdown）</span>
                            <strong className="trend-down">
                              {formatSignedPct(item.max_drawdown_pct)}
                            </strong>
                          </div>
                          <div>
                            <span>回測起訖</span>
                            <strong>
                              {item.start_date} ～ {item.end_date}
                            </strong>
                          </div>
                        </div>
                      </article>
                    ))}
              </div>
            )}

            {simData.mode === "future" && simData.horizon_table.length > 0 && (
              <section className="horizon-section" aria-label="不同投資時間對照表">
                <h3 className="section-heading">
                  投入金額 × 不同投資時間對照表（中性預估）
                </h3>
                <p className="section-subcopy">
                  在目前金額與投入方式下，直接拉開 1 年、3 年、5 年、10 年以上的時間尺度觀察複利效果。
                </p>
                <div className="compare-table-wrap">
                  <table className="compare-table tabular-nums">
                    <thead>
                      <tr>
                        <th>持有時間</th>
                        <th>累積投入本金</th>
                        {simData.summaries.map((s) => (
                          <th key={s.ticker}>
                            <span className="compare-col-ticker">{s.ticker}</span>
                            <span className="compare-col-name">{s.name}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {simData.horizon_table.map((row) => (
                        <tr
                          key={row.years}
                          className={
                            row.years === simData.params.years
                              ? "horizon-row--active"
                              : ""
                          }
                        >
                          <th>
                            {row.years} 年
                            {row.years === simData.params.years && (
                              <span className="leader-tag">目前設定</span>
                            )}
                          </th>
                          <td>{formatTwd(row.total_invested)}</td>
                          {row.etfs.map((cell) => (
                            <td key={cell.ticker}>
                              <div>
                                <strong>{formatTwd(cell.ending_value_base)}</strong>
                              </div>
                              <div
                                className={`horizon-cell-sub ${getTaiwanTrendClass(
                                  cell.total_profit_base
                                )}`}
                              >
                                {formatSignedTwd(cell.total_profit_base)} (
                                {formatSignedPct(cell.total_return_pct_base)})
                              </div>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <p className="ai-disclaimer-note">{simData.disclaimer}</p>
          </>
        ) : null}
      </section>
    </div>
  );
}
