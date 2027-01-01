import { describe, expect, it } from "vitest";
import { readQuantities } from "@/agent/quantities";

/** Each number as [value, dimension], or its problem. */
const read = (message: string) =>
  readQuantities(message).map(({ value, dimension, problem }) => problem ?? [value, dimension]);

describe("readQuantities", () => {
  it.each([
    ["48 in", 48],
    ['48"', 48],
    ["48-inch", 48],
    ["4 ft", 4 * 12],
    ["4ft", 4 * 12],
    ["4'", 4 * 12],
    ["four feet", 4 * 12],
    ["2 yards", 2 * 36],
    ["4 ft 6 in", 4 * 12 + 6],
    ["4'6\"", 4 * 12 + 6],
    ["4 feet and 6 inches", 4 * 12 + 6],
    ["3 and a half feet", 3.5 * 12],
    ["11 1/4 in", 11.25],
    ["11-1/4 in", 11.25],
    ["11¼ in", 11.25],
    ["1/2 inch", 0.5],
    [".75 in", 0.75],
    ["forty-eight inches", 48],
  ])("reads %s as a length", (message, inches) => {
    expect(read(message)).toEqual([[inches, "length"]]);
  });

  it.each([
    ["160 lb", 160, "weight"],
    ["1,200 pounds", 1200, "weight"],
    ["100 lb in total", 100, "weight"],
    ["346 lb-in", 346, "moment"],
    ["346 in-lbs", 346, "moment"],
    ["30 ft-lb", 30 * 12, "moment"],
    ["30 lb-ft", 30 * 12, "moment"],
    ["$120", 120, "money"],
    ["120 dollars", 120, "money"],
    ["48 long", 48, "bare"],
  ])("reads %s", (message, value, dimension) => {
    expect(read(message)).toEqual([[value, dimension]]);
  });

  it("applies a unit to the numbers listed before it", () => {
    expect(read("8, 24 and 40 in")).toEqual([[8, "length"], [24, "length"], [40, "length"]]);
    expect(read("4 x 1 ft")).toEqual([[48, "length"], [12, "length"]]);
    expect(read("4'x10\"")).toEqual([[48, "length"], [10, "length"]]);
    expect(read("48x12 in")).toEqual([[48, "length"], [12, "length"]]);
  });

  it.each(["120 cm", "1200mm", "200 books", "50 kg", "2k", "$2k", "€120", "5%", "-48 in", "2 hundred", "one hundred and sixty pounds", "1/0 in"])(
    "doesn't guess at %s",
    (message) => {
      expect(read(message)).toEqual(["unclear_unit"]);
    },
  );

  it.each(["100 to 150 lb", "100-150 lb", "48 or 60 in", "between 100 and 150 lb", "$100-$150"])(
    "marks both ends of %s",
    (message) => {
      expect(read(message)).toEqual(["range", "range"]);
    },
  );

  it("doesn't guess the second unit of '4 ft 6' or '4 ft x 1'", () => {
    expect(read("4 ft 6")).toEqual(["unclear_unit", "unclear_unit"]);
    expect(read("4 ft x 1")).toEqual([[48, "length"], "unclear_unit"]);
  });
});
