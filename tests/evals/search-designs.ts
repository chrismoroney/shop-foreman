import { checkData } from "@/data";
import { checkSlabAssembly, checkStockFit } from "@/domain/checks";
import { runChecks } from "@/domain/run-checks";
import type { Design } from "@/domain/schema";
import type { EvalCase } from "../../evals/schema";
import { expectedBrief, reviewOf } from "./play-case";
import { makeDesign } from "./reference-designs";

const { materials, stock, lumberDefaults, constants } = checkData;

type Board = Omit<Parameters<typeof makeDesign>[1], "rodsIn">;

/**
 * Every wood and board thickness that can make the slab. Each board size is
 * tried as one piece and as a glue-up of as few equal strips as reach the
 * depth. These two checks don't look at the rods, and no other check that can
 * block a pass looks at more than the wood and the thickness, so one way of
 * making each is enough.
 */
export function possibleSlabs(evalCase: EvalCase): Board[] {
  const brief = expectedBrief(evalCase);
  const { tools } = brief;
  const slabs = new Map<string, Board>();
  for (const { id: materialId } of materials) {
    for (const { id: stockId, actualThicknessIn, actualWidthIn } of stock) {
      const fewest = Math.max(2, Math.ceil(brief.depthIn / actualWidthIn.value));
      for (const strips of [1, fewest]) {
        const board = { materialId, stockId, strips };
        const design = makeDesign(brief, { ...board, rodsIn: [] });
        const made =
          checkSlabAssembly({ design, tools, constants }).status === "pass" &&
          checkStockFit({ design, stock, lumberDefaults, tools }).status === "pass";
        const key = `${materialId} ${actualThicknessIn.value}`;
        if (made && !slabs.has(key)) slabs.set(key, board);
      }
    }
  }
  return [...slabs.values()];
}

/**
 * Rod layouts with at least 2 rods, all within the limit of a stud. Each stud
 * gets no rod, one at its center or at either limit, or one at both limits. With more
 * than 4 studs that is too many, so each gets a rod at its center or none.
 */
export function rodLayouts(studsIn: readonly number[]): number[][] {
  const limitIn = constants.studAlignmentLimitIn.value;
  const offsets =
    studsIn.length > 4 ? [[0], []] : [[0], [-limitIn], [limitIn], [-limitIn, limitIn], []];
  const layouts = studsIn.reduce<number[][]>(
    (found, studIn) =>
      found.flatMap((rods) => offsets.map((some) => [...rods, ...some.map((by) => studIn + by)])),
    [[]],
  );
  return layouts.filter((rods) => rods.length >= 2);
}

export interface SearchResult {
  tried: number;
  passing: Design | null;
  /** How often each check stopped a design. */
  blockedBy: Record<string, number>;
}

/** Runs the real checks on every slab with every rod layout, and stops at the first pass. */
export function searchDesigns(evalCase: EvalCase): SearchResult {
  const brief = expectedBrief(evalCase);
  const layouts = rodLayouts(brief.studPositionsIn ?? []);
  const blockedBy: Record<string, number> = {};
  let tried = 0;
  for (const slab of possibleSlabs(evalCase)) {
    for (const rodsIn of layouts) {
      const design = makeDesign(brief, { ...slab, rodsIn });
      const { verdict } = runChecks(reviewOf(evalCase, design));
      tried += 1;
      if (verdict.status === "pass") return { tried, passing: design, blockedBy };
      for (const id of [...verdict.failed, ...verdict.unverified]) {
        blockedBy[id] = (blockedBy[id] ?? 0) + 1;
      }
    }
  }
  return { tried, passing: null, blockedBy };
}
