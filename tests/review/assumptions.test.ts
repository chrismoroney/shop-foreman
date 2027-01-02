import { describe, expect, it } from "vitest";
import { structuralConstants } from "@/data";
import { workedExample } from "@/demo/worked-example";
import { runChecks } from "@/domain/run-checks";
import { CheckResult } from "@/domain/schema";
import { listAssumptions } from "@/review/assumptions";

const example = workedExample(0.75);
const judgmentNotes = Object.values(structuralConstants).flatMap((constant) =>
  constant.basis === "project_judgment" ? [constant.note] : [],
);

describe("listAssumptions", () => {
  it.each([
    ["when everything is known", example],
    ["when the hardware isn't known", { ...example, hardware: [] }],
  ])("names every judgment call and nothing else as one, %s", (_case, input) => {
    const { judgmentCalls, others } = listAssumptions(runChecks(input).results);
    expect(judgmentCalls.map(({ text }) => text).sort()).toEqual([...judgmentNotes].sort());
    expect(others.filter(({ text }) => judgmentNotes.includes(text))).toEqual([]);
  });

  it("lists each assumption once, with the checks that use it", () => {
    const { results } = runChecks(example);
    const { judgmentCalls, others } = listAssumptions(results);
    const texts = [...judgmentCalls, ...others].map(({ text }) => text);
    expect(new Set(texts).size).toBe(texts.length);
    expect(new Set(texts)).toEqual(new Set(results.flatMap(({ assumptions }) => assumptions)));
    expect(judgmentCalls.find(({ text }) => text.includes("0.01 in"))?.checks).toEqual([
      "Design matches your request",
      "Parts make up the slab",
    ]);
  });
});

describe("the source of each input", () => {
  /** Numbers from the design, and ones that a check worked out. Everything else needs a source. */
  const ownOrCalculated =
    /^(Slab (length|depth|thickness|self-weight)|(Length|Width|Thickness|Quantity) of |Quantity, |Position of |Number of rods|Parts to cut|Line load|Moment|Longest (span|overhang)|Overhang|Span|End |Largest support|Governing|Continuous-beam|Tributary|Worst load|Rods (sharing|using)|Rating per rod|Rated moment per rod|Wood past)/;

  it.each([0.5, 0.75])("is there unless it is the design's or calculated, %d in rod", (diameterIn) => {
    const input = workedExample(diameterIn);
    const { results } = runChecks({ ...input, brief: { ...input.brief, budgetUsd: 100 } });
    const unsourced = results.flatMap(({ inputs }) =>
      inputs.filter(({ source }) => !source).map(({ name }) => name),
    );
    expect(unsourced.filter((name) => !ownOrCalculated.test(name))).toEqual([]);
    for (const result of results) expect(CheckResult.safeParse(result).success).toBe(true);
  });

  it("is the one in the data file or the brief", () => {
    const { results } = runChecks(example);
    const source = (id: string, name: string) =>
      results.find((result) => result.id === id)?.inputs.find((input) => input.name.startsWith(name))
        ?.source;
    expect(source("sag", "Modulus of elasticity")).toMatchObject({
      kind: "published",
      locator: expect.stringContaining("Table 5-3b, Yellow-poplar"),
    });
    expect(source("sag", "User load")).toEqual({ kind: "user", note: "From your brief" });
    expect(source("sag", "Water density")).toMatchObject({ kind: "plan" });
    expect(source("mount_load", "Load rating")).toMatchObject({ note: expect.stringMatching(/MADE UP/) });
    expect(source("wood_bending", "Safety factor")).toMatchObject({ kind: "project_judgment" });
    expect(source("stock_fit", "Saw kerf")).toMatchObject({ kind: "assumption" });
    expect(source("stock_fit", "Actual width")).toMatchObject({ kind: "published" });
  });
});
