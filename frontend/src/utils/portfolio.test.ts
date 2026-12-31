import { describe, expect, it } from "vitest";
import { adjustWeight, equalWeights } from "./portfolio";

describe("portfolio weights", () => {
  it("allocates the entire budget, including rounding remainders", () => {
    expect(equalWeights(["a"])).toEqual({a: 100});
    expect(equalWeights(["a","b","c"])).toEqual({a: 34, b: 33, c: 33});
  });
  it("proportionally redistributes the remaining allocation", () => {
    expect(adjustWeight({a: 40, b: 40, c: 20}, "a", 70)).toEqual({a: 70, b: 20, c: 10});
  });
  it("keeps all funds invested when editing extreme allocations", () => {
    let weights = {a: 1, b: 97, c: 1, d: 1};
    for (const key of ["a","b","c","d"]) {
      for (const value of [97,1,73,13,92]) {
        weights = { ...weights, ...adjustWeight(weights, key, value) };
        expect(Math.min(...Object.values(weights))).toBeGreaterThanOrEqual(1);
        expect(Object.values(weights).reduce((a,b) => a+b)).toBe(100);
      }
    }
  });
});
