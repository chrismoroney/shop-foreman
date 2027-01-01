import { describe, expect, it } from "vitest";
import { Hardware } from "@/domain/schema";

const unrated = {
  id: "example-rod",
  name: "Example rod",
  manufacturer: null,
  loadRatingLb: null,
  ratingBasis: null,
  rodsPerBracket: null,
  ratedDepthIn: null,
  ratedMomentLbIn: null,
  ratedMomentBasis: null,
  rodDiameterIn: null,
  rodLengthInsideShelfIn: null,
};

const ok = (loadRatingLb: unknown) => Hardware.safeParse({ ...unrated, loadRatingLb }).success;

describe("Hardware", () => {
  it("allows a bracket whose ratings are all unknown", () => {
    expect(ok(null)).toBe(true);
  });

  it("requires an unknown rated moment basis to be stated, not left out", () => {
    const { ratedMomentBasis: _omitted, ...rest } = unrated;
    expect(Hardware.safeParse(rest).success).toBe(false);
    expect(Hardware.safeParse({ ...unrated, ratedMomentBasis: "per_pair" }).success).toBe(true);
    expect(Hardware.safeParse({ ...unrated, ratedMomentBasis: "per_shelf" }).success).toBe(false);
  });

  it("rejects the old, ambiguous rod length", () => {
    expect(Hardware.safeParse({ ...unrated, rodLengthIn: null }).success).toBe(false);
  });

  it("rejects a rating with no source", () => {
    expect(ok(100)).toBe(false);
    expect(ok({ value: 100 })).toBe(false);
  });

  it("accepts a rating read by the user or published by the maker", () => {
    expect(ok({ value: 100, source: { kind: "user", note: "printed on the box" } })).toBe(true);
    const published = {
      kind: "published",
      title: "Spec sheet",
      url: "https://example.com/spec.pdf",
      locator: "page 1",
    };
    expect(ok({ value: 100, source: published })).toBe(true);
    expect(ok({ value: 100, source: { ...published, url: "not a url" } })).toBe(false);
  });
});
