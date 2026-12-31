import type { SimulationResponse } from "../types/etf";
import { defaultProjection, equalWeights, validatePlan, type Plan } from "./portfolio";
import { formatDateTime } from "./format";

interface Fund {
  ticker: string;
  name: string;
  basis: string;
}

export interface Report {
  id: string;
  name: string;
  savedAt: string;
  plan: Plan;
  funds: Fund[];
  note: string;
  disclaimer: string;
  demo: boolean;
  invested: number;
  end: number;
  rate: number;
  purchasingPower?: number;
  stressEnd?: number;
  stressPower?: number;
  drawdown?: number;
  points: { label: string; invested: number; value: number; stress?: number }[];
}

const prefix = "tw_etf_report.v1.";
const validId = /^[a-z0-9-]{1,64}$/;

export function reportTitle(data: SimulationResponse) {
  return data.params.tickers.join(" ＋ ") + " · " + data.params.years + " 年" +
    (data.mode === "future" ? "試算" : "回測");
}

export function makeReport(data: SimulationResponse, name: string): Report {
  const p = data.params;
  const single = p.tickers.length === 1;
  const totals = data.combined_portfolio ?? (single ? data.summaries[0] : null);
  if (!totals || data.unavailable_tickers.length || data.summaries.length !== p.tickers.length) {
    throw new Error("資料不足，無法儲存完整配置。");
  }
  const future = data.mode === "future";
  const plan: Plan = {
    tickers: p.tickers, weights: p.weights ?? equalWeights(p.tickers),
    mode: data.mode, investType: p.invest_type, reinvestDividends: p.reinvest_dividends,
    initialAmount: p.initial_amount, monthlyAmount: p.monthly_amount,
    years: future ? p.years : 10, historyYears: future ? 3 : p.years,
    projection: future ? {
      annual_return_pct: data.params.annual_return_pct, inflation_pct: data.params.inflation_pct,
      shock_pct: data.params.shock_pct, shock_year: data.params.shock_year,
    } : defaultProjection,
  };
  const points = future
    ? (data.combined_portfolio ?? data.series[0]).points.map(pt => ({
        label: pt.label, invested: pt.invested_principal, value: pt.base_value,
        stress: p.shock_pct ? pt.stressed_value : undefined,
      }))
    : (data.combined_portfolio ?? data.series[0]).points.map(pt => ({
        label: pt.date, invested: pt.invested_principal, value: pt.market_value,
      }));
  return {
    id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2),
    name: name.trim(), savedAt: new Date().toISOString(), plan, points,
    funds: data.summaries.map(item => ({
      name: item.name, ticker: item.ticker,
      basis: "assumed_annual_return_pct" in item
        ? "年化假設 " + item.assumed_annual_return_pct + "%"
        : item.record_source_label,
    })),
    note: data.window_note, disclaimer: data.disclaimer,
    demo: !future && data.summaries.some(item => item.record_source === "demo"),
    invested: totals.total_invested,
    ...("ending_value_base" in totals ? {
      end: totals.ending_value_base, rate: totals.total_return_pct_base,
      purchasingPower: totals.purchasing_power,
      stressEnd: p.shock_pct ? totals.ending_value_stressed : undefined,
      stressPower: p.shock_pct ? totals.stressed_purchasing_power : undefined,
    } : {
      end: totals.ending_value, rate: totals.total_return_pct, drawdown: totals.max_drawdown_pct,
    }),
  };
}

