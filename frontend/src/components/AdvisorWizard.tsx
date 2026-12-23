import { useState } from "react";
import {
  buildQaTranscript,
  computeActivePath,
  DEFAULT_BUDGET_DRAFT,
  deriveAdvisorProfile,
  getNextQuestionId,
  getQuestionById,
  PRESET_LUMP_AMOUNTS,
  PRESET_MONTHLY_AMOUNTS,
  PRESET_YEARS,
  pruneStaleAnswers,
  type AdvisorAnswers,
  type BudgetDraft,
  type QuestionId,
} from "../data/advisorQuestions";
import type { AdvisorProfile, QaTranscriptEntry } from "../types/etf";
import { ArrowLeftIcon, CalculatorIcon, SparklesIcon } from "./Icons";

interface AdvisorWizardProps {
  loading: boolean;
  aiConfigured: boolean | null;
  aiModel: string;
  onSubmit: (
    profile: AdvisorProfile,
    transcript: QaTranscriptEntry[]
  ) => void;
  onSkipToSimulator: () => void;
}

export function AdvisorWizard({
  loading,
  aiConfigured,
  aiModel,
  onSubmit,
  onSkipToSimulator,
}: AdvisorWizardProps) {
  const [answers, setAnswers] = useState<AdvisorAnswers>({});
  const [currentId, setCurrentId] = useState<QuestionId>("experience");
  const [budget, setBudget] = useState<BudgetDraft>(DEFAULT_BUDGET_DRAFT);

  const activePath = computeActivePath(answers);
  const currentQuestion = getQuestionById(currentId, answers);
  const currentIndex = Math.max(0, activePath.indexOf(currentId));
  const totalSteps = 6;
  const stepNumber = Math.min(totalSteps, currentIndex + 1);
  const progressPct = Math.round((stepNumber / totalSteps) * 100);

  const handleSelectOption = (value: string) => {
    const updated = pruneStaleAnswers({
      ...answers,
      [currentId]: value,
    } as AdvisorAnswers);
    setAnswers(updated);
    const next = getNextQuestionId(currentId, updated);
    if (next) {
      setCurrentId(next);
    }
  };

  const handleBack = () => {
    const idx = activePath.indexOf(currentId);
    if (idx > 0) {
      setCurrentId(activePath[idx - 1]);
    }
  };

  const handleFinalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const profile = deriveAdvisorProfile(answers, budget);
    const transcript = buildQaTranscript(answers, budget);
    onSubmit(profile, transcript);
  };

  const fundingMode = answers.funding_mode ?? "dca";

  const breadcrumbItems = activePath
    .slice(0, currentIndex)
    .map((qId) => {
      if (qId === "budget_plan") return null;
      const q = getQuestionById(qId, answers);
      const val = answers[qId];
      const opt = q.options?.find((o) => o.value === val);
      return opt ? { id: qId, label: opt.label } : null;
    })
    .filter(
      (item): item is { id: Exclude<QuestionId, "budget_plan">; label: string } =>
        item !== null
    );

  return (
    <section className="wizard-card" aria-label="動態分支問答與 AI 解析引導">
      <div className="wizard-top-bar">
        <div className="wizard-status-row">
          <span className="wizard-step-pill tabular-nums">
            <SparklesIcon size={14} />
            動態問答第 {stepNumber} / {totalSteps} 步
          </span>
          <span className="wizard-engine-pill">
            {aiConfigured === true
              ? `Google Gemini (${aiModel}) 已就緒`
              : aiConfigured === false
              ? "離線規則參考模式（未設定 GEMINI_API_KEY）"
              : "正在檢查 AI 引擎狀態…"}
          </span>
        </div>

        <button
          type="button"
          className="wizard-skip-btn"
          onClick={onSkipToSimulator}
        >
          <CalculatorIcon size={14} />
          跳過問答，直接手動試算 ↓
        </button>
      </div>

      <div className="wizard-progress-track" aria-hidden="true">
        <div
          className="wizard-progress-fill"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {breadcrumbItems.length > 0 && (
        <div className="wizard-breadcrumbs" aria-label="已選擇條件">
          {breadcrumbItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className="wizard-crumb-chip"
              onClick={() => setCurrentId(item.id)}
              title="點擊返回修改此題"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div className="wizard-body">
        <div className="wizard-eyebrow">{currentQuestion.eyebrow}</div>
        <h2 className="wizard-title">{currentQuestion.title}</h2>
        <p className="wizard-subtitle">{currentQuestion.subtitle}</p>

        {currentQuestion.kind === "choice" && currentQuestion.options ? (
          <div className="wizard-options-grid">
            {currentQuestion.options.map((opt) => {
              const isChosen =
                currentId !== "budget_plan" && answers[currentId] === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`wizard-option-btn ${isChosen ? "selected" : ""}`}
                  onClick={() => handleSelectOption(opt.value)}
                >
                  <span className="wizard-option-label">{opt.label}</span>
                  <span className="wizard-option-hint">{opt.hint}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <form className="wizard-budget-form" onSubmit={handleFinalSubmit}>
            {(fundingMode === "lump_sum" || fundingMode === "both") && (
              <div className="wizard-field-group">
                <label className="wizard-field-label" htmlFor="wizard-initial-amt">
                  {fundingMode === "both" ? "起始單筆投入金額（新台幣）" : "單筆投入總額（新台幣）"}
                </label>
                <div className="preset-chips-row">
                  {PRESET_LUMP_AMOUNTS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      className={`preset-chip tabular-nums ${
                        budget.initialAmount === amt ? "active" : ""
                      }`}
                      onClick={() =>
                        setBudget((b) => ({ ...b, initialAmount: amt }))
                      }
                    >
                      NT${amt.toLocaleString("zh-TW")}
                    </button>
                  ))}
                </div>
                <input
                  id="wizard-initial-amt"
                  type="number"
                  min={1000}
                  max={50000000}
                  step={1}
                  className="wizard-number-input tabular-nums"
                  value={budget.initialAmount}
                  onChange={(e) =>
                    setBudget((b) => ({
                      ...b,
                      initialAmount: Math.max(0, Math.round(Number(e.target.value) || 0)),
                    }))
                  }
                />
              </div>
            )}

            {fundingMode === "lump_sum" && (
              <div className="wizard-field-group">
                <span className="wizard-field-label">偏好的進場節奏</span>
                <div className="preset-chips-row">
                  <button
                    type="button"
                    className={`preset-chip ${
                      budget.lumpPacing === "split_3_6m" ? "active" : ""
                    }`}
                    onClick={() =>
                      setBudget((b) => ({ ...b, lumpPacing: "split_3_6m" }))
                    }
                  >
                    分 3–6 個月分批進場（降低買在高點壓力）
                  </button>
                  <button
                    type="button"
                    className={`preset-chip ${
                      budget.lumpPacing === "once" ? "active" : ""
                    }`}
                    onClick={() =>
                      setBudget((b) => ({ ...b, lumpPacing: "once" }))
                    }
                  >
                    一次進場（提早參與市場複利）
                  </button>
                </div>
              </div>
            )}

            {(fundingMode === "dca" || fundingMode === "both") && (
              <div className="wizard-field-group">
                <label className="wizard-field-label" htmlFor="wizard-monthly-amt">
                  每月定期定額金額（新台幣）
                </label>
                <div className="preset-chips-row">
                  {PRESET_MONTHLY_AMOUNTS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      className={`preset-chip tabular-nums ${
                        budget.monthlyAmount === amt ? "active" : ""
                      }`}
                      onClick={() =>
                        setBudget((b) => ({ ...b, monthlyAmount: amt }))
                      }
                    >
                      NT${amt.toLocaleString("zh-TW")}
                    </button>
                  ))}
                </div>
                <input
                  id="wizard-monthly-amt"
                  type="number"
                  min={1000}
                  max={5000000}
                  step={1}
                  className="wizard-number-input tabular-nums"
                  value={budget.monthlyAmount}
                  onChange={(e) =>
                    setBudget((b) => ({
                      ...b,
                      monthlyAmount: Math.max(0, Math.round(Number(e.target.value) || 0)),
                    }))
                  }
                />
              </div>
            )}

            <div className="wizard-field-group">
              <span className="wizard-field-label">預計投資時間長度</span>
              <div className="preset-chips-row">
                {PRESET_YEARS.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    className={`preset-chip tabular-nums ${
                      budget.years === yr ? "active" : ""
                    }`}
                    onClick={() => setBudget((b) => ({ ...b, years: yr }))}
                  >
                    {yr} 年
                  </button>
                ))}
              </div>
            </div>

            <div className="wizard-field-group">
              <label className="wizard-field-label" htmlFor="wizard-extra-note">
                還有什麼自身狀況想補充給 AI？（選填，最多 300 字）
              </label>
              <textarea
                id="wizard-extra-note"
                rows={2}
                maxLength={300}
                className="wizard-textarea"
                placeholder="例如：我是大三學生想存畢業後第一桶金、或是手上已經有 0050 想搭配不同風格標的…"
                value={budget.extraNote}
                onChange={(e) =>
                  setBudget((b) => ({ ...b, extraNote: e.target.value }))
                }
              />
            </div>

            <div className="wizard-submit-row">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading}
              >
                <SparklesIcon size={16} />
                {loading
                  ? "正在結合站內數據產生個人化解析…"
                  : "產生 AI 個人化解析並連動試算 →"}
              </button>
            </div>
          </form>
        )}
      </div>

      {currentIndex > 0 && (
        <div className="wizard-footer">
          <button type="button" className="back-link" onClick={handleBack}>
            <ArrowLeftIcon size={15} />
            返回上一題
          </button>
        </div>
      )}
    </section>
  );
}
