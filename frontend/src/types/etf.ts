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
  recent_closes?: Pick<PricePoint, "date" | "close">[];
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
  history_is_demo: boolean;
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
  is_demo: boolean;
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

// --- Investment Simulator Types ---

export type SimulationMode = "future" | "historical";
export type InvestType = "lump_sum" | "dca" | "both";

export interface ProjectionSettings {
  annual_return_pct: number | null;
  inflation_pct: number;
  shock_pct: number;
  shock_year: number;
}

interface ProjectionTotals {
  purchasing_power: number;
  ending_value_stressed: number;
  stressed_purchasing_power: number;
}

export interface SimulationRequest extends Partial<ProjectionSettings> {
  tickers: string[];
  weights?: Record<string, number> | null;
  mode: SimulationMode;
  invest_type: InvestType;
  initial_amount: number;
  monthly_amount: number;
  years: number;
  reinvest_dividends: boolean;
}

export interface FutureSeriesPoint {
  label: string;
  month: number;
  invested_principal: number;
  base_value: number;
  stressed_value: number;
  conservative_value: number;
  optimistic_value: number;
  cumulative_dividends: number;
}

export interface HistoricalSeriesPoint {
  date: string;
  label: string;
  invested_principal: number;
  market_value: number;
  return_pct: number;
}

export interface SimulationFutureSeries {
  ticker: string;
  name: string;
  points: FutureSeriesPoint[];
}

export interface SimulationHistoricalSeries {
  ticker: string;
  name: string;
  record_source: "live" | "demo";
  points: HistoricalSeriesPoint[];
}

export interface FutureEtfSummary extends ProjectionTotals {
  ticker: string;
  name: string;
  category_label: string;
  expense_ratio: number;
  dividend_yield: number;
  assumed_annual_return_pct: number;
  conservative_annual_return_pct: number;
  optimistic_annual_return_pct: number;
  total_invested: number;
  ending_value_base: number;
  ending_value_conservative: number;
  ending_value_optimistic: number;
  total_profit_base: number;
  total_return_pct_base: number;
  cumulative_dividends: number;
}

export interface HistoricalEtfSummary {
  ticker: string;
  name: string;
  category_label: string;
  record_source: "live" | "demo";
  record_source_label: string;
  total_invested: number;
  ending_value: number;
  total_profit: number;
  total_return_pct: number;
  annualized_return_pct: number;
  max_drawdown_pct: number;
  contributions_count: number;
  start_date: string;
  end_date: string;
}

export interface HorizonMilestoneEtf {
  ticker: string;
  name: string;
  ending_value_base: number;
  total_profit_base: number;
  total_return_pct_base: number;
}

export interface HorizonMilestoneRow {
  years: number;
  total_invested: number;
  etfs: HorizonMilestoneEtf[];
}

export interface CombinedPortfolioFuture extends ProjectionTotals {
  weights: Record<string, number>;
  total_invested: number;
  ending_value_base: number;
  ending_value_conservative: number;
  ending_value_optimistic: number;
  total_profit_base: number;
  total_return_pct_base: number;
  points: Array<{
    label: string;
    month: number;
    invested_principal: number;
    base_value: number;
    stressed_value: number;
    conservative_value: number;
    optimistic_value: number;
  }>;
}

export interface CombinedPortfolioHistorical {
  weights: Record<string, number>;
  total_invested: number;
  ending_value: number;
  total_profit: number;
  total_return_pct: number;
  max_drawdown_pct: number;
  points: Array<{
    date: string;
    label: string;
    invested_principal: number;
    market_value: number;
  }>;
}

export interface UnavailableTickerInfo {
  ticker: string;
  name: string;
  reason: string;
}

export interface FutureSimulationResponse {
  mode: "future";
  params: SimulationRequest & ProjectionSettings;
  series: SimulationFutureSeries[];
  summaries: FutureEtfSummary[];
  horizon_table: HorizonMilestoneRow[];
  combined_portfolio: CombinedPortfolioFuture | null;
  unavailable_tickers: UnavailableTickerInfo[];
  window_note: string;
  disclaimer: string;
}

export interface HistoricalSimulationResponse {
  mode: "historical";
  params: SimulationRequest;
  series: SimulationHistoricalSeries[];
  summaries: HistoricalEtfSummary[];
  horizon_table: HorizonMilestoneRow[];
  combined_portfolio: CombinedPortfolioHistorical | null;
  unavailable_tickers: UnavailableTickerInfo[];
  window_note: string;
  disclaimer: string;
}

export type SimulationResponse =
  | FutureSimulationResponse
  | HistoricalSimulationResponse;

// --- AI Advisor & Adaptive Q&A Types ---

export interface AdvisorProfile {
  experience: "beginner" | "experienced";
  goal: "growth" | "income" | "balanced";
  risk_level: "conservative" | "moderate" | "aggressive";
  funding_mode: InvestType;
  lump_pacing: "once" | "split_3_6m";
  initial_amount: number;
  monthly_amount: number;
  years: number;
  reinvest_dividends: boolean;
  extra_note: string;
}

export interface QaTranscriptEntry {
  question_id: string;
  question: string;
  answer_value: string;
  answer_label: string;
}

export interface AiStatusResponse {
  configured: boolean;
  model: string;
}

export interface AiRecommendQaRequest {
  mode: "qa";
  profile: AdvisorProfile;
  qa_transcript: QaTranscriptEntry[];
}

export interface AiAnalyzeSimulationRequest {
  mode: "analyze_simulation";
  simulation: SimulationRequest;
}

export type AiRecommendRequest =
  | AiRecommendQaRequest
  | AiAnalyzeSimulationRequest;

export interface RecommendedEtfItem {
  ticker: string;
  name: string;
  weight_pct: number;
  role: string;
  reason: string;
}

export interface AiRecommendResponse {
  source: "gemini" | "fallback";
  model: string;
  notice: string | null;
  mode: "qa" | "analyze_simulation";
  auto_apply_simulation: boolean;
  profile_summary: string;
  strategy_title: string;
  recommended_etfs: RecommendedEtfItem[];
  buying_method: {
    approach_summary: string;
    steps: string[];
    pacing_tip: string;
  };
  expected_outcome: {
    summary: string;
    milestones: string[];
  };
  risk_reminders: string[];
  suggested_simulation: {
    tickers: string[];
    weights: Record<string, number>;
    invest_type: InvestType;
    initial_amount: number;
    monthly_amount: number;
    years: number;
    reinvest_dividends: boolean;
  };
  simulation_preview: SimulationResponse;
  disclaimer: string;
}

export interface FollowupTurn {
  role: "user" | "assistant";
  text: string;
  key_points?: string[];
  source?: "gemini" | "fallback";
}

export interface AiFollowupRequest {
  question: string;
  recommendation_summary: string;
  simulation_summary: string;
  history: Array<{ role: "user" | "assistant"; text: string }>;
}

export interface AiFollowupResponse {
  source: "gemini" | "fallback";
  answer: string;
  key_points: string[];
  notice: string | null;
  disclaimer: string;
}
