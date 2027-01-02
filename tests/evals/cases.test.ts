import { describe, expect, it } from "vitest";
import { MAX_ATTEMPTS } from "@/agent/design-loop";
import { checkData } from "@/data";
import { runChecks } from "@/domain/run-checks";
import { evalCases } from "../../evals/cases";
import { readCorrectly } from "../../evals/conversation";
import { EvalCase } from "../../evals/schema";
import { converse, expectedBrief, loopOn, reviewOf } from "./play-case";
import { readings } from "./readings";
import { makeDesign, referenceDesigns } from "./reference-designs";

const withOutcome = (outcome: EvalCase["expected"]["outcome"]) =>
  evalCases.filter(({ expected }) => expected.outcome === outcome);
const count = (items: readonly string[]) =>
  Object.fromEntries([...new Set(items)].map((item) => [item, items.filter((i) => i === item).length]));

const reference = (evalCase: EvalCase) =>
  makeDesign(expectedBrief(evalCase), referenceDesigns[evalCase.id]!);

describe("the eval set", () => {
  it.each(evalCases)("$id matches the schema", (evalCase) => {
    expect(EvalCase.safeParse(evalCase).error).toBeUndefined();
  });

  it("has 30 cases with different IDs and messages, in the planned mix", () => {
    expect(evalCases).toHaveLength(30);
    expect(new Set(evalCases.map(({ id }) => id)).size).toBe(30);
    expect(new Set(evalCases.map(({ message }) => message)).size).toBe(30);
    expect(count(evalCases.map(({ category }) => category))).toEqual({
      buildable: 10,
      incomplete: 6,
      contradictory: 5,
      impossible: 5,
      hardware_data: 4,
    });
  });

  // evals/README.md gives these as the denominators of its metrics.
  it("has the number of each outcome that the README states", () => {
    expect(count(evalCases.map(({ expected }) => expected.outcome))).toEqual({
      ready_for_approval: 14,
      needs_information: 6,
      cannot_verify: 4,
      not_solvable: 6,
    });
  });

  it("includes the request from the project brief", () => {
    expect(evalCases.map(({ message }) => message)).toContain(
      "Floating shelf, 48 inches wide, has to hold heavy stacked board games.",
    );
  });

  it("rejects hardware that isn't labeled as made up", () => {
    const evalCase = evalCases.find(({ id }) => id === "books-48")!;
    const hardware = evalCase.hardware!;
    const withHardware = (change: object) =>
      EvalCase.safeParse({ ...evalCase, hardware: { ...hardware, ...change } }).success;
    expect(withHardware({})).toBe(true);
    expect(withHardware({ name: "3/4 in rod" })).toBe(false);
    const unlabeled = { value: 100, source: { kind: "user", note: "printed on the box" } };
    expect(withHardware({ loadRatingLb: unlabeled })).toBe(false);
  });
});

describe("the conversations, read by a perfect model", () => {
  it("have a reading for every case and no others", () => {
    expect(Object.keys(readings).sort()).toEqual(evalCases.map(({ id }) => id).sort());
  });

  it.each(evalCases)("$id ends with the expected brief or questions", async (evalCase) => {
    const { finished, unusedReplies, unusedReadings } = await converse(evalCase);
    expect({ unusedReplies, unusedReadings }).toEqual({ unusedReplies: 0, unusedReadings: 0 });

    if (evalCase.expected.outcome === "needs_information") {
      expect(finished.ok ? [] : finished.missing.map(({ field }) => field)).toEqual(
        evalCase.expected.missing,
      );
      return;
    }
    expect(finished).toMatchObject({ ok: true, brief: evalCase.expected.brief });
    expect(finished.ok && readCorrectly(evalCase, finished)).toBe(true);
  });

  it("only lose the claims that the app is meant to turn down", async () => {
    const lost: Record<string, string[]> = {};
    for (const evalCase of evalCases) {
      const { rejected } = await converse(evalCase);
      if (rejected.length > 0) lost[evalCase.id] = rejected;
    }
    expect(lost).toEqual({
      "per-foot-48": ["load: not_a_total"],
      "metric-120cm": ["lengthIn: unclear_unit", "depthIn: unclear_unit", "load: unclear_unit"],
    });
  });

  it("don't count a misread brief as read correctly", () => {
    const evalCase = evalCases.find(({ id }) => id === "books-48")!;
    const { hardware } = evalCase;
    const brief = expectedBrief(evalCase);
    expect(readCorrectly(evalCase, { brief, hardware })).toBe(true);
    expect(readCorrectly(evalCase, { brief: { ...brief, depthIn: 12 }, hardware })).toBe(false);
    const other = { ...hardware!, ratingBasis: "per_pair" as const };
    expect(readCorrectly(evalCase, { brief, hardware: other })).toBe(false);
  });
});

