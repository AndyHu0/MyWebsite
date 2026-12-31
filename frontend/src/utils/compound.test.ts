import { describe, expect, it } from "vitest";
import { monthlyProjection, readQuickPlan } from "./compound";

describe("monthlyProjection", () => {
  it("includes the starting point and every deposit at zero return", () => {
    const points = monthlyProjection(5000, 20, 0);
    expect(points).toHaveLength(241);
    expect(points[0]).toEqual({ principal: 0, balance: 0 });
    expect(points[240]).toEqual({ principal: 1200000, balance: 1200000 });
  });

  it("compounds from the beginning of each month using an effective annual rate", () => {
    const points = monthlyProjection(1000, 1, (1.01 ** 12 - 1) * 100);
    expect(points[1].balance).toBeCloseTo(1010);
    expect(points[2].balance).toBeCloseTo(2030.1);
    expect(points[12].balance).toBeCloseTo(1010 * (1.01 ** 12 - 1) / 0.01);
  });

  it("allows a loss without reducing contributions", () => {
    const end = monthlyProjection(3000, 5, -5)[60];
    expect(end.principal).toBe(180000);
    expect(end.balance).toBeLessThan(end.principal);
    expect(end.balance).toBeGreaterThan(0);
  });
});

describe("planner handoff", () => {
  it("keeps the budget and term, leaving the return to the ETF model", () => {
    expect(readQuickPlan(new URLSearchParams("monthly=8000&years=5&rate=9")))
      .toEqual({ monthly: 8000, years: 5 });
  });

  it.each([-5.5, 0, 7])("preserves a custom annual return of %s", rate => {
    expect(readQuickPlan(new URLSearchParams("monthly=8000&years=5&annual_return_pct=" + rate)))
      .toEqual({ monthly: 8000, years: 5, rate });
  });
  it.each(["", "monthly=999&years=1", "monthly=8000&years=21", "monthly=abc&years=5",
    "monthly=1000.5&years=5", "monthly=5000001&years=10"])("rejects invalid inputs %s", query => {
    expect(readQuickPlan(new URLSearchParams(query))).toBeNull();
  });
});
