import { describe, expect, it } from "vitest";
import { CheckId, type CheckResult } from "@/domain/schema";
import { decideVerdict } from "@/domain/verdict";

type Entry = Pick<CheckResult, "id" | "status">;

/** Every check passing, apart from the given statuses. */
const all = (overrides: Partial<Record<CheckId, CheckResult["status"]>> = {}): Entry[] =>
  CheckId.options.map((id) => ({ id, status: overrides[id] ?? "pass" }));

describe("decideVerdict", () => {
  it("passes when every check is there once and passes", () => {
    expect(decideVerdict(all())).toEqual({ status: "pass", failed: [], unverified: [] });
  });

  it("never passes an empty list", () => {
    expect(decideVerdict([])).toEqual({
      status: "cannot_verify",
      failed: [],
      unverified: CheckId.options,
    });
  });

  it.each(CheckId.options)("doesn't pass when %s is missing", (id) => {
    const verdict = decideVerdict(all().filter((result) => result.id !== id));
    expect(verdict).toEqual({ status: "cannot_verify", failed: [], unverified: [id] });
  });

  it.each(CheckId.options)("doesn't pass when %s is there twice, even if both pass", (id) => {
    const verdict = decideVerdict([...all(), { id, status: "pass" }]);
    expect(verdict).toEqual({ status: "cannot_verify", failed: [], unverified: [id] });
  });

  it("isn't fooled by a duplicate standing in for a missing check", () => {
    const results = all().map((result): Entry =>
      result.id === "mount_load" ? { id: "sag", status: "pass" } : result,
    );
    expect(results).toHaveLength(CheckId.options.length);
    expect(decideVerdict(results).unverified).toEqual(["sag", "mount_load"]);
  });

  it.each(CheckId.options)("fails when %s fails", (id) => {
    expect(decideVerdict(all({ [id]: "fail" }))).toMatchObject({ status: "fail", failed: [id] });
  });

  it.each(CheckId.options.filter((id) => id !== "budget"))("is blocked by an unverified %s", (id) => {
    const verdict = decideVerdict(all({ [id]: "cannot_verify" }));
    expect(verdict).toEqual({ status: "cannot_verify", failed: [], unverified: [id] });
  });

  it("isn't blocked by a budget that can't be verified", () => {
    expect(decideVerdict(all({ budget: "cannot_verify" })).status).toBe("pass");
  });

  it("puts a fail ahead of everything else", () => {
    expect(decideVerdict(all({ sag: "fail", mount_load: "cannot_verify" }))).toEqual({
      status: "fail",
      failed: ["sag"],
      unverified: ["mount_load"],
    });
    expect(decideVerdict([{ id: "sag", status: "fail" }]).status).toBe("fail");
    // A failing copy isn't hidden by a passing one.
    expect(decideVerdict([...all(), { id: "sag", status: "fail" }]).status).toBe("fail");
  });
});
