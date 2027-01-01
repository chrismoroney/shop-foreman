import { makeBuildPlan, type BuildPlan } from "@/domain/build-plan";
import type { CheckResult } from "@/domain/schema";
import { formatComparison, formatNumber, statusWords } from "@/format";
import { madeUpRodDiametersIn, workedExample } from "./worked-example";

/** The intermediate values that the plan's worked example lists, by check and input name. */
const workingToShow: [CheckResult["id"], string][] = [
  ["sag", "Slab self-weight"],
  ["sag", "Line load (w)"],
  ["sag", "Moment of inertia (I)"],
  ["wood_bending", "Governing moment (M)"],
  ["mount_load", "Worst load on one rod (R)"],
];

function resultLines(result: CheckResult): string[] {
  const status = statusWords[result.status].toUpperCase().padEnd(12);
  if (result.status === "cannot_verify") {
    return [
      `  ${status}  ${result.label}`,
      ...result.missing.map((item) => `                  missing: ${item}`),
    ];
  }
  const { actual, limit } = formatComparison(result);
  return [
    `  ${status}  ${result.label}: ${actual}, limit ${limit}`,
    ...result.information.map(
      ({ name, value, unit }) => `                  ${name}: ${formatNumber(value, unit)}`,
    ),
    ...(result.status === "fail" ? [`                  ${result.suggestion}`] : []),
  ];
}

function documentLines({ draft, documents }: BuildPlan): string[] {
  if (!documents) return [];
  const mark = draft ? "DRAFT " : "";
  const { priced, supplies } = documents.shoppingList;
  return [
    ...(draft ? ["DRAFT: the verdict is not a pass, so don't buy or cut from this.", ""] : []),
    `${mark}Shopping list`,
    ...priced.map(({ name, quantity, unit, price }) => {
      const cost = price ? `$${price.amountUsd.toFixed(2)} each` : "price unknown";
      return `  ${quantity} ${unit}${quantity === 1 ? "" : "s"}  ${name} (${cost})`;
    }),
    ...supplies.map(({ name }) => `  ${name}`),
    "",
    `${mark}Build steps`,
    ...documents.steps.flatMap(({ title, details }, i) => [
      `  ${i + 1}. ${title}`,
      ...details.map((detail) => `     - ${detail}`),
    ]),
  ];
}

function renderExample(rodDiameterIn: number): string[] {
  const plan = makeBuildPlan(workedExample(rodDiameterIn));
  const { results, verdict } = plan.report;
  const working = workingToShow.flatMap(([id, name]) => {
    const input = results
      .find((result) => result.id === id)
      ?.inputs.find((entry) => entry.name === name);
    return input ? [`  ${name}: ${formatNumber(input.value, input.unit)}`] : [];
  });
  return [
    `=== With a made-up ${rodDiameterIn} in rod ===`,
    "",
    `Verdict: ${statusWords[verdict.status].toUpperCase()}`,
    "",
    "Working",
    ...working,
    "",
    "Checks",
    ...results.flatMap(resultLines),
    "",
    ...documentLines(plan),
    "",
  ];
}

export function renderDemo(): string {
  return [
    "Shop Foreman: the worked example in docs/plan.md",
    "Yellow-poplar slab, 48 x 11.25 x 1.5 in, 160 lb, rods at 8, 24 and 40 in.",
    "The rod hardware is MADE UP, including its 100 lb rating. Don't build from this.",
    "",
    ...madeUpRodDiametersIn.flatMap(renderExample),
    "Results are estimates, not engineering certification.",
  ].join("\n");
}
