import { expect, it } from "vitest";
import { describeCloseness } from "@/review/closeness";

it.each([
  [0, 0, "None allowed, and there are none."],
  [2, 0, "None are allowed."],
  [0, 10, "Uses 0% of the limit."],
  [0.01, 10, "Uses less than 1% of the limit."],
  [4.12, 10, "Uses 41% of the limit."],
  // Rounding would make these look like an exact fit.
  [9.9999, 10, "Uses more than 99% of the limit, so it only just passes."],
  [10, 10, "Exactly at the limit."],
  [10.0001, 10, "Less than 1% over the limit."],
  [15, 10, "50% over the limit."],
  [123.4, 10, "12.3 times the limit."],
])("%d against a limit of %d", (actual, limit, words) => {
  expect(describeCloseness({ actual, limit })).toBe(words);
});
