import type {
  AiFollowupRequest,
  AiFollowupResponse,
  AiRecommendRequest,
  AiRecommendResponse,
  AiStatusResponse,
  EtfCompareResponse,
  EtfDetailResponse,
  EtfListResponse,
  SimulationRequest,
  SimulationResponse,
} from "../types/etf";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let message = `資料載入失敗（HTTP ${response.status}）`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload?.error) {
        message = payload.error;
      }
    } catch {
      // Fall back to default message when response body is not JSON.
    }
    throw new ApiError(message, response.status);
  }
  return (await response.json()) as T;
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  return parseResponse<T>(response);
}

async function postJson<T>(
  url: string,
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal,
  });
  return parseResponse<T>(response);
}

export function fetchEtfs(signal?: AbortSignal, includeTrend = false): Promise<EtfListResponse> {
  return fetchJson<EtfListResponse>(includeTrend ? "/api/etfs/?include=trend" : "/api/etfs/", signal);
}

export function fetchEtfDetail(
  ticker: string,
  signal?: AbortSignal
): Promise<EtfDetailResponse> {
  const safeTicker = encodeURIComponent(ticker.trim().toUpperCase());
  return fetchJson<EtfDetailResponse>(`/api/etfs/${safeTicker}/`, signal);
}

export function fetchEtfCompare(
  tickers: string[],
  signal?: AbortSignal
): Promise<EtfCompareResponse> {
  const normalized = tickers
    .map((t) => t.trim().toUpperCase())
    .filter((t) => t.length > 0);
  const query = encodeURIComponent(normalized.join(","));
  return fetchJson<EtfCompareResponse>(
    `/api/etfs/compare/?tickers=${query}`,
    signal
  );
}

export function runSimulation(
  payload: SimulationRequest,
  signal?: AbortSignal
): Promise<SimulationResponse> {
  return postJson<SimulationResponse>("/api/simulate/", payload, signal);
}

export function fetchAiStatus(signal?: AbortSignal): Promise<AiStatusResponse> {
  return fetchJson<AiStatusResponse>("/api/ai/status/", signal);
}

export function requestAiRecommendation(
  payload: AiRecommendRequest,
  signal?: AbortSignal
): Promise<AiRecommendResponse> {
  return postJson<AiRecommendResponse>("/api/ai/recommend/", payload, signal);
}

export function requestAiFollowup(
  payload: AiFollowupRequest,
  signal?: AbortSignal
): Promise<AiFollowupResponse> {
  return postJson<AiFollowupResponse>("/api/ai/followup/", payload, signal);
}
