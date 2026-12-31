import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FutureSimulationResponse } from "../types/etf";
import { deleteReport, loadReports, makeReport, readReport, reportCsv, saveReport } from "./reports";

function projection(): FutureSimulationResponse {
  const totals = {
    total_invested: 100000, ending_value_base: 95000, ending_value_conservative: 93000,
    ending_value_optimistic: 97000, total_profit_base: -5000, total_return_pct_base: -5,
    purchasing_power: 93137, ending_value_stressed: 76000, stressed_purchasing_power: 74510,
  };
  const points = [0, 12].map(month => ({
    label: month ? "第 1 年" : "起始", month, invested_principal: 100000,
    base_value: month ? 95000 : 100000, stressed_value: month ? 76000 : 100000,
    conservative_value: month ? 93000 : 100000, optimistic_value: month ? 97000 : 100000,
    cumulative_dividends: 0,
  }));
  return {
    mode: "future", params: {
      tickers: ["0050"], mode: "future", invest_type: "lump_sum", initial_amount: 100000,
      monthly_amount: 0, reinvest_dividends: true, years: 1, annual_return_pct: -5,
      inflation_pct: 2, shock_pct: 20, shock_year: 1, weights: null,
    },
    summaries: [{
      ...totals, ticker: "0050", name: "台灣50", category_label: "市值型", expense_ratio: 0.1,
      dividend_yield: 2, assumed_annual_return_pct: -5, conservative_annual_return_pct: -7,
      optimistic_annual_return_pct: -3, cumulative_dividends: 0,
    }],
    series: [{ticker: "0050", name: "台灣50", points}], combined_portfolio: null,
    disclaimer: "教學", window_note: "年化 -5%", horizon_table: [], unavailable_tickers: [],
  };
}

describe("personal investment reports", () => {
  const entries = new Map<string, string>();
  beforeEach(() => {
    entries.clear();
    vi.stubGlobal("localStorage", {
      get length() { return entries.size; },
      key: (index: number) => [...entries.keys()][index],
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("stores independent snapshots with the actual weights, losses and stress results", () => {
    const a = makeReport(projection(), "  定期檢查  ");
    saveReport(a);
    const b = makeReport(projection(), "第二份");
    saveReport(b);
    a.plan.weights["0050"] = 1;
    expect(readReport(a.id)).toMatchObject({
      name: "定期檢查", plan: { weights: { "0050": 100 }, projection: { annual_return_pct: -5 } },
      end: 95000, rate: -5, stressEnd: 76000, stressPower: 74510,
    });
    expect(loadReports().reports).toHaveLength(2);
    deleteReport(a.id);
    expect(readReport(a.id)).toBeNull();
    expect(loadReports().reports).toEqual([b]);
  });

  it("uses portfolio totals and sampled points instead of adding individual scenarios", () => {
    const data = projection();
    data.params.tickers.push("00878");
    data.params.weights = { "0050": 65, "00878": 35 };
    data.summaries.push({...data.summaries[0], ticker: "00878"});
    data.combined_portfolio = {
      ...data.summaries[0], weights: data.params.weights, ending_value_base: 94000,
      points: data.series[0].points.map(pt => ({...pt, base_value: pt.month ? 94000 : 100000})),
    };
    const r = makeReport(data, "組合");
    expect(r.plan.weights).toEqual(data.params.weights);
    expect(r.end).toBe(94000);
    expect(r.points.at(-1)?.value).toBe(94000);
    data.combined_portfolio = null;
    expect(() => makeReport(data, "缺資料")).toThrow("資料不足");
  });

  it("does not overwrite corrupted or unrelated browser entries", () => {
    const r = makeReport(projection(), "備份");
    saveReport(r);
    const key = [...entries.keys()][0];
    entries.set(key, JSON.stringify({...r, plan: null}));
    entries.set("tw_etf_favorites", '["0050"]');
    expect(loadReports()).toEqual({reports: [], skipped: 1, blocked: false});
    expect(entries.size).toBe(2);
  });

  it("reports failure when storage is blocked or full", () => {
    vi.stubGlobal("localStorage", { setItem: () => {throw new Error("full");} });
    expect(() => saveReport(makeReport(projection(), "規劃"))).toThrow("無法儲存");
  });

  it("preserves UTF-8, escapes spreadsheet formulas and exports the sampled curve", () => {
    const csv = reportCsv(makeReport(projection(), '=1+2,"測試"'));
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=1+2,""測試"""`);
    expect(csv).toContain('"第 1 年",100000,95000,76000');
    expect(csv).toContain('"累積報酬率（%）",-5');
  });
});
