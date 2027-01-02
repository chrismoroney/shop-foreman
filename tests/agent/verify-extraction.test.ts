import { describe, expect, it } from "vitest";
import type { BriefExtraction } from "@/agent/brief-extraction";
import { verifyExtraction } from "@/agent/verify-extraction";
import type { DraftField } from "@/domain/intake";
import { extraction } from "../support/extraction";

const verify = (message: string, claims: Partial<BriefExtraction>, asked: DraftField | null = null) =>
  verifyExtraction(message, extraction(claims), asked);

/** The reason a single claim was rejected. Fails if any part of it got through. */
function rejection(message: string, claims: Partial<BriefExtraction>, asked?: DraftField) {
  const { answers, rejected } = verify(message, claims, asked);
  expect(answers).toEqual({});
  expect(rejected).toHaveLength(1);
  return rejected[0]?.reason;
}

describe("numbers the user gave", () => {
  it("accepts a number, or a plain conversion of it", () => {
    const { answers, rejected } = verify("A 4 ft shelf, 11 1/4 in deep, for 160 lb, under $120", {
      lengthIn: [{ value: 48, quote: "4 ft" }],
      depthIn: [{ value: 11.25, quote: "11 1/4 in deep" }],
      loadLb: [{ value: 160, quote: "160 lb" }],
      budgetUsd: [{ value: 120, quote: "$120" }],
    });
    expect(rejected).toEqual([]);
    expect(answers.lengthIn?.values).toEqual([{ value: 48, quote: "4 ft" }]);
    expect(answers.depthIn?.values[0]?.value).toBe(11.25);
    expect(answers.load?.values[0]?.value).toEqual({
      totalLb: 160,
      distribution: "uniform",
      basis: "user_stated",
    });
    expect(answers.budgetUsd?.values[0]?.value).toBe(120);
  });

  it("accepts a bare number in reply to a question", () => {
    expect(verify("48", { lengthIn: [{ value: 48, quote: "48" }] }).answers.lengthIn).toBeDefined();
  });

  it("collects stud positions in one list", () => {
    const quote = "8, 24 and 40 in";
    const { answers } = verify(`Studs at ${quote}`, {
      studPositionsIn: [8, 24, 40].map((value) => ({ value, quote })),
    });
    expect(answers.studPositionsIn?.values).toEqual([{ value: [8, 24, 40], quote }]);
  });

  it("drops a stud list if any position in it is invented", () => {
    const { answers, rejected } = verify("Studs at 8 and 24 in", {
      studPositionsIn: [
        { value: 8, quote: "8" },
        { value: 24, quote: "24 in" },
        { value: 40, quote: "24 in" },
      ],
    });
    expect(answers).toEqual({});
    expect(rejected.map(({ reason }) => reason)).toEqual([
      "incomplete_list",
      "incomplete_list",
      "number_not_in_quote",
    ]);
  });
});

describe("invented numbers", () => {
  it.each([
    ["a load from a vague description", "It's for heavy board games", "heavy board games", "number_not_in_quote"],
    ["a quote the user never wrote", "It's for heavy board games", "200 lb of board games", "quote_not_in_message"],
    ["a load from a count of things", "It's for 200 books", "200 books", "unclear_unit"],
    ["a different number", "It should hold 160 lb", "160 lb", "number_not_in_quote"],
    ["a length used as a load", "It is 200 in long", "200 in", "number_not_in_quote"],
    ["part of a longer number", "It should hold 1200 lb", "200 lb", "number_not_in_quote"],
    ["kilograms", "It should hold 200 kg", "200", "unclear_unit"],
    ["a weight per foot", "It should hold 200 lb per foot", "200 lb", "not_a_total"],
    ["a weight for each item", "Boxes, 200 lb each", "200 lb", "not_a_total"],
    ["the weight of one of several items", "4 boxes of 200 lb", "200 lb", "not_a_total"],
    ["one end of a range", "From 200 to 300 lb", "200", "range"],
    ["a lower limit", "It should hold at least 200 lb", "200 lb", "open_ended"],
    ["a quote with several numbers", "200 lb, or maybe 250 lb", "200 lb, or maybe 250 lb", "several_numbers"],
    ["words that mean two things", "200 lb per foot, no, 200 lb", "200 lb", "not_a_total"],
  ])("rejects %s", (_name, message, quote, reason) => {
    expect(rejection(message, { loadLb: [{ value: 200, quote }] })).toBe(reason);
  });

  it("rejects a rating the user didn't give", () => {
    const message = "I'll use Acme 12 in brackets";
    expect(rejection(message, { loadRatingLb: [{ value: 100, quote: "Acme 12 in brackets" }] })).toBe(
      "number_not_in_quote",
    );
    expect(rejection(message, { loadRatingLb: [{ value: 100, quote: "rated for 100 lb" }] })).toBe(
      "quote_not_in_message",
    );
  });

  it("reads the unit from the message, even if the quote leaves it out", () => {
    expect(rejection("It is 48 ft long", { lengthIn: [{ value: 48, quote: "48" }] })).toBe(
      "number_not_in_quote",
    );
  });

  it("rejects a length of zero", () => {
    expect(rejection("0 in", { lengthIn: [{ value: 0, quote: "0 in" }] })).toBe("not_usable");
  });

  it("needs a unit for a rated moment", () => {
    expect(rejection("The moment is 300", { ratedMomentLbIn: [{ value: 300, quote: "300" }] })).toBe(
      "number_not_in_quote",
    );
  });

  it("doesn't take a number of brackets for a number of rods", () => {
    const claim = (quote: string) => ({ rodsPerBracket: [{ value: 2, quote }] });
    expect(rejection("I have 2 brackets", claim("2"))).toBe("unclear_unit");
    expect(rejection("I'd like 2 by the door", claim("2"))).toBe("words_do_not_match");
    for (const message of ["Each has two rods", "a two-rod bracket", "two per bracket", "2"]) {
      const quote = message === "2" ? "2" : "two";
      expect(verify(message, claim(quote)).answers.rodsPerBracket?.values[0]?.value).toBe(2);
    }
  });

  it("only takes a rod length that is said to be inside the shelf", () => {
    const claims = { rodLengthInsideShelfIn: [{ value: 6, quote: "6 in" }] };
    expect(rejection("The rods are 6 in long", claims)).toBe("words_do_not_match");
    expect(verify("6 in of rod goes into the shelf", claims).rejected).toEqual([]);
    expect(verify("6 in", claims).rejected).toEqual([]);
  });
});

