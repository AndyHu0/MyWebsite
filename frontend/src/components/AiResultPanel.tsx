import { useState } from "react";
import { Link } from "react-router-dom";
import { requestAiFollowup } from "../api/etfApi";
import type { AiRecommendResponse, FollowupTurn } from "../types/etf";
import {
  formatSignedPct,
  formatSignedTwd,
  formatTwd,
  getTaiwanTrendClass,
} from "../utils/format";
import { CalculatorIcon, InfoIcon, SparklesIcon } from "./Icons";

const QUICK_FOLLOWUPS = [
  "為什麼建議這樣的配置比例？",
  "如果每月預算減半，該怎麼調整買法？",
  "除息前後進場會有差別嗎？",
];

const MAX_FOLLOWUP_TURNS = 3;

interface AiResultPanelProps {
  result: AiRecommendResponse;
  onRestartWizard: () => void;
  onApplyToSimulator: () => void;
}

export function AiResultPanel({
  result,
  onRestartWizard,
  onApplyToSimulator,
}: AiResultPanelProps) {
  const [turns, setTurns] = useState<FollowupTurn[]>([]);
  const [questionInput, setQuestionInput] = useState("");
  const [followupLoading, setFollowupLoading] = useState(false);
  const [followupError, setFollowupError] = useState<string | null>(null);

  const userTurnsCount = turns.filter((t) => t.role === "user").length;
  const remainingTurns = Math.max(0, MAX_FOLLOWUP_TURNS - userTurnsCount);

  const combined = result.simulation_preview.combined_portfolio;

  const recommendationSummary = [
    result.strategy_title,
    result.recommended_etfs
      .map((e) => `${e.ticker} ${e.name} (${e.weight_pct}%)`)
      .join(" + "),
    result.buying_method.approach_summary,
  ].join("；");

  const simulationSummary = combined
    ? `總投入 ${formatTwd(combined.total_invested)}，期末預估 ${formatTwd(
        "ending_value_base" in combined
          ? combined.ending_value_base
          : combined.ending_value
      )}`
    : result.simulation_preview.window_note;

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
          <div className="ai-result-badges">
            <span
              className={`ai-source-badge ${
                result.source === "gemini" ? "ai-source-badge--live" : "ai-source-badge--fallback"
              }`}
            >
              <SparklesIcon size={13} />
              {result.source === "gemini"
                ? `Google Gemini (${result.model}) 解析`
                : "離線規則參考模式"}
            </span>
            <span className="meta-pill">
              {result.mode === "qa" ? "依動態問答個人化生成" : "依目前手動試算組合解析"}
            </span>
          </div>
          <h2 className="ai-result-title">{result.strategy_title}</h2>
          <p className="ai-result-profile">{result.profile_summary}</p>
        </div>

        <div className="ai-result-actions">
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
            onClick={onApplyToSimulator}
          >
            <CalculatorIcon size={14} />
            同步至下方對照圖表 ↓
          </button>
        </div>
      </div>

      {result.notice && (
        <div className="ai-notice-bar" role="status">
          <InfoIcon size={15} />
          <span>{result.notice}</span>
        </div>
      )}

      {combined && "ending_value_base" in combined && (
        <div className="ai-portfolio-preview tabular-nums">
          <div className="ai-preview-label">
            依建議比例加權組合・後端精算 {result.suggested_simulation.years} 年預估成效
          </div>
          <div className="ai-preview-metrics">
            <div className="ai-preview-metric">
              <span>累積投入本金</span>
              <strong>{formatTwd(combined.total_invested)}</strong>
            </div>
            <div className="ai-preview-metric">
              <span>中性預估總資產</span>
              <strong>{formatTwd(combined.ending_value_base)}</strong>
            </div>
            <div className="ai-preview-metric">
              <span>預估總損益</span>
              <strong className={getTaiwanTrendClass(combined.total_profit_base)}>
                {formatSignedTwd(combined.total_profit_base)} (
                {formatSignedPct(combined.total_return_pct_base)})
              </strong>
            </div>
            <div className="ai-preview-metric">
              <span>保守 ～ 樂觀區間</span>
              <strong>
                {formatTwd(combined.ending_value_conservative)} ～{" "}
                {formatTwd(combined.ending_value_optimistic)}
              </strong>
            </div>
          </div>
        </div>
      )}

      <div className="ai-etfs-grid">
        {result.recommended_etfs.map((item) => (
          <article key={item.ticker} className="ai-etf-pick">
            <div className="ai-etf-pick-top">
              <div>
                <Link
                  to={`/etf/${encodeURIComponent(item.ticker)}`}
                  className="ai-etf-pick-link tabular-nums"
                >
                  <strong>{item.ticker}</strong> {item.name} →
                </Link>
                <span className="meta-pill" style={{ marginLeft: "0.45rem" }}>
                  {item.role}
                </span>
              </div>
              <span className="ai-weight-badge tabular-nums">
                參考比例 {item.weight_pct}%
              </span>
            </div>
            <div className="ai-weight-bar" aria-hidden="true">
              <div
                className="ai-weight-bar-fill"
                style={{ width: `${Math.min(100, item.weight_pct)}%` }}
              />
            </div>
            <p className="ai-etf-pick-reason">{item.reason}</p>
          </article>
        ))}
      </div>

      <div className="ai-columns-grid">
        <div className="ai-detail-box">
          <h3>怎麼購買與操作方法</h3>
          <p className="ai-detail-lead">{result.buying_method.approach_summary}</p>
          <ol className="ai-steps-list">
            {result.buying_method.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
          {result.buying_method.pacing_tip && (
            <div className="ai-tip-box">
              <strong>操作節奏提醒：</strong>
              {result.buying_method.pacing_tip}
            </div>
          )}
        </div>

        <div className="ai-detail-box">
          <h3>大約成效解讀與風險提醒</h3>
          <p className="ai-detail-lead">{result.expected_outcome.summary}</p>
          {result.expected_outcome.milestones.length > 0 && (
            <ul className="ai-bullet-list">
              {result.expected_outcome.milestones.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          )}

          <div className="ai-risk-box">
            <strong>務必留意的風險：</strong>
            <ul className="ai-bullet-list">
              {result.risk_reminders.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="ai-followup-section">
        <div className="ai-followup-head">
          <h3>還有疑問？針對這份解析繼續追問</h3>
          <span className="tabular-nums ai-followup-quota">
            剩餘可追問 {remainingTurns} / {MAX_FOLLOWUP_TURNS} 輪
          </span>
        </div>

        {turns.length > 0 && (
          <div className="ai-followup-thread">
            {turns.map((turn, idx) => (
              <div
                key={idx}
                className={`ai-turn ai-turn--${turn.role}`}
              >
                <div className="ai-turn-role">
                  {turn.role === "user"
                    ? "你的追問"
                    : turn.source === "gemini"
                    ? "Gemini AI 回覆"
                    : "離線規則回覆"}
                </div>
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
                placeholder="輸入你想進一步了解的問題（例：小資族該選哪一檔先開始？）"
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                disabled={followupLoading}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={followupLoading || !questionInput.trim()}
              >
                {followupLoading ? "回覆中…" : "送出追問"}
              </button>
            </form>
          </>
        )}
      </div>

      <p className="ai-disclaimer-note">{result.disclaimer}</p>
    </section>
  );
}
