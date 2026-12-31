export const FUTURE_YEAR_OPTIONS = [1, 3, 5, 10, 20];

export function monthlyProjection(monthly: number, years: number, annualPercent: number) {
  const factor = Math.pow(1 + annualPercent / 100, 1 / 12);
  const points = [{ principal: 0, balance: 0 }];
  let balance = 0;
  for (let month = 1; month <= years * 12; month++) {
    // Match the planner's start-of-month deposits. Only round for display.
    balance = (balance + monthly) * factor;
    points.push({ principal: monthly * month, balance });
  }
  return points;
}

export function readQuickPlan(params: URLSearchParams) {
  const monthly = Number(params.get("monthly"));
  const years = Number(params.get("years"));
  if (!Number.isInteger(monthly) || monthly < 1000 || monthly > 5000000 ||
      !FUTURE_YEAR_OPTIONS.includes(years)) return null;
  const rawRate = params.get("annual_return_pct")?.trim();
  const rate = Number(rawRate);
  if (rawRate && Number.isFinite(rate) && Math.abs(rate) <= 30) {
    return { monthly, years, rate };
  }
  return { monthly, years };
}
