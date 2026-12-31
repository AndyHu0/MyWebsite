import type { DimensionKey, EtfCategory, EtfItem } from "../types/etf";

export const SORT_OPTIONS = {
  ticker: "依代號排序",
  expense_asc: "費用率低至高",
  yield_desc: "殖利率高至低",
  aum_desc: "規模大至小",
  return_desc: "年報酬高至低",
  volatility_asc: "波動度低至高",
  volume_desc: "日均量高至低",
} as const;

export type SortOption = keyof typeof SORT_OPTIONS;

export interface EtfFilterState {
  query: string;
  category: "all" | EtfCategory;
  maxExpenseRatio: number; // 0.10 ~ 1.50 (%)
  minDividendYield: number; // 0.0 ~ 12.0 (%)
  minAumBillion: number; // 0 ~ 3000 (億)
  maxVolatility: number; // 5 ~ 35 (%)
  requireGood: DimensionKey[];
  sortBy: SortOption;
  favoritesOnly: boolean;
}

export const DEFAULT_ETF_FILTER: EtfFilterState = {
  query: "",
  category: "all",
  maxExpenseRatio: 1.5,
  minDividendYield: 0,
  minAumBillion: 0,
  maxVolatility: 35,
  requireGood: [],
  sortBy: "ticker",
  favoritesOnly: false,
};

export function isDefaultFilter(filter: EtfFilterState): boolean {
  return (
    !filter.favoritesOnly &&
    filter.query.trim() === "" &&
    filter.category === "all" &&
    filter.maxExpenseRatio === DEFAULT_ETF_FILTER.maxExpenseRatio &&
    filter.minDividendYield === DEFAULT_ETF_FILTER.minDividendYield &&
    filter.minAumBillion === DEFAULT_ETF_FILTER.minAumBillion &&
    filter.maxVolatility === DEFAULT_ETF_FILTER.maxVolatility &&
    filter.requireGood.length === 0 &&
    filter.sortBy === DEFAULT_ETF_FILTER.sortBy
  );
}

export function filterAndSortEtfs(
  etfs: readonly EtfItem[],
  filter: EtfFilterState,
  favorites: ReadonlySet<string> = new Set()
): EtfItem[] {
  const normalizedQuery = filter.query.trim().toLowerCase();

  const filtered = etfs.filter((etf) => {
    if (filter.favoritesOnly && !favorites.has(etf.ticker)) return false;
    if (filter.category !== "all" && etf.category !== filter.category) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const haystack = `${etf.ticker} ${etf.name} ${etf.category_label} ${etf.tracking_index} ${etf.issuer}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }

    if (filter.maxExpenseRatio < DEFAULT_ETF_FILTER.maxExpenseRatio &&
        etf.expense_ratio > filter.maxExpenseRatio + 1e-9) {
      return false;
    }

    if (etf.dividend_yield + 1e-9 < filter.minDividendYield) {
      return false;
    }

    if (etf.aum_billion + 1e-9 < filter.minAumBillion) {
      return false;
    }

    if (filter.maxVolatility < DEFAULT_ETF_FILTER.maxVolatility &&
        etf.volatility_1y > filter.maxVolatility + 1e-9) {
      return false;
    }

    for (const dim of filter.requireGood) {
      if (etf.evaluation[dim]?.level !== "good") {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (filter.sortBy) {
      case "expense_asc":
        return a.expense_ratio - b.expense_ratio || a.ticker.localeCompare(b.ticker);
      case "yield_desc":
        return b.dividend_yield - a.dividend_yield || a.ticker.localeCompare(b.ticker);
      case "aum_desc":
        return b.aum_billion - a.aum_billion || a.ticker.localeCompare(b.ticker);
      case "return_desc":
        return b.annual_return_1y - a.annual_return_1y || a.ticker.localeCompare(b.ticker);
      case "volatility_asc":
        return a.volatility_1y - b.volatility_1y || a.ticker.localeCompare(b.ticker);
      case "volume_desc":
        return b.avg_daily_volume - a.avg_daily_volume || a.ticker.localeCompare(b.ticker);
      case "ticker":
      default:
        return a.ticker.localeCompare(b.ticker);
    }
  });

  return sorted;
}
