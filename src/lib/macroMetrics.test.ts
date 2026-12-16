import { describe, expect, it } from "vitest";
import { calculateRollingAverage, calculateTreasurySpread, parseSourceUrls } from "./macroMetrics";

describe("macro formula calculations", () => {
  it("calculates a four-observation moving average in date order", () => {
    const result = calculateRollingAverage([
      { date: "2026-01-22", value: 400 },
      { date: "2026-01-01", value: 100 },
      { date: "2026-01-15", value: 300 },
      { date: "2026-01-08", value: 200 },
      { date: "2026-01-29", value: 500 },
    ]);

    expect(result.map((point) => point.average)).toEqual([250, 350]);
    expect(result[0].date).toBe("2026-01-22");
  });

  it("expresses the 10-year minus 2-year Treasury spread in percentage points", () => {
    expect(calculateTreasurySpread([
      { date: "2026-01-02", twoYear: 3.75, tenYear: 4.25 },
    ])).toEqual([{ date: "2026-01-02", spread: 0.5 }]);
  });

  it("keeps only explicit HTTP(S) source links", () => {
    expect(parseSourceUrls("https://example.com/report\njavascript:alert(1),not-a-url"))
      .toEqual(["https://example.com/report"]);
  });
});