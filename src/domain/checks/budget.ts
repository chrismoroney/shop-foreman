import { countPieces, MAX_PIECES, packParts } from "../cutlist";
import type { CheckResult, Design, LumberDefaults, ProjectBrief, Tool } from "../schema";
import { makeShoppingList, type ShoppingListInput } from "../shopping-list";
import { cannotVerify, compare, fromBrief, type Description, type NamedNumber } from "./shared";

export interface BudgetInput extends Omit<ShoppingListInput, "design" | "cutList"> {
  design: Pick<Design, "parts" | "joints" | "mountingPoints">;
  lumberDefaults: Pick<LumberDefaults, "kerfIn">;
  tools: readonly Tool[];
  budgetUsd: ProjectBrief["budgetUsd"];
}

/** Prices are in whole cents, so this only removes floating-point noise. */
const roundCents = (usd: number): number => Math.round(usd * 100) / 100;

/** A partial total is never compared with the budget, because it would look cheaper than it is. */
export function checkBudget(input: BudgetInput): CheckResult {
  const { design, stock, lumberDefaults, tools, budgetUsd } = input;
  const description: Description = {
    id: "budget",
    label: "Cost of boards and hardware",
    formula: "sum of price x quantity for boards and hardware <= your budget",
    assumptions: [
      "Prices are the ones entered in the price file, on the dates shown. They may have changed since.",
      "Only whole boards and whole packages of hardware are counted. Tax, delivery, glue, fasteners sold separately and finish are not.",
    ],
  };

  const inputs: NamedNumber[] = [];
  const missing: string[] = [];
  if (budgetUsd === null) missing.push("your budget");
  else inputs.push({ name: "Your budget", value: budgetUsd, unit: "USD", source: fromBrief });

  if (countPieces(design.parts) > MAX_PIECES) {
    missing.push(`a design with at most ${MAX_PIECES} parts`);
    return cannotVerify(description, missing, inputs);
  }

  const kerfIn = lumberDefaults.kerfIn.value;
  const cutList = packParts({ parts: design.parts, stock, kerfIn, tools });
  const unfitIds = [...new Set(cutList.unfit.map(({ partId }) => partId))];
  if (unfitIds.length > 0) {
    missing.push(`boards for every part (no board fits ${unfitIds.join(", ")})`);
  }

  let totalUsd = 0;
  for (const item of makeShoppingList({ ...input, cutList }).priced) {
    missing.push(...item.missing);
    inputs.push({ name: `Quantity, ${item.name}`, value: item.quantity, unit: item.unit });
    if (item.price) {
      const { amountUsd, checkedOn } = item.price;
      inputs.push({
        name: `Price of one, ${item.name} (checked ${checkedOn})`,
        value: amountUsd,
        unit: "USD",
        source: { kind: "user", note: `Entered in the price file, checked on ${checkedOn}` },
      });
      totalUsd += item.quantity * amountUsd;
    }
  }

  if (missing.length > 0 || budgetUsd === null) return cannotVerify(description, missing, inputs);
  return compare(description, {
    actual: roundCents(totalUsd),
    limit: budgetUsd,
    unit: "USD",
    inputs,
    information: [],
    suggestion: "Use a cheaper wood, fewer or smaller boards or cheaper hardware, or raise the budget.",
  });
}
