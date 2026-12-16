import type {
  EtfCompareResponse,
  EtfDetailResponse,
  EtfListResponse,
} from "../types/etf";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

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

export function fetchEtfs(signal?: AbortSignal): Promise<EtfListResponse> {
  return fetchJson<EtfListResponse>("/api/etfs/", signal);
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
