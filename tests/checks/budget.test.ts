import { describe, expect, it } from "vitest";
import { checkData } from "@/data";
import { checkBudget, type BudgetInput } from "@/domain/checks";
import { CheckResult, type PriceList } from "@/domain/schema";
import { workedExample } from "@/demo/worked-example";

const noPrices: PriceList = { boards: [], hardware: [] };

/** MADE-UP prices for tests. */
const madeUpPrices: PriceList = {
  boards: [
    {
      materialId: "yellow-poplar",
      stockId: "2x12",
      lengthIn: 72,
      price: { amountUsd: 30.1, checkedOn: "2027-01-01" },
    },
  ],
  hardware: [
    {
      hardwareId: "made-up-rod",
      rodsPerPackage: 2,
      price: { amountUsd: 10.2, checkedOn: "2027-01-02" },
    },
  ],
};

/** The worked example: one 72 in board and 3 rods. */
function check(overrides: Partial<BudgetInput> = {}) {
  const { brief, ...rest } = workedExample(0.75);
  const result = checkBudget({ ...rest, ...brief, budgetUsd: 100, prices: madeUpPrices, ...overrides });
  CheckResult.parse(result);
  return result;
}
const missingFrom = (result: CheckResult) =>
  result.status === "cannot_verify" ? result.missing : [];

const boardPrice = "price of a board: Yellow-poplar 2x12, 72 in long";
const rodPrice = "price of hardware: Made-up 0.75 in rod";
const packageSize = "number of rods in a package of Made-up 0.75 in rod";

describe("checkBudget", () => {
  it("adds up whole boards and whole packages", () => {
    // 1 board at 30.10. 3 rods need ceil(3 / 2) = 2 packages at 10.20 = 20.40.
    // Total 50.50, which passes a budget of exactly that and fails one a cent lower.
    expect(check({ budgetUsd: 50.5 })).toMatchObject({ status: "pass", actual: 50.5, limit: 50.5 });
    expect(check({ budgetUsd: 50.49 })).toMatchObject({ status: "fail", actual: 50.5 });
  });

  it("removes floating-point noise before comparing", () => {
    // 0.10 + 2 x 0.10 = 0.30, which floating point makes 0.30000000000000004.
    const price = { amountUsd: 0.1, checkedOn: "2027-01-01" };
    const prices = {
      boards: madeUpPrices.boards.map((row) => ({ ...row, price })),
      hardware: madeUpPrices.hardware.map((row) => ({ ...row, price })),
    };
    expect(check({ prices, budgetUsd: 0.3 })).toMatchObject({ status: "pass", actual: 0.3 });
  });

  it("shows when each price was checked", () => {
    const names = check().inputs.map(({ name }) => name).join("\n");
    expect(names).toContain("72 in long (checked 2027-01-01)");
    expect(names).toContain("rod (checked 2027-01-02)");
  });

  it("names every missing price, whether the row is null or not there", () => {
    const nullPrices = {
      boards: madeUpPrices.boards.map((row) => ({ ...row, price: null })),
      hardware: [{ hardwareId: "made-up-rod", rodsPerPackage: null, price: null }],
    };
    for (const prices of [noPrices, nullPrices]) {
      expect(missingFrom(check({ prices }))).toEqual([boardPrice, rodPrice, packageSize]);
    }
  });

  it("can't verify with one price missing, even if the known ones already fit or exceed", () => {
    const prices = { ...madeUpPrices, hardware: [] };
    expect(missingFrom(check({ prices }))).toEqual([rodPrice, packageSize]);
    expect(check({ prices, budgetUsd: 1 }).status).toBe("cannot_verify");
  });

  it("needs the package size as well as the price", () => {
    const hardware = madeUpPrices.hardware.map((row) => ({ ...row, rodsPerPackage: null }));
    expect(missingFrom(check({ prices: { ...madeUpPrices, hardware } }))).toEqual([packageSize]);
  });

  it("can't verify an unknown budget", () => {
    expect(missingFrom(check({ budgetUsd: null }))).toEqual(["your budget"]);
  });

  it("can't verify a total that leaves out a part with no board, or an absurd design", () => {
    const { design } = workedExample(0.75);
    const withPart = (part: object) => ({
      ...design,
      parts: design.parts.map((original) => ({ ...original, ...part })),
    });
    expect(missingFrom(check({ design: withPart({ lengthIn: 150 }) }))).toEqual([
      "boards for every part (no board fits slab)",
    ]);
    expect(missingFrom(check({ design: withPart({ quantity: 1e15 }) }))).toEqual([
      "a design with at most 500 parts",
    ]);
  });

  it("works on the real price file, whatever has been filled in", () => {
    // Every result is parsed by the schema in check(), which throws if it is malformed.
    expect(() => check({ prices: checkData.prices })).not.toThrow();
  });
});