function validReport(r: Report, id: string): boolean {
  return !!r && validId.test(id) && r.id === id && typeof r.name === "string" &&
    !!r.name.trim() && r.name.length <= 60 && typeof r.savedAt === "string" &&
    Number.isFinite(Date.parse(r.savedAt)) && !!validatePlan(r.plan) &&
    typeof r.note === "string" && typeof r.disclaimer === "string" && typeof r.demo === "boolean" &&
    [r.invested, r.end, r.rate].every(Number.isFinite) &&
    (r.plan.mode === "future" ? Number.isFinite(r.purchasingPower) : Number.isFinite(r.drawdown)) &&
    (!r.plan.projection.shock_pct || [r.stressEnd, r.stressPower].every(Number.isFinite)) &&
    (r.plan.mode === "future" || !r.plan.projection.shock_pct) &&
    [r.purchasingPower, r.stressEnd, r.stressPower, r.drawdown].every(n => n === undefined || Number.isFinite(n)) &&
    Array.isArray(r.funds) && r.funds.length === r.plan.tickers.length &&
    r.funds.every((f,i) => f && f.ticker === r.plan.tickers[i] &&
      typeof f.name === "string" && typeof f.basis === "string") &&
    Array.isArray(r.points) && r.points.length > 1 && r.points.length <= 241 &&
    r.points.every(pt => pt && typeof pt.label === "string" && Number.isFinite(pt.invested) &&
      Number.isFinite(pt.value) && (!r.plan.projection.shock_pct || Number.isFinite(pt.stress)));
}

export function saveReport(report: Report) {
  if (!validReport(report, report.id)) throw new Error("請確認規劃名稱與試算資料是否完整。");
  try {
    localStorage.setItem(prefix + report.id, JSON.stringify(report));
  } catch {
    throw new Error("無法儲存，請檢查瀏覽器的儲存權限與可用空間。");
  }
}

export function readReport(id: string): Report | null {
  try {
    const report = JSON.parse(localStorage.getItem(prefix + id) ?? "null");
    return validReport(report, id) ? report : null;
  } catch {
    return null;
  }
}

export function loadReports() {
  const reports: Report[] = [];
  let skipped = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const report = readReport(key.slice(prefix.length));
      if (report) reports.push(report);
      else skipped++;
    }
    reports.sort((a,b) => b.savedAt.localeCompare(a.savedAt));
    return { reports, skipped, blocked: false };
  } catch {
    return { reports, skipped, blocked: true };
  }
}

export function deleteReport(id: string) {
  if (validId.test(id)) localStorage.removeItem(prefix + id);
}

export function modeLabel({ plan, demo }: Report) {
  if (plan.mode === "future") return plan.years + " 年試算";
  return "近 " + plan.historyYears + " 年回測" + (demo ? " · 含示範資料" : "");
}

export function dividendLabel(plan: Plan) {
  if (plan.mode === "future") return plan.reinvestDividends ? "配息再投入" : "配息領出留現";
  return plan.reinvestDividends ? "含息還原價" : "收盤價，不含配息";
}

function csvCell(value: string | number) {
  if (typeof value === "number") return String(value);
  // Keep spreadsheet applications from evaluating user-supplied names as formulas.
  const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function reportCsv(r: Report) {
  const p = r.plan;
  const rows: (string | number)[][] = [
    ["規劃名稱", r.name], ["儲存時間", formatDateTime(r.savedAt)], ["模式", modeLabel(r)],
    ["單筆投入（元）", p.initialAmount], ["每月投入（元）", p.monthlyAmount],
    ["配息方式", dividendLabel(p)], ["投入本金（元）", r.invested], ["期末資產（元）", r.end],
    ["累積損益（元）", r.end - r.invested], ["累積報酬率（%）", r.rate],
  ];
  if (r.drawdown !== undefined) rows.push(["最大回撤（%）", r.drawdown]);
  if (r.purchasingPower !== undefined) rows.push(["今日購買力（元）", r.purchasingPower]);
  if (r.stressEnd !== undefined && r.stressPower !== undefined) {
    rows.push(["壓力情境期末（元）", r.stressEnd], ["壓力情境購買力（元）", r.stressPower]);
  }
  rows.push(["計算依據", r.note], ["使用說明", r.disclaimer], [],
    ["ETF 代號", "名稱", "投入比例（%）", "計算依據"]);
  r.funds.forEach(f => rows.push(["'" + f.ticker, f.name, p.weights[f.ticker], f.basis]));
  rows.push([], ["時間", "累積投入（元）", "資產（元）", ...(p.projection.shock_pct ? ["壓力情境（元）"] : [])]);
  r.points.forEach(pt => rows.push([pt.label, pt.invested, pt.value, ...(pt.stress == null ? [] : [pt.stress])]));
  return "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
}
