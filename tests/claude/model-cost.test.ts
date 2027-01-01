import { expect, it } from "vitest";
import { costCeilingUsd, totalCostUsd, usageCostUsd } from "@/agent/model-cost";
import { modelPrices } from "@/data";

const usage = { inputTokens: 50_000, outputTokens: 15_000 };

it("matches the worked example on the pricing page", () => {
  // 50,000 x $4 / 1,000,000 = $0.20, and 15,000 x $20 / 1,000,000 = $0.30.
  expect(usageCostUsd("claude-opus-5-6", usage)).toBeCloseTo(0.5, 10);
});

it("gives an unknown cost, not zero, for an unknown model or unknown usage", () => {
  const none = { inputTokens: 0, outputTokens: 0 };
  expect(usageCostUsd("some-other-model", none)).toBeNull();
  expect(usageCostUsd("toString", none)).toBeNull();
  expect(usageCostUsd("claude-opus-5-6", null)).toBeNull();
  expect(costCeilingUsd("some-other-model", 1)).toBeNull();
});

it("doesn't give a partial total", () => {
  const known = { model: "claude-opus-5-6", usage };
  expect(totalCostUsd([known, known])).toBeCloseTo(1, 10);
  expect(totalCostUsd([known, { ...known, usage: null }])).toBeNull();
  expect(totalCostUsd([known, { ...known, model: "other" }])).toBeNull();
  expect(totalCostUsd([])).toBe(0);
});

it("works out a ceiling from the limits on each call", () => {
  // Per call: 42,000 x $4 + 16,000 x $20, per million = $0.168 + $0.32 = $0.488.
  expect(costCeilingUsd("claude-opus-5-6", 5)).toBeCloseTo(2.44, 10);
});

it("has a source and a date for every price, and each model once", () => {
  const models = modelPrices.map(({ model }) => model);
  expect(new Set(models).size).toBe(models.length);
  for (const { source, checkedOn } of modelPrices) {
    expect(source.url).toMatch(/^https:/);
    expect(checkedOn).toMatch(/^\d{4}-\d\d-\d\d$/);
  }
});
