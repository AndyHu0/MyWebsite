import type { InvestType, ProjectionSettings, SimulationMode } from "../types/etf";

export type Weights = Record<string, number>;

export const ETF_COLORS = ["#4384ee", "#17ac95", "#9372dd", "#ea855d"];

export function equalWeights(tickers: string[]): Weights {
  return Object.fromEntries(tickers.map((ticker, i) => [
    ticker, Math.floor(100 / tickers.length) + Number(i < 100 % tickers.length),
  ]));
}

// Allocate integer percentages while leaving at least 1% for every selected ETF.
export function adjustWeight(weights: Weights, ticker: string, value: number): Weights {
  const others = Object.keys(weights).filter((key) => key !== ticker);
  let remaining = 100 - value;
  let total = 100 - weights[ticker];
  const result = { ...weights, [ticker]: value };
  others.forEach((key, i) => {
    const share = Math.round(remaining * weights[key] / total);
    result[key] = Math.max(1, Math.min(share, remaining - others.length + i + 1));
    total -= weights[key];
    remaining -= result[key];
  });
  return result;
}

export const defaultProjection: ProjectionSettings = {
  annual_return_pct: null, inflation_pct: 0, shock_pct: 0, shock_year: 1,
};

export interface Plan {
  tickers: string[];
  weights: Weights;
  mode: SimulationMode;
  investType: InvestType;
  initialAmount: number;
  monthlyAmount: number;
  reinvestDividends: boolean;
  years: number;
  historyYears: number;
  projection: ProjectionSettings;
}

const storageKey = "planner.conditions.v1";

export function rememberPlan(plan: Plan) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(plan));
  } catch {
    // The planner is still usable with browser storage disabled.
  }
}

export function readPlan(): Plan | null {
  try {
    const plan: Plan = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    return validatePlan(plan);
  } catch {
    return null;
  }
}

export function validatePlan(plan: Plan): Plan | null {
  try {
    const { tickers, weights, projection: p } = plan;
    const integer = (n: number, min: number, max: number) =>
      Number.isInteger(n) && n >= min && n <= max;
    if (!Array.isArray(tickers) || !integer(tickers.length, 1, 4) ||
        new Set(tickers).size !== tickers.length ||
        !tickers.every(t => typeof t === "string" && /^[0-9A-Z]+$/.test(t) && integer(weights[t], 1, 100)) ||
        Object.keys(weights).length !== tickers.length ||
        tickers.reduce((sum, t) => sum + weights[t], 0) !== 100 ||
        !["historical", "future"].includes(plan.mode) ||
        !["dca", "lump_sum", "both"].includes(plan.investType) ||
        typeof plan.reinvestDividends !== "boolean" ||
        !integer(plan.initialAmount, 0, 50000000) || !integer(plan.monthlyAmount, 0, 5000000) ||
        !integer(plan.years, 1, 20) || !integer(plan.historyYears, 1, 3) ||
        !(p.annual_return_pct === null || (Number.isFinite(p.annual_return_pct) && Math.abs(p.annual_return_pct) <= 30)) ||
        !Number.isFinite(p.inflation_pct) || p.inflation_pct < 0 || p.inflation_pct > 10 ||
        !integer(p.shock_pct, 0, 80) || !integer(p.shock_year, 1, 20)) return null;
    return plan;
  } catch {
    return null;
  }
}
