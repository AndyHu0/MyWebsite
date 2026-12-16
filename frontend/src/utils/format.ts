import type { EvaluationLevel, MacroOutlook } from "../types/etf";

export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  return `$${value.toLocaleString("zh-TW", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatSignedNumber(
  value: number | null | undefined,
  decimals = 2
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(decimals)}`;
}

export function formatSignedPct(
  value: number | null | undefined,
  decimals = 2
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(decimals)}%`;
}

export function formatPct(
  value: number | null | undefined,
  decimals = 2
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  return `${value.toFixed(decimals)}%`;
}

export function formatAum(value: number): string {
  return `${value.toLocaleString("zh-TW", {
    maximumFractionDigits: value >= 100 ? 0 : 1,
  })} 億`;
}

export function formatVolume(value: number): string {
  return `${Math.round(value).toLocaleString("zh-TW")} 張`;
}

export function formatSignedLots(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  const rounded = Math.round(value);
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toLocaleString("zh-TW")} 張`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return "尚未更新";
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleString("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function getTaiwanTrendClass(
  value: number | null | undefined
): "trend-up" | "trend-down" | "trend-flat" {
  if (value === null || value === undefined || Math.abs(value) < 1e-9) {
    return "trend-flat";
  }
  return value > 0 ? "trend-up" : "trend-down";
}

export function getMacroOutlookLevel(outlook: MacroOutlook): EvaluationLevel {
  switch (outlook) {
    case "favorable":
      return "good";
    case "headwind":
      return "caution";
    case "neutral":
    default:
      return "moderate";
  }
}