describe("words", () => {
  it("accepts a rating basis only if the user said it", () => {
    const basis = (value: "per_rod" | "per_bracket" | "per_pair", quote: string) => ({
      ratingBasis: [{ value, quote }],
    });
    expect(verify("100 lb per rod", basis("per_rod", "per rod")).rejected).toEqual([]);
    expect(verify("bracket", basis("per_bracket", "bracket")).rejected).toEqual([]);
    expect(rejection("100 lb each", basis("per_rod", "each"))).toBe("words_do_not_match");
    expect(rejection("100 lb per pair", basis("per_rod", "per pair"))).toBe("words_do_not_match");
    expect(rejection("100 lb per bracket pair", basis("per_bracket", "per bracket"))).toBe(
      "words_do_not_match",
    );
  });

  it("accepts a tool only if the user says they have it", () => {
    const clamps = { tools: [{ value: "clamps" as const, quote: "clamps" }] };
    expect(verify("I have a drill and clamps", clamps).answers.tools?.values[0]?.value).toEqual(["clamps"]);
    expect(verify("No table saw, but I have clamps", clamps).rejected).toEqual([]);
    expect(rejection("I have a drill but no clamps", clamps)).toBe("words_do_not_match");
    expect(rejection("I don't have any clamps", clamps)).toBe("words_do_not_match");
    expect(verify("I have no tools", { noTools: [{ quote: "no tools" }] }).answers.tools?.values).toEqual([
      { value: [], quote: "no tools" },
    ]);
  });

  it("takes the hardware's name only from the message", () => {
    expect(verify("Acme hidden rods", { hardwareName: [{ quote: "Acme hidden rods" }] }).rejected).toEqual([]);
    expect(rejection("some hidden rods", { hardwareName: [{ quote: "Acme hidden rods" }] })).toBe(
      "quote_not_in_message",
    );
  });
});

describe("don't know", () => {
  const unknown = (field: DraftField, quote: string) => ({ unknown: [{ field, quote }] });

  it("counts for the field that was asked about, or the one it names", () => {
    const plain = verify("I don't know", unknown("budgetUsd", "I don't know"), "budgetUsd");
    expect(plain.answers.budgetUsd).toEqual({ values: [], unknown: true });
    const quote = "not sure where the studs are";
    expect(verify(quote, unknown("studPositionsIn", quote)).answers.studPositionsIn?.unknown).toBe(true);
  });

  it("can't be used by the model to skip other questions", () => {
    expect(rejection("I don't know", unknown("hardwareName", "I don't know"), "budgetUsd")).toBe(
      "words_do_not_match",
    );
    expect(rejection("A nice shelf", unknown("budgetUsd", "A nice shelf"), "budgetUsd")).toBe(
      "words_do_not_match",
    );
    expect(rejection("A nice shelf", unknown("budgetUsd", "I don't know"), "budgetUsd")).toBe(
      "quote_not_in_message",
    );
  });
});
