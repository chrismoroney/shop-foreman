import { PriceList } from "@/domain/schema";

/**
 * Edit this file to use the budget check. Look a price up at your own store,
 * then replace `null` with the price and the day you checked it:
 *
 *   price: { amountUsd: <dollars and cents>, checkedOn: "YYYY-MM-DD" }
 *
 * Every price ships as null because the project has no sourced prices. Never
 * fill one in from memory. An item with no row here is treated the same as null:
 * the budget check returns cannot_verify and names it, so you can add a row.
 */
export const prices: PriceList = PriceList.parse({
  // materialId is from materials.ts, stockId from stock.ts. lengthIn is the sold length.
  boards: [
    { materialId: "douglas-fir-coast", stockId: "2x12", lengthIn: 72, price: null },
    { materialId: "douglas-fir-coast", stockId: "2x12", lengthIn: 96, price: null },
    { materialId: "douglas-fir-coast", stockId: "2x12", lengthIn: 120, price: null },
    { materialId: "douglas-fir-coast", stockId: "2x12", lengthIn: 144, price: null },
    { materialId: "yellow-poplar", stockId: "2x12", lengthIn: 72, price: null },
    { materialId: "yellow-poplar", stockId: "2x12", lengthIn: 96, price: null },
    { materialId: "yellow-poplar", stockId: "2x12", lengthIn: 120, price: null },
    { materialId: "yellow-poplar", stockId: "2x12", lengthIn: 144, price: null },
  ],
  // rodsPerPackage is how many rods come for the price. "example-rod" is the
  // sample's placeholder, not a real product.
  hardware: [{ hardwareId: "example-rod", rodsPerPackage: null, price: null }],
} satisfies PriceList);
