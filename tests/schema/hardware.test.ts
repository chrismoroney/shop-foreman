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
  rodDiameterIn: null,
  rodLengthIn: null,
};

const ok = (loadRatingLb: unknown) => Hardware.safeParse({ ...unrated, loadRatingLb }).success;

describe("Hardware", () => {
  it("allows a bracket whose ratings are all unknown", () => {
    expect(ok(null)).toBe(true);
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
