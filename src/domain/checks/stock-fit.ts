import {
  countPieces,
  MAX_PIECES,
  packParts,
  sizeOnBoard,
  type UnfitReason,
} from "../cutlist";
import type { CheckResult, Design, LumberDefaults, LumberStock, Part, Tool } from "../schema";
import { cannotVerify, compare, constantInput, type Description, type NamedNumber } from "./shared";

export interface StockFitInput {
  design: Pick<Design, "parts">;
  stock: readonly LumberStock[];
  lumberDefaults: Pick<LumberDefaults, "kerfIn" | "assumptions">;
  tools: readonly Tool[];
}

/** One sentence per reason, giving the real size to aim for. */
function suggestionFor(part: Part, stock: LumberStock, reason: UnfitReason): string {
  const size = sizeOnBoard(part);
  const { nominalName } = stock;
  const widthIn = stock.actualWidthIn.value;
  switch (reason) {
    case "thickness_mismatch":
      return `${part.id} is ${part.thicknessIn} in thick but a ${nominalName} is really ${stock.actualThicknessIn.value} in.`;
    case "too_wide":
      return `${part.id} needs ${size.widthIn} in across the grain but a ${nominalName} is really ${widthIn} in wide. Use a wider board or a shallower shelf, or glue up strips if the user has clamps.`;
    case "needs_rip_saw":
      return `${part.id} is narrower than a ${nominalName}, and cutting it to width needs a table saw or circular saw. Use the full ${widthIn} in or a board of the right width.`;
    case "too_long":
      return `${part.id} needs ${size.lengthIn} in along the grain but the longest board is ${Math.max(...stock.soldLengthsIn.value)} in. Gluing strips edge to edge doesn't add length, so make the shelf shorter.`;
    case "unknown_stock":
      return `${part.id} names a board size that isn't in the lumber data.`;
  }
}

export function checkStockFit({
  design,
  stock,
  lumberDefaults,
  tools,
}: StockFitInput): CheckResult {
  const { parts } = design;
  const kerfIn = lumberDefaults.kerfIn.value;
  const stockById = new Map(stock.map((entry) => [entry.id, entry]));
  const stockIds = [...new Set(parts.map(({ stockId }) => stockId))];
  const lengthNotes = stockIds.flatMap((id) => stockById.get(id)?.soldLengthsIn.note ?? []);

  const description: Description = {
    id: "stock_fit",
    label: "Parts can be cut from standard boards",
    formula:
      "number of parts that can't be cut from the board they name <= 0. A part must match the board's actual thickness, be no wider than it and no longer than the longest one sold",
    assumptions: [
      lumberDefaults.kerfIn.note,
      ...new Set(lengthNotes),
      ...lumberDefaults.assumptions,
      "A kerf is lost at every cut. There is none after the last part if it ends exactly at the end of the board.",
      "Board ends are square and usable, with nothing trimmed off first.",
      "Cutting a board to width needs a table saw or a circular saw. Cutting it to length is assumed to be possible.",
    ],
  };

  const pieces = countPieces(parts);
  const inputs: NamedNumber[] = [
    { name: "Parts to cut", value: pieces, unit: "" },
    constantInput("Saw kerf", lumberDefaults.kerfIn, "in"),
    ...parts.flatMap((part) => [
      { name: `Length of ${part.id}`, value: part.lengthIn, unit: "in" },
      { name: `Width of ${part.id}`, value: part.widthIn, unit: "in" },
      { name: `Thickness of ${part.id}`, value: part.thicknessIn, unit: "in" },
    ]),
    ...stockIds.flatMap((id) => {
      const entry = stockById.get(id);
      if (!entry) return [];
      const { nominalName, actualWidthIn, actualThicknessIn, soldLengthsIn } = entry;
      return [
        { name: `Actual width of a ${nominalName}`, ...actualWidthIn, unit: "in" },
        { name: `Actual thickness of a ${nominalName}`, ...actualThicknessIn, unit: "in" },
        {
          name: `Longest ${nominalName} sold`,
          value: Math.max(...soldLengthsIn.value),
          unit: "in",
          source: { kind: soldLengthsIn.basis, note: soldLengthsIn.note },
        },
      ];
    }),
  ];

  const missing = stockIds
    .filter((id) => !stockById.has(id))
    .map((id) => `lumber sizes for stock '${id}'`);
  if (pieces > MAX_PIECES) missing.push(`a design with at most ${MAX_PIECES} parts`);
  if (missing.length > 0) return cannotVerify(description, missing, inputs);

  const { boards, unfit } = packParts({ parts, stock, kerfIn, tools });
  const suggestions = parts.flatMap((part) => {
    const reasons = unfit.find(({ partId }) => partId === part.id)?.reasons ?? [];
    return reasons.map((reason) => suggestionFor(part, stockById.get(part.stockId)!, reason));
  });
  return compare(description, {
    actual: unfit.length,
    limit: 0,
    unit: "parts",
    inputs,
    information: [
      { name: "Boards to buy for the parts that fit", value: boards.length, unit: "" },
    ],
    suggestion: suggestions.join(" "),
  });
}
