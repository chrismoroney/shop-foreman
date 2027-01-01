import { describe, expect, it } from "vitest";
import { CheckResult } from "@/domain/schema";

const common = {
  id: "mount_load",
  label: "Load per mount",
  formula: "R <= rating",
  inputs: [{ name: "R", value: 62, unit: "lb" }],
  assumptions: [],
};
const pass = {
  ...common,
  status: "pass",
  actual: 62,
  limit: 100,
  unit: "lb",
  information: [],
};
const fail = { ...pass, status: "fail", limit: 50, suggestion: "Add a rod on another stud." };
const unknown = { ...common, status: "cannot_verify", missing: ["hardware load rating"] };

const ok = (value: unknown) => CheckResult.safeParse(value).success;

describe("CheckResult", () => {
  it("accepts each of the three outcomes", () => {
    expect([pass, fail, unknown].map(ok)).toEqual([true, true, true]);
  });

  it("rejects a status that contradicts its own numbers", () => {
    expect(ok({ ...pass, limit: 50 })).toBe(false);
    expect(ok({ ...fail, limit: 100 })).toBe(false);
  });

  it("counts exactly at the limit as a pass", () => {
    expect(ok({ ...pass, actual: 100 })).toBe(true);
  });

  it("requires cannot_verify to say what is missing", () => {
    expect(ok({ ...unknown, missing: [] })).toBe(false);
  });

  it("does not let cannot_verify carry numbers that look like a result", () => {
    expect(ok({ ...unknown, actual: 62, limit: 100, unit: "lb" })).toBe(false);
  });

  it("requires a failure to suggest a direction", () => {
    const { suggestion: _omitted, ...withoutSuggestion } = fail;
    expect(ok(withoutSuggestion)).toBe(false);
  });
});
