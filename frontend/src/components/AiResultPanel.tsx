import { useState } from "react";
import { Link } from "react-router-dom";
import { requestAiFollowup } from "../api/etfApi";
import type { AiRecommendResponse, FollowupTurn, SimulationMode } from "../types/etf";
import { formatTwd } from "../utils/format";
import { SavePlan } from "./SavePlan";
import { Allocation, PlanSummary } from "./Portfolio";
import { CalculatorIcon, InfoIcon, SparklesIcon } from "./Icons";

const QUICK_FOLLOWUPS = [
  "為什麼這樣分配比例？",
  "預算減半怎麼調整？",
  "除息前後進場有差嗎？",
];

const MAX_FOLLOWUP_TURNS = 3;

interface AiResultPanelProps {
  result: AiRecommendResponse;
  onRestartWizard: () => void;
  onViewSimulator: (mode: SimulationMode) => void;
}

export function AiResultPanel({
  result,
  onRestartWizard,
  onViewSimulator,
}: AiResultPanelProps) {
  const [turns, setTurns] = useState<FollowupTurn[]>([]);
  const [questionInput, setQuestionInput] = useState("");
  const [followupLoading, setFollowupLoading] = useState(false);
  const [followupError, setFollowupError] = useState<string | null>(null);

  const userTurnsCount = turns.filter((t) => t.role === "user").length;
  const remainingTurns = Math.max(0, MAX_FOLLOWUP_TURNS - userTurnsCount);

  const plan = result.suggested_simulation;
  const preview = result.simulation_preview;
  const totals = preview.combined_portfolio ?? preview.summaries[0];

  const recommendationSummary = [
    result.strategy_title,
    result.recommended_etfs
      .map((e) => `${e.ticker} ${e.name} (${e.weight_pct}%)`)
      .join(" + "),
    result.buying_method.approach_summary,
  ].join("；");

  const simulationSummary = [
    preview.window_note,
    totals && "總投入 " + formatTwd(totals.total_invested),
    totals && ("ending_value_base" in totals
      ? "期末預估 " + formatTwd(totals.ending_value_base) + "，折算今日 " + formatTwd(totals.purchasing_power) +
        (preview.params.shock_pct ? "，壓力情境期末 " + formatTwd(totals.ending_value_stressed) : "")
      : "回測期末 " + formatTwd(totals.ending_value) + "，最大回撤 " + totals.max_drawdown_pct + "%"),
  ].filter(Boolean).join("。");

  const handleAskFollowup = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || followupLoading || remainingTurns <= 0) {
      return;
    }

    setFollowupLoading(true);
    setFollowupError(null);
    const historyPayload = turns.map((t) => ({ role: t.role, text: t.text }));

    try {
      const resp = await requestAiFollowup({
        question: q,
        recommendation_summary: recommendationSummary,
        simulation_summary: simulationSummary,
        history: historyPayload,
      });
      setTurns((prev) => [
        ...prev,
        { role: "user", text: q },
        {
          role: "assistant",
          text: resp.answer,
          key_points: resp.key_points,
          source: resp.source,
        },
      ]);
      setQuestionInput("");
    } catch (err: unknown) {
      setFollowupError(
        err instanceof Error ? err.message : "無法取得追問回覆，請稍後再試。"
      );
    } finally {
      setFollowupLoading(false);
    }
  };

  return (
    <section className="ai-result-card" aria-label="AI 個人化解析結果">
      <div className="ai-result-head">
        <div>
          <span
            className={`ai-source-badge ${
              result.source === "gemini"
                ? "ai-source-badge--live"
                : "ai-source-badge--fallback"
            }`}
          >
            <SparklesIcon size={13} />
            {result.source === "gemini"
              ? `Google Gemini 解析`
              : "離線規則參考模式"}
          </span>
          <h2 className="ai-result-title">{result.strategy_title}</h2>
          <p className="ai-result-profile">{result.profile_summary}</p>
        </div>

        <div className="ai-result-actions">
          <SavePlan data={preview} />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRestartWizard}
          >
            重新問答
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onViewSimulator("future")}
          >
            <CalculatorIcon size={14} />
            套用未來試算
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onViewSimulator("historical")}>
            回測這組配置（{Math.min(3, plan.years)} 年）
          </button>
        </div>
      </div>

      {result.notice && (
        <div className="ai-notice-bar" role="status">
          <InfoIcon size={15} />
          <span>{result.notice}</span>
        </div>
      )}

      <Allocation tickers={plan.tickers} weights={plan.weights}
        initial={plan.initial_amount} monthly={plan.monthly_amount} />
      <PlanSummary data={preview} />
      <p className="plan-note">{preview.window_note}</p>
      {plan.tickers.length > 1 && (
        <Link className="ai-etf-pick-link" to={"/etfs?view=compare&tickers=" + plan.tickers.join(",")}>
          比較這 {plan.tickers.length} 檔 ETF 的費用與風險 →
        </Link>
      )}

      <div className="ai-etfs-grid">
        {result.recommended_etfs.map((item) => (
          <article key={item.ticker} className="ai-etf-pick">
            <div className="ai-etf-pick-top">
              <Link
                to={`/etf/${encodeURIComponent(item.ticker)}`}
                className="ai-etf-pick-link tabular-nums"
              >
                <strong>{item.ticker}</strong> {item.name}
              </Link>
              <span className="ai-weight-badge tabular-nums">
                {item.weight_pct}%
              </span>
            </div>
            <strong className="plan-role">{item.role}</strong>
            <p className="ai-etf-pick-reason">{item.reason}</p>
          </article>
        ))}
      </div>

      <div className="ai-columns-grid">
        <div className="ai-detail-box">
          <h3>怎麼購買與操作</h3>
          <p className="ai-detail-lead">{result.buying_method.approach_summary}</p>
          <ol className="ai-steps-list">
            {result.buying_method.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>

        <div className="ai-detail-box">
          <h3>成效解讀與風險提醒</h3>
          {result.expected_outcome.summary !== preview.window_note &&
            <p className="ai-detail-lead">{result.expected_outcome.summary}</p>}
          <ul className="ai-bullet-list">
            {result.risk_reminders.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      </div>

      <small className="plan-note">{result.disclaimer}</small>
      <div className="ai-followup-section">
        <div className="ai-followup-head">
          <h3>繼續追問</h3>
          <span className="tabular-nums ai-followup-quota">
            剩餘 {remainingTurns} / {MAX_FOLLOWUP_TURNS} 輪
          </span>
        </div>

        {turns.length > 0 && (
          <div className="ai-followup-thread">
            {turns.map((turn, idx) => (
              <div key={idx} className={`ai-turn ai-turn--${turn.role}`}>
                {turn.source && <small>{turn.source === "gemini" ? "Gemini" : "離線規則"}</small>}
                <p>{turn.text}</p>
                {turn.key_points && turn.key_points.length > 0 && (
                  <ul className="ai-bullet-list">
                    {turn.key_points.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}

        {followupError && <div className="error-banner">{followupError}</div>}

        {remainingTurns > 0 && (
          <>
            <div className="preset-chips-row">
              {QUICK_FOLLOWUPS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="preset-chip"
                  disabled={followupLoading}
                  onClick={() => handleAskFollowup(q)}
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              className="ai-followup-form"
              onSubmit={(e) => {
                e.preventDefault();
                handleAskFollowup(questionInput);
              }}
            >
              <input
                type="text"
                maxLength={300}
                className="search-input"
                placeholder="輸入想進一步了解的問題…"
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                disabled={followupLoading}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={followupLoading || !questionInput.trim()}
              >
                {followupLoading ? "回覆中…" : "送出"}
              </button>
            </form>
          </>
        )}
      </div>
    </section>
  );
}
