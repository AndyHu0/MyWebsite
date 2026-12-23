import { describe, expect, it } from "vitest";
import {
  buildQaTranscript,
  computeActivePath,
  DEFAULT_BUDGET_DRAFT,
  deriveAdvisorProfile,
  getNextQuestionId,
  getQuestionById,
  pruneStaleAnswers,
  type AdvisorAnswers,
} from "./advisorQuestions";

describe("adaptive branching Q&A engine", () => {
  it("routes beginner + growth + dca through beginner_concern and drawdown_reaction", () => {
    const answers: AdvisorAnswers = {
      experience: "beginner",
      beginner_concern: "how_to_pick",
      goal: "growth",
      drawdown_reaction: "hold_steady",
      funding_mode: "dca",
    };

    expect(computeActivePath(answers)).toEqual([
      "experience",
      "beginner_concern",
      "goal",
      "drawdown_reaction",
      "funding_mode",
      "budget_plan",
    ]);
    expect(getNextQuestionId("experience", answers)).toBe("beginner_concern");
    expect(getNextQuestionId("goal", answers)).toBe("drawdown_reaction");
    expect(getNextQuestionId("funding_mode", answers)).toBe("budget_plan");
    expect(getNextQuestionId("budget_plan", answers)).toBeNull();
  });

  it("routes experienced + income + lump_sum through portfolio_gap and dividend_style", () => {
    const answers: AdvisorAnswers = {
      experience: "experienced",
      portfolio_gap: "income_gap",
      goal: "income",
      dividend_style: "monthly_cash",
      funding_mode: "lump_sum",
    };

    expect(computeActivePath(answers)).toEqual([
      "experience",
      "portfolio_gap",
      "goal",
      "dividend_style",
      "funding_mode",
      "budget_plan",
    ]);

    const profile = deriveAdvisorProfile(answers, {
      ...DEFAULT_BUDGET_DRAFT,
      initialAmount: 300_000,
      monthlyAmount: 0,
      years: 5,
      lumpPacing: "split_3_6m",
    });
    expect(profile.experience).toBe("experienced");
    expect(profile.goal).toBe("income");
    expect(profile.funding_mode).toBe("lump_sum");
    expect(profile.reinvest_dividends).toBe(false);
    expect(profile.initial_amount).toBe(300_000);
    expect(profile.monthly_amount).toBe(0);
  });

  it("routes balanced + both through balance_tilt and derives conservative risk for defensive tilt", () => {
    const answers: AdvisorAnswers = {
      experience: "beginner",
      beginner_concern: "fear_loss",
      goal: "balanced",
      balance_tilt: "defensive",
      funding_mode: "both",
    };

    expect(computeActivePath(answers)).toEqual([
      "experience",
      "beginner_concern",
      "goal",
      "balance_tilt",
      "funding_mode",
      "budget_plan",
    ]);

    const q = getQuestionById("budget_plan", answers);
    expect(q.title).toContain("單筆");
    expect(q.title).toContain("定期定額");

    const profile = deriveAdvisorProfile(answers, {
      ...DEFAULT_BUDGET_DRAFT,
      initialAmount: 100_000,
      monthlyAmount: 5_000,
      years: 10,
    });
    expect(profile.risk_level).toBe("conservative");
    expect(profile.funding_mode).toBe("both");
    expect(profile.initial_amount).toBe(100_000);
    expect(profile.monthly_amount).toBe(5_000);
  });

  it("prunes stale answers when user backtracks and changes an earlier branch", () => {
    // Review Focus #5: user picked income -> monthly_cash (reinvest=false), then backtracked to growth -> buy_more
    const dirtyAnswers: AdvisorAnswers = {
      experience: "beginner",
      beginner_concern: "fear_loss",
      portfolio_gap: "growth_gap", // stale from another experience branch
      goal: "growth",
      dividend_style: "monthly_cash", // stale from income branch!
      drawdown_reaction: "buy_more",
      funding_mode: "dca",
    };

    const pruned = pruneStaleAnswers(dirtyAnswers);
    expect(pruned.dividend_style).toBeUndefined();
    expect(pruned.portfolio_gap).toBeUndefined();
    expect(pruned.drawdown_reaction).toBe("buy_more");

    const transcript = buildQaTranscript(dirtyAnswers, {
      ...DEFAULT_BUDGET_DRAFT,
      monthlyAmount: 10_000,
      years: 10,
    });
    const ids = transcript.map((t) => t.question_id);
    expect(ids).not.toContain("dividend_style");
    expect(ids).not.toContain("portfolio_gap");
    expect(ids).toContain("drawdown_reaction");

    const profile = deriveAdvisorProfile(dirtyAnswers, {
      ...DEFAULT_BUDGET_DRAFT,
      monthlyAmount: 10_000,
      years: 10,
    });
    // Must be true for growth, NOT leaked false from abandoned dividend_style="monthly_cash"
    expect(profile.reinvest_dividends).toBe(true);
  });
});
