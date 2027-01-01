import { describe, expect, it } from "vitest";
import { renderDemo } from "@/demo/render";
import { formatComparison } from "@/format";

describe("npm run demo", () => {
  const [intro = "", half = "", threeQuarter = ""] = renderDemo().split(/^=== .* ===$/m);

  it("says that the hardware is made up", () => {
    expect(intro).toContain("MADE UP");
  });

  it("prints the figures from the plan's worked example for both rods", () => {
    for (const section of [half, threeQuarter]) {
      for (const text of [
        "Slab self-weight: 13.7592 lb",
        "Design matches your request: 0 differences, limit 0 differences",
        "0.0006179 in, limit 0.02667 in",
        "0.001359 in, limit 0.02667 in",
        "27.46 psi, limit 2,525 psi",
        "11.83 psi, limit 135 psi",
        "61.54 lb",
        "346.2 lb-in",
      ]) {
        expect(section).toContain(text);
      }
    }
  });

  it("fails the thin rod as a draft and passes the thick one", () => {
    expect(half).toContain("Verdict: FAIL");
    expect(half).toContain("0.1231 in, limit 0.0625 in");
    expect(half).toContain("DRAFT Build steps");
    expect(half).toContain("Rods fit the slab's thickness: 0.5 in, limit 0.75 in");
    // Only the droop fails.
    expect(half.match(/^  FAIL /gm)).toHaveLength(1);
    expect(threeQuarter).toContain("Verdict: PASS");
    expect(threeQuarter).toContain("0.02432 in, limit 0.0625 in");
    expect(threeQuarter).toContain("Rods fit the slab's thickness: 0.75 in, limit 0.75 in");
    expect(threeQuarter).not.toContain("DRAFT");
  });
});

describe("formatComparison", () => {
  it("adds digits until a near miss is visible", () => {
    expect(formatComparison({ actual: 100.0001, limit: 100, unit: "lb" })).toEqual({
      actual: "100.0001 lb",
      limit: "100 lb",
    });
    expect(formatComparison({ actual: 2, limit: 2, unit: "" })).toEqual({ actual: "2", limit: "2" });
  });
});
