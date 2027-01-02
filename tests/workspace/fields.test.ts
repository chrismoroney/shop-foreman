import { describe, expect, it } from "vitest";
import { emptyDraft, type DraftBrief } from "@/domain/intake";
import {
  clearedByEdit,
  describeReply,
  readText,
  sourceWords,
  textFor,
  valueWords,
  type TextField,
} from "@/workspace/fields";

const answered = <T>(value: T, quote: string | null = null) => ({
  status: "answered" as const,
  value,
  quote,
});

describe("readText", () => {
  it.each<[TextField, string, unknown]>([
    ["lengthIn", "48", 48],
    ["lengthIn", " 4 ft ", 48],
    ["lengthIn", "4 ft 6 in", 54],
    ["depthIn", "11 1/4", 11.25],
    ["depthIn", '11.25"', 11.25],
    ["firstStudIn", "0", 0],
    ["studPositionsIn", "8,24,40", [8, 24, 40]],
    ["studPositionsIn", "40; 8, 24, 24", [8, 24, 40]],
    ["studPositionsIn", "8, 24 and 40 in", [8, 24, 40]],
    ["studPositionsIn", "1 ft, 2 ft, 3 ft", [12, 24, 36]],
    ["loadRatingLb", "1,000 lb", 1000],
    ["ratedMomentLbIn", "360", 360],
    ["ratedMomentLbIn", "30 lb-ft", 360],
    ["rodsPerBracket", "2", 2],
    ["budgetUsd", "$80.50", 80.5],
    ["hardwareName", " Brand X ", "Brand X"],
    ["load", "160 pounds", { totalLb: 160, distribution: "uniform", basis: "user_stated" }],
  ])("reads %s from %o", (field, text, value) => {
    expect(readText(field, text)).toEqual({ answer: answered(value), error: null });
  });

  it.each<[TextField, string]>([
    ["lengthIn", "long"],
    ["lengthIn", "0"],
    ["lengthIn", "-5"],
    ["lengthIn", "48 cm"],
    ["lengthIn", "48 lb"],
    ["lengthIn", "40 to 50"],
    ["lengthIn", "48 or so"],
    ["lengthIn", "about 48"],
    ["lengthIn", "48, 60"],
    ["lengthIn", "1e3"],
    ["load", "0"],
    ["load", "heavy"],
    ["studPositionsIn", "8, ?, 40"],
    ["studPositionsIn", "8 24 40"],
    ["studPositionsIn", "1, 2 and 3 ft"],
    ["rodsPerBracket", "1.5"],
    ["hardwareName", "x".repeat(81)],
  ])("turns down %s from %o, and leaves it unanswered", (field, text) => {
    const { answer, error } = readText(field, text);
    expect(answer).toEqual({ status: "unanswered", conflict: null });
    expect(error).toMatch(/^Enter /);
  });

  it("writes the unit out in an error", () => {
    expect(readText("depthIn", "deep").error).toMatch(/^Enter one number in inches that/);
    expect(readText("ratedMomentLbIn", "0").error).toMatch(/in lb-in that/);
  });

  it("treats an empty box as unanswered, without an error", () => {
    expect(readText("lengthIn", "  ")).toEqual({ answer: emptyDraft.lengthIn, error: null });
  });

  it("reads back what it shows", () => {
    const draft: DraftBrief = {
      ...emptyDraft,
      depthIn: answered(11.25),
      studPositionsIn: answered([8, 24.5, 40]),
      ratedMomentLbIn: answered(360),
    };
    for (const field of ["depthIn", "studPositionsIn", "ratedMomentLbIn"] as const) {
      expect(readText(field, textFor(draft, field)).answer).toEqual(draft[field]);
    }
  });
});

describe("words about answers", () => {
  const draft: DraftBrief = {
    ...emptyDraft,
    lengthIn: answered(48, "4 ft"),
    depthIn: answered(11.25),
    load: answered({
      totalLb: 100,
      distribution: "uniform" as const,
      basis: "reference_confirmed" as const,
    }),
    loadRatingLb: { status: "unanswered", conflict: ["50 lb", "100 lb"] },
    ratingBasis: answered("per_pair" as const),
    tools: answered([]),
    budgetUsd: { status: "unknown" },
  };
  const source = (field: Parameters<typeof sourceWords>[1], asked = true, demo = false) =>
    sourceWords(draft, field, { asked, demo });

  it("says where each answer came from", () => {
    expect(source("lengthIn")).toBe("You wrote: “4 ft”");
    expect(source("lengthIn", false, true)).toBe("From the demo's example message: “4 ft”");
    expect(source("depthIn")).toBe("You entered this in the form.");
    expect(source("load")).toBe("You chose this from a typical range with a source.");
    expect(source("loadRatingLb")).toBe("Your answers don't agree: 50 lb / 100 lb.");
    expect(source("budgetUsd")).toBe("You don't know.");
    expect(source("studPositionsIn")).toBe("Not answered yet.");
    expect(source("rodsPerBracket", false)).toBe("Blank, and not asked for yet.");
  });

  it("writes values with their units", () => {
    expect(valueWords(draft, "depthIn")).toBe("11.25 in");
    expect(valueWords(draft, "load")).toBe("100 lb");
    expect(valueWords(draft, "ratingBasis")).toBe("a pair of brackets");
    expect(valueWords(draft, "tools")).toBe("none");
    expect(valueWords(draft, "budgetUsd")).toBeNull();
  });

  it("reports what a message changed and what wasn't used", () => {
    const after: DraftBrief = { ...draft, studSpacingIn: answered(16, "16 in") };
    const rejected = [
      { field: "load" as const, quote: "heavy books", reason: "number_not_in_quote" as const },
    ];
    expect(describeReply(draft, after, rejected)).toEqual([
      "Stud spacing: 16 in.",
      "I didn't use “heavy books” for total load. There is no number there that fits.",
    ]);
    expect(describeReply(draft, draft, [])).toEqual([expect.stringMatching(/didn't find/)]);
  });

  it("names what an edit cleared besides the field itself", () => {
    expect(clearedByEdit(draft, { ...draft, load: emptyDraft.load }, "lengthIn")).toMatch(
      /“Shelf length” also cleared: total load\./,
    );
    expect(clearedByEdit(draft, { ...draft, load: emptyDraft.load }, "load")).toBeNull();
  });
});
