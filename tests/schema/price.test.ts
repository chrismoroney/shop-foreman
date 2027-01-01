import { describe, expect, it } from "vitest";
import { lumberStock, prices, woodMaterials } from "@/data";
import { DatedPrice, PriceList } from "@/domain/schema";

const ok = (value: unknown) => DatedPrice.safeParse(value).success;

describe("DatedPrice", () => {
  it("needs a real date and a positive amount in whole cents", () => {
    expect(ok({ amountUsd: 19.99, checkedOn: "2027-01-01" })).toBe(true);
    expect(ok({ amountUsd: 19.99 })).toBe(false);
    expect(ok({ amountUsd: 19.99, checkedOn: "2027-02-30" })).toBe(false);
    expect(ok({ amountUsd: 19.999, checkedOn: "2027-01-01" })).toBe(false);
    expect(ok({ amountUsd: 0, checkedOn: "2027-01-01" })).toBe(false);
  });
});

describe("PriceList", () => {
  it("rejects two rows for one item", () => {
    const board = { materialId: "a", stockId: "2x12", lengthIn: 72, price: null };
    const rod = { hardwareId: "rod", rodsPerPackage: 1, price: null };
    const accepts = (value: unknown) => PriceList.safeParse(value).success;
    expect(accepts({ boards: [board, { ...board, lengthIn: 96 }], hardware: [rod] })).toBe(true);
    expect(accepts({ boards: [board, board], hardware: [] })).toBe(false);
    expect(accepts({ boards: [], hardware: [rod, rod] })).toBe(false);
  });
});

// Doesn't require null prices, so that filling the file in doesn't break the tests.
describe("the price file", () => {
  it("only lists boards that exist in the other data files", () => {
    for (const { materialId, stockId, lengthIn } of prices.boards) {
      expect(woodMaterials.map(({ id }) => id)).toContain(materialId);
      const stock = lumberStock.find(({ id }) => id === stockId);
      expect(stock?.soldLengthsIn.value).toContain(lengthIn);
    }
  });
});
