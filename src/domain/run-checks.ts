import {
  checkBudget,
  checkFrontDroop,
  checkMountLoad,
  checkMountMoment,
  checkOverhangSag,
  checkRodTipBending,
  checkSag,
  checkSlabAssembly,
  checkStockFit,
  checkStudAlignment,
  checkWoodBending,
} from "./checks";
import {
  CheckId,
  type CheckResult,
  type Design,
  type Hardware,
  type LumberDefaults,
  type LumberStock,
  type PriceList,
  type ProjectBrief,
  type StructuralConstants,
  type WoodMaterial,
} from "./schema";
import { decideVerdict, type Verdict } from "./verdict";

/** The design, what the user said, and the data files. Domain code never loads data itself. */
export interface ReviewInput {
  design: Design;
  brief: Pick<ProjectBrief, "load" | "studPositionsIn" | "tools" | "budgetUsd">;
  hardware: readonly Hardware[];
  materials: readonly WoodMaterial[];
  stock: readonly LumberStock[];
  lumberDefaults: LumberDefaults;
  constants: StructuralConstants;
  prices: PriceList;
}

type CheckInput = Omit<ReviewInput, "brief"> & ReviewInput["brief"];

/** Keyed by ID, so adding a check to the schema without running it here doesn't compile. */
const checks: Record<CheckId, (input: CheckInput) => CheckResult> = {
  slab_assembly: checkSlabAssembly,
  sag: checkSag,
  overhang_sag: checkOverhangSag,
  wood_bending: checkWoodBending,
  front_droop: checkFrontDroop,
  rod_tip_bending: checkRodTipBending,
  mount_load: checkMountLoad,
  mount_moment: checkMountMoment,
  stud_alignment: checkStudAlignment,
  stock_fit: checkStockFit,
  budget: checkBudget,
};

export interface CheckReport {
  /** One per check, always in the order of the plan's table. */
  results: CheckResult[];
  verdict: Verdict;
}

export function runChecks({ brief, ...rest }: ReviewInput): CheckReport {
  const input: CheckInput = { ...rest, ...brief };
  const results = CheckId.options.map((id) => checks[id](input));
  return { results, verdict: decideVerdict(results) };
}
