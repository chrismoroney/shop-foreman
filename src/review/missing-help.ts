import type { DraftField } from "@/domain/intake";
import { missingFromDesign } from "@/domain/missing-data";
import type { ReviewInput } from "@/domain/run-checks";
import type { CheckResult } from "@/domain/schema";

/** One thing a check couldn't do without, and what the user can do about it. */
export interface MissingItem {
  what: string;
  how: string;
  /** Where it goes in the brief. Null if it doesn't go there. */
  field: DraftField | null;
}

const packaging = "Look on the packaging or the maker's website, then enter it in the brief.";
const nameHardware = {
  field: "hardwareName",
  how: "Name your bracket or rod in the brief, then copy the maker's numbers into the fields below it.",
} as const;
const checkSizes = {
  field: null,
  how: "Check the sizes and the load in the brief. At least one is far too large or too small.",
} as const;
/** True only if the brief is what lacks it. A design can also cause these, and then it has to change. */
const aboutTheBrief: ReadonlySet<object> = new Set([nameHardware, checkSizes]);

/**
 * The checks say what is missing in words, so this goes by how the words start.
 * tests/review/missing-help.test.ts fails if a check words one of these differently.
 */
const rules: readonly (readonly [start: RegExp, help: Omit<MissingItem, "what">])[] = [
  [/^your budget$/, { field: "budgetUsd", how: "Enter a budget in the brief." }],
  [
    /^(price of |number of rods in a package )/,
    {
      field: null,
      how: "Look it up at your store and add it to src/data/prices.ts, with the day you checked it. The app comes without prices.",
    },
  ],
  [
    /^boards for every part /,
    { field: null, how: "The cost can only be added up once every part fits a standard board." },
  ],
  [
    /^stud positions/,
    {
      field: "studPositionsIn",
      how: "Find the studs, for example with a stud finder, and enter the center of each one in the brief.",
    },
  ],
  [/^the hardware you want to use$/, nameHardware],
  [/^hardware data for /, nameHardware],
  [/^dimensions and loads within a range /, checkSizes],
  [
    /^rod diameter of /,
    { field: "rodDiameterIn", how: "Measure the thickness of one rod, or look on the packaging. Then enter it in the brief." },
  ],
  [
    /^rod length inside the shelf of /,
    {
      field: "rodLengthInsideShelfIn",
      how: "Measure from where the shelf's back edge will be to the rod's tip, and enter it in the brief.",
    },
  ],
  [
    /^what the load rating of /,
    { field: "ratingBasis", how: `The maker has to say this. ${packaging}` },
  ],
  [
    /^what the rated moment of /,
    { field: "ratedMomentBasis", how: `The maker has to say this. ${packaging}` },
  ],
  [
    /^number of rods per bracket of /,
    { field: "rodsPerBracket", how: "Count the rods on one bracket and enter the number in the brief." },
  ],
  [/^shelf depth that the load rating of /, { field: "ratedDepthIn", how: packaging }],
  [
    /^load rating of .* in deep shelf \(it is rated only up to /,
    {
      field: "loadRatingLb",
      how: "Ask the maker for a rating at this depth and enter both in the brief, or choose a shallower shelf or other hardware. The app never stretches a rating to a deeper shelf.",
    },
  ],
  [/^load rating of /, { field: "loadRatingLb", how: packaging }],
  [
    /^clamps, /,
    { field: "tools", how: "If you have clamps, select them under your tools. Without them, the slab has to be a single board." },
  ],
  [
    /^a rating for upward force /,
    {
      field: null,
      how: "The brief has no place for this rating. A design with more evenly spaced rods doesn't need it.",
    },
  ],
];

const OR_MOMENT = /, or a rated moment instead$/;
const needsOtherDesign = {
  field: null,
  how: "There is nothing for you to look up. This is about the design, so it takes a different one.",
};

/** The app has no advice for it. Exported so that a test can show this never happens. */
export const NO_HELP = "The app can't say how to provide this.";

/** What is missing from each check that couldn't be verified, by check. */
export function helpWithMissing(
  review: ReviewInput,
  results: readonly CheckResult[],
): Map<CheckResult["id"], MissingItem[]> {
  const fromDesign = missingFromDesign(review, results);
  return new Map(
    results.flatMap((result) => {
      if (result.status !== "cannot_verify") return [];
      const items = result.missing.map((what): MissingItem => {
        const inDesign = fromDesign.get(result.id)?.includes(what) ?? false;
        const rule = rules.find(([start]) => start.test(what))?.[1];
        if (inDesign && (!rule || aboutTheBrief.has(rule))) return { what, ...needsOtherDesign };
        if (!rule) return { what, field: null, how: NO_HELP };
        const moment = OR_MOMENT.test(what) ? " A rated moment from the maker would do as well." : "";
        return { what, field: rule.field, how: rule.how + moment };
      });
      return [[result.id, items] as const];
    }),
  );
}
