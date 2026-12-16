import { describe, expect, it } from "vitest";
import type { DimensionKey, EtfItem, EvaluationLevel } from "../types/etf";
import {
  DEFAULT_ETF_FILTER,
  filterAndSortEtfs,
  isDefaultFilter,
} from "./filterEtfs";

function makeEtf(
  overrides: Partial<EtfItem> & {
    ticker: string;
    levels?: Partial<Record<DimensionKey, EvaluationLevel>>;
  }
): EtfItem {
  const levels = {
    cost: "moderate" as EvaluationLevel,
    dividend: "moderate" as EvaluationLevel,
    performance: "good" as EvaluationLevel,
    liquidity: "good" as EvaluationLevel,
    ...overrides.levels,
  };

  const labelMap: Record<EvaluationLevel, "優良" | "適中" | "留意"> = {
    good: "優良",
    moderate: "適中",
    caution: "留意",
  };

  return {
    ticker: overrides.ticker,
    name: overrides.name ?? `測試 ETF ${overrides.ticker}`,
    category: overrides.category ?? "market",
    category_label: overrides.category_label ?? "市值型",
    exchange: overrides.exchange ?? "TWSE",
    exchange_label: overrides.exchange_label ?? "上市",
    issuer: overrides.issuer ?? "元大投信",
    tracking_index: overrides.tracking_index ?? "台灣50指數",
    dividend_frequency: overrides.dividend_frequency ?? "semiannual",
    dividend_frequency_label: overrides.dividend_frequency_label ?? "半年配",
    expense_ratio: overrides.expense_ratio ?? 0.43,
    dividend_yield: overrides.dividend_yield ?? 3.2,
    annual_return_1y: overrides.annual_return_1y ?? 25.0,
    volatility_1y: overrides.volatility_1y ?? 18.0,
    aum_billion: overrides.aum_billion ?? 1000,
    avg_daily_volume: overrides.avg_daily_volume ?? 10000,
    latest_price: overrides.latest_price ?? 100,
    previous_close: overrides.previous_close ?? 99,
    price_change: overrides.price_change ?? 1,
    price_change_pct: overrides.price_change_pct ?? 1.01,
    price_updated_at: overrides.price_updated_at ?? "2026-12-16T06:00:00Z",
    price_source: overrides.price_source ?? "demo",
    price_source_label: overrides.price_source_label ?? "示範資料",
    summary: overrides.summary ?? "摘要文字",
    analyst_note: overrides.analyst_note ?? "",
    evaluation: {
      cost: {
        key: "cost",
        title: "費用效率",
        level: levels.cost,
        label: labelMap[levels.cost],
        metric_text: "0.43%",
        rule_text: "<= 0.35%",
        reason: "費用說明",
      },
      dividend: {
        key: "dividend",
        title: "配息能力",
        level: levels.dividend,
        label: labelMap[levels.dividend],
        metric_text: "3.20%",
        rule_text: ">= 5.00%",
        reason: "配息說明",
      },
      performance: {
        key: "performance",
        title: "績效與波動",
        level: levels.performance,
        label: labelMap[levels.performance],
        metric_text: "25.0%",
        rule_text: ">= 10%",
        reason: "績效說明",
      },
      liquidity: {
        key: "liquidity",
        title: "規模與流動性",
        level: levels.liquidity,
        label: labelMap[levels.liquidity],
        metric_text: "1000億",
        rule_text: ">= 300億",
        reason: "流動性說明",
      },
    },
  };
}

const SAMPLE_ETFS: EtfItem[] = [
  makeEtf({
    ticker: "0050",
    name: "元大台灣50",
    category: "market",
    tracking_index: "富時臺灣證券交易所臺灣50指數",
    expense_ratio: 0.43,
    dividend_yield: 3.1,
    annual_return_1y: 28.5,
    volatility_1y: 18.4,
    aum_billion: 4200,
    levels: { cost: "moderate", dividend: "moderate", performance: "good", liquidity: "good" },
  }),
  makeEtf({
    ticker: "006208",
    name: "富邦台50",
    category: "market",
    issuer: "富邦投信",
    tracking_index: "富時臺灣證券交易所臺灣50指數",
    expense_ratio: 0.24,
    dividend_yield: 2.9,
    annual_return_1y: 29.1,
    volatility_1y: 18.2,
    aum_billion: 1850,
    levels: { cost: "good", dividend: "moderate", performance: "good", liquidity: "good" },
  }),
  makeEtf({
    ticker: "00878",
    name: "國泰永續高股息",
    category: "dividend",
    issuer: "國泰投信",
    tracking_index: "MSCI臺灣ESG永續高股息精選30指數",
    expense_ratio: 0.42,
    dividend_yield: 8.6,
    annual_return_1y: 14.2,
    volatility_1y: 13.5,
    aum_billion: 3450,
    levels: { cost: "moderate", dividend: "good", performance: "good", liquidity: "good" },
  }),
  makeEtf({
    ticker: "00679B",
    name: "元大美債20年",
    category: "bond",
    exchange: "TPEX",
    tracking_index: "ICE美國政府20+年期債券指數",
    expense_ratio: 0.14,
    dividend_yield: 4.5,
    annual_return_1y: -2.4,
    volatility_1y: 14.8,
    aum_billion: 2800,
    levels: { cost: "good", dividend: "moderate", performance: "caution", liquidity: "good" },
  }),
  makeEtf({
    ticker: "00881",
    name: "國泰台灣5G+",
    category: "theme",
    issuer: "國泰投信",
    tracking_index: "臺灣指數公司特選臺灣上市上櫃FactSet 5G+通訊指數",
    expense_ratio: 0.72,
    dividend_yield: 5.4,
    annual_return_1y: 34.0,
    volatility_1y: 26.8,
    aum_billion: 480,
    levels: { cost: "caution", dividend: "good", performance: "moderate", liquidity: "good" },
  }),
];

