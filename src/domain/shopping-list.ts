import type { CutList } from "./cutlist";
import type {
  DatedPrice,
  Design,
  Hardware,
  LumberStock,
  PriceList,
  WoodMaterial,
} from "./schema";

/** Something the budget counts. */
export interface PricedItem {
  kind: "board" | "hardware";
  name: string;
  quantity: number;
  unit: "board" | "rod" | "package";
  /** For one unit. Null when it isn't known, and then `missing` says what to look up. */
  price: DatedPrice | null;
  missing: string[];
}

/** Needed, but with no quantity or price worked out. */
export interface SupplyItem {
  kind: "supply";
  name: string;
}

export interface ShoppingList {
  priced: PricedItem[];
  supplies: SupplyItem[];
}

export interface ShoppingListInput {
  design: Pick<Design, "joints" | "mountingPoints">;
  cutList: Pick<CutList, "boards">;
  materials: readonly WoodMaterial[];
  stock: readonly LumberStock[];
  hardware: readonly Hardware[];
  prices: PriceList;
}

/** What to call a board in a list or a step, e.g. "Yellow-poplar 2x12, 72 in long". */
export function boardName(
  { materialId, stockId, lengthIn }: { materialId: string; stockId: string; lengthIn: number },
  { materials, stock }: Pick<ShoppingListInput, "materials" | "stock">,
): string {
  const wood = materials.find(({ id }) => id === materialId)?.name ?? materialId;
  const size = stock.find(({ id }) => id === stockId)?.nominalName ?? stockId;
  return `${wood} ${size}, ${lengthIn} in long`;
}

function boardItems(input: ShoppingListInput): PricedItem[] {
  const items = new Map<string, PricedItem>();
  for (const board of input.cutList.boards) {
    const name = boardName(board, input);
    const key = `${board.materialId} ${board.stockId} ${board.lengthIn}`;
    const existing = items.get(key);
    if (existing) {
      existing.quantity += 1;
      continue;
    }
    const row = input.prices.boards.find(
      ({ materialId, stockId, lengthIn }) =>
        materialId === board.materialId &&
        stockId === board.stockId &&
        lengthIn === board.lengthIn,
    );
    const price = row?.price ?? null;
    items.set(key, {
      kind: "board",
      name,
      quantity: 1,
      unit: "board",
      price,
      missing: price ? [] : [`price of a board: ${name}`],
    });
  }
  return [...items.values()];
}

function hardwareItems({ design, hardware, prices }: ShoppingListInput): PricedItem[] {
  const ids = [...new Set(design.mountingPoints.map(({ hardwareId }) => hardwareId))];
  return ids.map((id) => {
    const rods = design.mountingPoints.filter(({ hardwareId }) => hardwareId === id).length;
    const name = hardware.find((entry) => entry.id === id)?.name ?? id;
    const row = prices.hardware.find(({ hardwareId }) => hardwareId === id);
    const price = row?.price ?? null;
    const rodsPerPackage = row?.rodsPerPackage ?? null;

    const missing: string[] = [];
    if (!price) missing.push(`price of hardware: ${name}`);
    if (rodsPerPackage === null) missing.push(`number of rods in a package of ${name}`);
    return rodsPerPackage === null
      ? { kind: "hardware", name, quantity: rods, unit: "rod", price: null, missing }
      : {
          kind: "hardware",
          name,
          quantity: Math.ceil(rods / rodsPerPackage),
          unit: "package",
          price,
          missing,
        };
  });
}

/** Null unless every price and quantity is known, because a partial total looks cheaper than it is. */
export function totalUsd({ priced }: Pick<ShoppingList, "priced">): number | null {
  let total = 0;
  for (const { quantity, price, missing } of priced) {
    if (!price || missing.length > 0) return null;
    total += quantity * price.amountUsd;
  }
  // Prices are in whole cents, so this only removes floating-point noise.
  return Math.round(total * 100) / 100;
}

/** What to buy. The budget check adds up this same list, so the two can't disagree. */
export function makeShoppingList(input: ShoppingListInput): ShoppingList {
  return {
    priced: [...boardItems(input), ...hardwareItems(input)],
    supplies:
      input.design.joints.length > 0 ? [{ kind: "supply", name: "Wood glue for the glue-up" }] : [],
  };
}
