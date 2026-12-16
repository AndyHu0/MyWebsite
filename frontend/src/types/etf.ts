export type DimensionKey = "fundamental" | "chips" | "technical" | "macro";

export type MacroOutlook = "favorable" | "neutral" | "headwind";

export type EvaluationLevel = "good" | "moderate" | "caution";

export type EtfCategory = "market" | "dividend" | "bond" | "theme";

export interface DimensionEvaluation {
  key: DimensionKey;
  title: string;
  level: EvaluationLevel;
  label: "優良" | "適中" | "留意";
  metric_text: string;
  rule_text: string;
  reason: string;
}

export interface CriterionInfo {
  title: string;
  good: string;
  moderate: string;
  caution: string;
}

export type CriteriaMap = Record<DimensionKey, CriterionInfo>;

export interface EtfItem {
  ticker: string;
  name: string;
  category: EtfCategory;
  category_label: string;
  exchange: "TWSE" | "TPEX";
  exchange_label: string;
  issuer: string;
  tracking_index: string;
  dividend_frequency: string;
  dividend_frequency_label: string;
  expense_ratio: number;
  dividend_yield: number;
  annual_return_1y: number;
  volatility_1y: number;
  aum_billion: number;
  avg_daily_volume: number;
  institutional_net_buy_5d: number;
  above_ma20: boolean;
  macro_outlook: MacroOutlook;
  macro_outlook_label: string;
  macro_summary: string;
  latest_price: number | null;
  previous_close: number | null;
  price_change: number | null;
  price_change_pct: number | null;
  price_updated_at: string | null;
  price_source: "demo" | "live";
  price_source_label: string;
  summary: string;
  analyst_note: string;
  evaluation: Record<DimensionKey, DimensionEvaluation>;
}

export interface EtfListResponse {
  etfs: EtfItem[];
  criteria: CriteriaMap;
  last_updated_at: string | null;
}

export interface PricePoint {
  date: string;
  close: number;
  adj_close: number;
  volume: number;
}

export interface EtfDetailResponse {
  etf: EtfItem;
  overview_html: string;
  price_history: PricePoint[];
  criteria: CriteriaMap;
}

export interface CompareHighlights {
  lowest_expense: string[];
  highest_yield: string[];
  highest_return: string[];
  lowest_volatility: string[];
  largest_aum: string[];
  highest_volume: string[];
}

export interface NormalizedSeriesPoint {
  date: string;
  pct: number;
}

export interface NormalizedSeries {
  ticker: string;
  name: string;
  points: NormalizedSeriesPoint[];
}

export interface EtfCompareResponse {
  etfs: EtfItem[];
  highlights: CompareHighlights;
  normalized_series: NormalizedSeries[];
  common_dates: string[];
}

export const DIMENSION_ORDER: DimensionKey[] = [
  "fundamental",
  "chips",
  "technical",
  "macro",
];
