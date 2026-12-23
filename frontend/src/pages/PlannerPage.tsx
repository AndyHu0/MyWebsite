import { useEffect, useMemo, useState } from "react";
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

type PlannerTab = "advisor" | "simulator";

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

  const initialTickersFromUrl = useMemo(
    () => parseTickersQuery(searchParams.get("tickers")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // If user arrives with ?tickers=..., jump straight to the simulator tab; otherwise start on AI Q&A
  const [activeTab, setActiveTab] = useState<PlannerTab>(
    initialTickersFromUrl.length > 0 ? "simulator" : "advisor"
  );

  const [allEtfs, setAllEtfs] = useState<EtfItem[]>([]);
  const [pickerQuery, setPickerQuery] = useState("");
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [aiModel, setAiModel] = useState("gemini-2.5-flash");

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

  const [aiResult, setAiResult] = useState<AiRecommendResponse | null>(null);
  const [aiResultId, setAiResultId] = useState<number>(0);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [wizardKey, setWizardKey] = useState<number>(0);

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
      .catch(() => {});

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
      .slice(0, 6);
  }, [allEtfs]);

  const pickerResults = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) {
      return popularEtfs;
    }
    return allEtfs
      .filter((e) =>
        `${e.ticker} ${e.name} ${e.category_label}`.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aExact = a.ticker.toLowerCase() === q ? 2 : a.ticker.toLowerCase().startsWith(q) ? 1 : 0;
        const bExact = b.ticker.toLowerCase() === q ? 2 : b.ticker.toLowerCase().startsWith(q) ? 1 : 0;
        if (bExact !== aExact) return bExact - aExact;
        return b.avg_daily_volume - a.avg_daily_volume;
      })
      .slice(0, 8);
  }, [allEtfs, pickerQuery, popularEtfs]);

  const effectiveYears =
    simMode === "historical" ? Math.min(3, Math.max(1, years)) : years;

  const amountValidationHint = useMemo(() => {
    const cleanInit = Math.round(initialAmount);
    const cleanMonthly = Math.round(monthlyAmount);
    if (investType === "lump_sum" && cleanInit < 1000) {
      return "單筆投入金額至少需為 NT$1,000。";
    }
    if (investType === "dca" && cleanMonthly < 1000) {
      return "每月定期定額金額至少需為 NT$1,000。";
    }
    if (investType === "both" && (cleanInit < 1000 || cleanMonthly < 1000)) {
      return "單筆與每月金額皆至少需為 NT$1,000。";
    }
    return null;
  }, [investType, initialAmount, monthlyAmount]);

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
    setYears(
      targetMode === "historical" ? Math.min(3, Math.max(1, s.years)) : s.years
    );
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
    setActiveTab("advisor");
    setAiLoading(true);
    setAiError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });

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
      <header className="page-header-clean">
        <h1>試算與 AI 解析</h1>
        <p>透過問答讓 AI 協助規劃買法，或直接自由調整金額與時間對照不同 ETF。</p>
      </header>

      <div className="planner-primary-tabs" role="tablist" aria-label="功能切換">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "advisor"}
          className={`planner-primary-tab ${
            activeTab === "advisor" ? "active" : ""
          }`}
          onClick={() => setActiveTab("advisor")}
        >
          <SparklesIcon size={16} />
          AI 問答規劃
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "simulator"}
          className={`planner-primary-tab ${
            activeTab === "simulator" ? "active" : ""
          }`}
          onClick={() => setActiveTab("simulator")}
        >
          <CalculatorIcon size={16} />
          金額與時間對照
        </button>
      </div>

      {activeTab === "advisor" ? (
        <div className="planner-tab-body">
          {aiError && <div className="error-banner">{aiError}</div>}

          {aiLoading && (
            <div className="ai-notice-bar" role="status" aria-live="polite">
              <SparklesIcon size={16} />
              <span>正在結合站內數據產生 AI 解析，請稍候…</span>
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
              onViewSimulator={() => {
                applySuggestedSimulation(aiResult);
                setActiveTab("simulator");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          ) : (
            <AdvisorWizard
              key={wizardKey}
              loading={aiLoading}
              aiConfigured={aiConfigured}
              aiModel={aiModel}
              onSubmit={handleWizardSubmit}
            />
          )}
        </div>
      ) : (
        <section
          className="simulator-workbench"
          aria-label="ETF 投入金額與時間對照工作台"
        >
          <div className="sim-topbar">
            <div className="sim-mode-pills" role="tablist" aria-label="試算模式">
              <button
                type="button"
                role="tab"
                aria-selected={simMode === "future"}
                className={`sim-mode-pill ${simMode === "future" ? "active" : ""}`}
                onClick={() => handleModeSwitch("future")}
              >
                未來試算（1–20 年）
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={simMode === "historical"}
                className={`sim-mode-pill ${
                  simMode === "historical" ? "active" : ""
                }`}
                onClick={() => handleModeSwitch("historical")}
              >
                歷史回測（1–3 年）
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={
                simTickers.length === 0 || aiLoading || Boolean(amountValidationHint)
              }
              onClick={handleAnalyzeCurrentSimulation}
            >
              <SparklesIcon size={14} />
              請 AI 解析這組試算
            </button>
          </div>

          <div className="sim-controls-card">
            <div className="sim-picker-block">
              <div className="compare-selector-head">
                <span className="sim-control-label tabular-nums">
                  對照標的（{simTickers.length} / 4 檔）
                </span>
                {simWeights && simTickers.length >= 2 && (
                  <div className="sim-weight-controls">
                    <label className="sim-checkbox-label">
                      <input
                        type="checkbox"
                        checked={showCombined}
                        onChange={(e) => setShowCombined(e.target.checked)}
                      />
                      顯示 AI 加權組合線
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

              <div className="sim-selected-and-search">
                <div className="compare-selected-chips">
                  {simTickers.map((tk) => {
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
                  })}
                </div>

                <div className="search-field sim-search-field">
                  <span className="search-field-icon">
                    <SearchIcon size={16} />
                  </span>
                  <input
                    type="search"
                    className="search-input"
                    placeholder="搜尋並加入 ETF（例：006208、美債）"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                  />
                </div>
              </div>

              <div className="compare-chips-wrap">
                {pickerResults.map((etf) => {
                  const isSelected = simTickers.includes(etf.ticker);
                  const disabled = !isSelected && simTickers.length >= 4;
                  return (
                    <button
                      key={etf.ticker}
                      type="button"
                      className={`chip-btn tabular-nums ${
                        isSelected ? "active" : ""
                      }`}
                      disabled={disabled}
                      onClick={() => handleToggleTicker(etf.ticker)}
                    >
                      <strong>{etf.ticker}</strong> {etf.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sim-divider" />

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
                    className={`preset-chip ${
                      investType === opt.key ? "active" : ""
                    }`}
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
                    單筆金額（NT$）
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
                      setInitialAmount(
                        Math.max(0, Math.round(Number(e.target.value) || 0))
                      )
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
                    每月金額（NT$）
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
                      setMonthlyAmount(
                        Math.max(0, Math.round(Number(e.target.value) || 0))
                      )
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
                <span className="sim-control-label">投資時間</span>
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
                <label className="sim-checkbox-label" style={{ marginTop: "0.45rem" }}>
                  <input
                    type="checkbox"
                    checked={reinvestDividends}
                    onChange={(e) => setReinvestDividends(e.target.checked)}
                  />
                  <span>
                    {simMode === "future" ? "配息再投入" : "含息還原價計算"}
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
              <h3>正在計算對照曲線…</h3>
            </div>
          ) : simData ? (
            <>
              {simData.unavailable_tickers.length > 0 && (
                <div className="ai-notice-bar" role="status">
                  <InfoIcon size={16} />
                  <span>
                    歷史資料不足：
                    {simData.unavailable_tickers
                      .map((u) => `${u.ticker} ${u.name}`)
                      .join("、")}
                    （可改看「未來試算」）。
                  </span>
                </div>
              )}

              <SimulationChart data={simData} showCombined={showCombined} />

              {simData.summaries.length > 0 && (
                <div className="sim-summary-grid tabular-nums">
                  {simData.mode === "future"
                    ? simData.summaries.map((item) => (
                        <article key={item.ticker} className="sim-summary-card">
                          <div className="sim-summary-top">
                            <Link
                              to={`/etf/${encodeURIComponent(item.ticker)}`}
                              className="etf-ticker"
                            >
                              {item.ticker}{" "}
                              <span className="etf-name">{item.name}</span>
                            </Link>
                            <span className="meta-pill">{item.category_label}</span>
                          </div>

                          <div className="sim-summary-big">
                            <span>{simData.params.years} 年中性預估資產</span>
                            <strong>{formatTwd(item.ending_value_base)}</strong>
                          </div>

                          <div className="sim-clean-stats">
                            <div>
                              <span>投入本金</span>
                              <strong>{formatTwd(item.total_invested)}</strong>
                            </div>
                            <div>
                              <span>預估損益</span>
                              <strong
                                className={getTaiwanTrendClass(
                                  item.total_profit_base
                                )}
                              >
                                {formatSignedTwd(item.total_profit_base)} (
                                {formatSignedPct(item.total_return_pct_base)})
                              </strong>
                            </div>
                          </div>

                          <div className="sim-card-foot">
                            推估年化 {formatPct(item.assumed_annual_return_pct)} · 費用率{" "}
                            {formatPct(item.expense_ratio)}
                          </div>
                        </article>
                      ))
                    : simData.summaries.map((item) => (
                        <article key={item.ticker} className="sim-summary-card">
                          <div className="sim-summary-top">
                            <Link
                              to={`/etf/${encodeURIComponent(item.ticker)}`}
                              className="etf-ticker"
                            >
                              {item.ticker}{" "}
                              <span className="etf-name">{item.name}</span>
                            </Link>
                            <span className="meta-pill">
                              {item.record_source_label}
                            </span>
                          </div>

                          <div className="sim-summary-big">
                            <span>期末實際市值</span>
                            <strong>{formatTwd(item.ending_value)}</strong>
                          </div>

                          <div className="sim-clean-stats">
                            <div>
                              <span>投入本金</span>
                              <strong>{formatTwd(item.total_invested)}</strong>
                            </div>
                            <div>
                              <span>期間損益</span>
                              <strong
                                className={getTaiwanTrendClass(item.total_profit)}
                              >
                                {formatSignedTwd(item.total_profit)} (
                                {formatSignedPct(item.total_return_pct)})
                              </strong>
                            </div>
                          </div>

                          <div className="sim-card-foot">
                            最大回撤{" "}
                            <span className="trend-down">
                              {formatSignedPct(item.max_drawdown_pct)}
                            </span>{" "}
                            · 區間 {item.start_date}～{item.end_date}
                          </div>
                        </article>
                      ))}
                </div>
              )}

              {simData.mode === "future" && simData.horizon_table.length > 0 && (
                <section className="horizon-section" aria-label="不同投資時間對照表">
                  <h3 className="clean-section-title">不同時間長度對照</h3>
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
                            <th>{row.years} 年</th>
                            <td>{formatTwd(row.total_invested)}</td>
                            {row.etfs.map((cell) => (
                              <td key={cell.ticker}>
                                <strong>{formatTwd(cell.ending_value_base)}</strong>
                                <div
                                  className={`horizon-cell-sub ${getTaiwanTrendClass(
                                    cell.total_profit_base
                                  )}`}
                                >
                                  {formatSignedPct(cell.total_return_pct_base)}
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
            </>
          ) : null}
        </section>
      )}
    </div>
  );
}