describe("filterAndSortEtfs", () => {
  it("returns all ETFs sorted by ticker under default filters", () => {
    expect(isDefaultFilter(DEFAULT_ETF_FILTER)).toBe(true);
    const result = filterAndSortEtfs(SAMPLE_ETFS, DEFAULT_ETF_FILTER);
    expect(result.map((e) => e.ticker)).toEqual([
      "0050",
      "006208",
      "00679B",
      "00878",
      "00881",
    ]);
  });

  it("filters by expense ratio ceiling slider including boundary value", () => {
    const result = filterAndSortEtfs(SAMPLE_ETFS, {
      ...DEFAULT_ETF_FILTER,
      maxExpenseRatio: 0.42,
    });
    expect(result.map((e) => e.ticker)).toEqual(["006208", "00679B", "00878"]);
  });

  it("filters by minimum dividend yield slider including boundary value", () => {
    const result = filterAndSortEtfs(SAMPLE_ETFS, {
      ...DEFAULT_ETF_FILTER,
      minDividendYield: 5.4,
    });
    expect(result.map((e) => e.ticker)).toEqual(["00878", "00881"]);
  });

  it("filters by minimum AUM slider including boundary value", () => {
    const result = filterAndSortEtfs(SAMPLE_ETFS, {
      ...DEFAULT_ETF_FILTER,
      minAumBillion: 2800,
    });
    expect(result.map((e) => e.ticker)).toEqual(["0050", "00679B", "00878"]);
  });

  it("filters by maximum volatility slider including boundary value", () => {
    const result = filterAndSortEtfs(SAMPLE_ETFS, {
      ...DEFAULT_ETF_FILTER,
      maxVolatility: 14.8,
    });
    expect(result.map((e) => e.ticker)).toEqual(["00679B", "00878"]);
  });

  it("filters by category", () => {
    const result = filterAndSortEtfs(SAMPLE_ETFS, {
      ...DEFAULT_ETF_FILTER,
      category: "market",
    });
    expect(result.map((e) => e.ticker)).toEqual(["0050", "006208"]);
  });

  it("filters by search query across ticker, Chinese name, and tracking index", () => {
    expect(
      filterAndSortEtfs(SAMPLE_ETFS, {
        ...DEFAULT_ETF_FILTER,
        query: "00679b",
      }).map((e) => e.ticker)
    ).toEqual(["00679B"]);

    expect(
      filterAndSortEtfs(SAMPLE_ETFS, {
        ...DEFAULT_ETF_FILTER,
        query: "永續高股息",
      }).map((e) => e.ticker)
    ).toEqual(["00878"]);

    expect(
      filterAndSortEtfs(SAMPLE_ETFS, {
        ...DEFAULT_ETF_FILTER,
        query: "FactSet",
      }).map((e) => e.ticker)
    ).toEqual(["00881"]);
  });

  it("filters by required 'good' dimension badges (AND logic)", () => {
    const costGood = filterAndSortEtfs(SAMPLE_ETFS, {
      ...DEFAULT_ETF_FILTER,
      requireGood: ["cost"],
    });
    expect(costGood.map((e) => e.ticker)).toEqual(["006208", "00679B"]);

    const costAndPerfGood = filterAndSortEtfs(SAMPLE_ETFS, {
      ...DEFAULT_ETF_FILTER,
      requireGood: ["cost", "performance"],
    });
    expect(costAndPerfGood.map((e) => e.ticker)).toEqual(["006208"]);
  });

  it("sorts by expense_asc, yield_desc, aum_desc, and return_desc", () => {
    expect(
      filterAndSortEtfs(SAMPLE_ETFS, {
        ...DEFAULT_ETF_FILTER,
        sortBy: "expense_asc",
      }).map((e) => e.ticker)
    ).toEqual(["00679B", "006208", "00878", "0050", "00881"]);

    expect(
      filterAndSortEtfs(SAMPLE_ETFS, {
        ...DEFAULT_ETF_FILTER,
        sortBy: "yield_desc",
      }).map((e) => e.ticker)
    ).toEqual(["00878", "00881", "00679B", "0050", "006208"]);

    expect(
      filterAndSortEtfs(SAMPLE_ETFS, {
        ...DEFAULT_ETF_FILTER,
        sortBy: "aum_desc",
      }).map((e) => e.ticker)
    ).toEqual(["0050", "00878", "00679B", "006208", "00881"]);

    expect(
      filterAndSortEtfs(SAMPLE_ETFS, {
        ...DEFAULT_ETF_FILTER,
        sortBy: "return_desc",
      }).map((e) => e.ticker)
    ).toEqual(["00881", "006208", "0050", "00878", "00679B"]);
  });
});