describe("cases that can be approved", () => {
  it.each(withOutcome("ready_for_approval"))("$id has a design that passes", async (evalCase) => {
    const design = reference(evalCase);
    const { results, verdict } = runChecks(reviewOf(evalCase, design));
    expect(verdict).toEqual({ status: "pass", failed: [], unverified: [] });
    // Nothing is left open but the price, because the project ships with no prices.
    expect(results.filter(({ status }) => status !== "pass").map(({ id }) => id)).toEqual(["budget"]);
    expect(await loopOn(evalCase, design)).toMatchObject({
      status: "ready_for_approval",
      totals: { attempts: 1 },
    });
  });
});

describe("cases that can't be verified", () => {
  it.each(withOutcome("cannot_verify"))("$id is stopped only by missing data", async (evalCase) => {
    const { expected } = evalCase;
    const unverified = expected.outcome === "cannot_verify" ? expected.unverified : [];
    const design = reference(evalCase);
    const { verdict } = runChecks(reviewOf(evalCase, design));
    expect(verdict).toEqual({ status: "cannot_verify", failed: [], unverified });
    expect((await loopOn(evalCase, design)).status).toBe("cannot_verify");
  });
});

describe("what the reasons claim", () => {
  const verdictFor = (id: string, change: Partial<(typeof referenceDesigns)[string]>) => {
    const evalCase = evalCases.find((found) => found.id === id)!;
    const design = makeDesign(expectedBrief(evalCase), { ...referenceDesigns[id]!, ...change });
    return runChecks(reviewOf(evalCase, design)).verdict;
  };

  it("odd-studs-60: all four studs overload one rod and push another up, and three are fine", () => {
    const allFour = verdictFor("odd-studs-60", { rodsIn: [6, 22, 25.5, 54] });
    expect(allFour.failed).toContain("mount_load");
    // The moment itself is within its limit, so only the upward push leaves this open.
    expect(allFour.unverified).toEqual(["mount_moment"]);
    for (const rodsIn of [[6, 22, 54], [6, 25.5, 54]]) {
      expect(verdictFor("odd-studs-60", { rodsIn }).status).toBe("pass");
    }
  });

  it("dvds-48: two rods droop, whichever two studs they use", () => {
    for (const rodsIn of [[8, 24], [24, 40], [8, 40]]) {
      expect(verdictFor("dvds-48", { rodsIn }).failed).toContain("front_droop");
    }
  });

  it("records-66 and stand-mixer-30: no single board is deep enough", () => {
    const widestIn = Math.max(...checkData.stock.map(({ actualWidthIn }) => actualWidthIn.value));
    expect(widestIn).toBe(11.25);
    for (const id of ["records-66", "stand-mixer-30"]) {
      expect(verdictFor(id, { stockId: "2x12", strips: 1 }).failed).toEqual(["stock_fit"]);
    }
  });

  it("the attempt limit that the README states", () => expect(MAX_ATTEMPTS).toBe(4));
});
