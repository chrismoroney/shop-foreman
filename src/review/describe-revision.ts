import type { Revision } from "@/approval/revision";
import type { CheckResult, SourcedNumber } from "@/domain/schema";
import { basisNames } from "@/workspace/fields";
import { describeDesign } from "@/workspace/session";

const NOT_KNOWN = "not known";

const number = (sourced: SourcedNumber | null, unit: string): string =>
  sourced ? `${sourced.value} ${unit}` : NOT_KNOWN;

const perBasis = (sourced: SourcedNumber | null, unit: string, basis: keyof typeof basisNames | null) =>
  sourced
    ? `${number(sourced, unit)} for ${basis ? basisNames[basis].toLowerCase() : "an unknown number of rods"}`
    : NOT_KNOWN;

/** What a revision is, for the approval screen and the final plan. Numbers are shown in full. */
export function describeRevision(
  { brief, hardware, design }: Revision,
  results: readonly CheckResult[],
): { name: string; lines: string[] }[] {
  const { lengthIn, depthIn, thicknessIn } = design.slab;
  const { totalLb, basis } = brief.load;
  const budget = results.find(({ id }) => id === "budget");
  return [
    { name: "Revision", lines: [String(design.revision)] },
    { name: "Size", lines: [`${lengthIn} in long, ${depthIn} in deep, ${thicknessIn} in thick`] },
    { name: "Design", lines: describeDesign(design) },
    {
      name: "Hardware",
      lines: hardware
        ? [
            `${hardware.name}, ${design.mountingPoints.length} rods`,
            `Load rating: ${perBasis(hardware.loadRatingLb, "lb", hardware.ratingBasis)}`,
            `Rating is for a shelf depth of: ${number(hardware.ratedDepthIn, "in")}`,
            `Rated moment: ${perBasis(hardware.ratedMomentLbIn, "lb-in", hardware.ratedMomentBasis)}`,
            `Rods on one bracket: ${hardware.rodsPerBracket ?? NOT_KNOWN}`,
            `Rod diameter: ${number(hardware.rodDiameterIn, "in")}`,
            `Rod length inside the shelf: ${number(hardware.rodLengthInsideShelfIn, "in")}`,
          ]
        : [NOT_KNOWN],
    },
    {
      name: "Load",
      lines: [
        `${totalLb} lb in total, spread evenly`,
        basis === "user_stated"
          ? "You gave this number."
          : "This is a documented typical load that you confirmed.",
      ],
    },
    {
      name: "Studs",
      lines: [
        brief.studPositionsIn
          ? `${brief.studPositionsIn.join(", ")} in from the left end`
          : NOT_KNOWN,
      ],
    },
    {
      name: "Budget",
      lines: [
        brief.budgetUsd === null ? NOT_KNOWN : `$${brief.budgetUsd}`,
        ...(budget?.status === "cannot_verify"
          ? ["The cost couldn't be checked. That doesn't block approval."]
          : []),
      ],
    },
  ];
}
