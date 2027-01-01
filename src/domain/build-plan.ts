import { makeBuildSteps, type BuildStep } from "./build-steps";
import { countPieces, MAX_PIECES, packParts, type CutList } from "./cutlist";
import { runChecks, type CheckReport, type ReviewInput } from "./run-checks";
import { makeShoppingList, type ShoppingList } from "./shopping-list";

export interface BuildPlan {
  report: CheckReport;
  /** True unless the verdict is pass. Anything that shows the documents must say so. */
  draft: boolean;
  /** Null only if the design has too many parts to lay out. */
  documents: { cutList: CutList; shoppingList: ShoppingList; steps: BuildStep[] } | null;
}

/**
 * Runs the checks itself instead of accepting a verdict, so a pass for one
 * design can't be attached to the documents for another.
 */
export function makeBuildPlan(input: ReviewInput): BuildPlan {
  const report = runChecks(input);
  const draft = report.verdict.status !== "pass";
  const { design, brief, stock, lumberDefaults } = input;
  if (countPieces(design.parts) > MAX_PIECES) return { report, draft, documents: null };

  const cutList = packParts({
    parts: design.parts,
    stock,
    kerfIn: lumberDefaults.kerfIn.value,
    tools: brief.tools,
  });
  return {
    report,
    draft,
    documents: {
      cutList,
      shoppingList: makeShoppingList({ ...input, cutList }),
      steps: makeBuildSteps(input, cutList),
    },
  };
}
