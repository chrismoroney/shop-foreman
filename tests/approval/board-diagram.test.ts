import { expect, it } from "vitest";
import { lumberStock } from "@/data";
import { workedExample } from "@/demo/worked-example";
import { packParts } from "@/domain/cutlist";
import { totalUsd, type PricedItem } from "@/domain/shopping-list";
import { boardShapes } from "@/review/board-diagram";

it("places parts, side strips and the end offcut, with the kerf between them", () => {
  // Two 30 x 5 in strips on a 2x6, really 5.5 in wide: 30 + 0.125 + 30 = 60.125, so a 72 in board.
  // The second starts at 30.125 and ends at 60.125. The end offcut starts a kerf later, at 60.25.
  // Above 5 in of part and 0.125 in of kerf, 5.5 - 5.125 = 0.375 in is left.
  const part = workedExample(0.75).design.parts[0]!;
  const parts = [{ ...part, stockId: "2x6", lengthIn: 30, widthIn: 5, quantity: 2 }];
  const { boards } = packParts({ parts, stock: lumberStock, kerfIn: 0.125, tools: ["table_saw"] });
  expect(boards).toHaveLength(1);
  const shapes = boardShapes(boards[0]!, 0.125);
  expect(shapes).toEqual([
    { kind: "part", xIn: 0, yIn: 0, lengthIn: 30, widthIn: 5 },
    { kind: "part", xIn: 30.125, yIn: 0, lengthIn: 30, widthIn: 5 },
    { kind: "offcut", xIn: 0, yIn: 5.125, lengthIn: 30, widthIn: 0.375 },
    { kind: "offcut", xIn: 30.125, yIn: 5.125, lengthIn: 30, widthIn: 0.375 },
    { kind: "offcut", xIn: 60.25, yIn: 0, lengthIn: 11.75, widthIn: 5.5 },
  ]);
  // The cut list names the same offcuts.
  const sizes = (list: readonly { lengthIn: number; widthIn: number }[]) =>
    list.map(({ lengthIn, widthIn }) => `${lengthIn} x ${widthIn}`).sort();
  expect(sizes(shapes.filter(({ kind }) => kind === "offcut"))).toEqual(sizes(boards[0]!.offcuts));
});

it("adds up prices only if every one is known", () => {
  const item = (quantity: number, amountUsd: number): PricedItem => ({
    kind: "board",
    name: "test",
    quantity,
    unit: "board",
    price: { amountUsd, checkedOn: "2027-01-01" },
    missing: [],
  });
  // 3 x 0.10 + 0.20 = 0.50, which plain addition gets slightly wrong.
  expect(totalUsd({ priced: [item(3, 0.1), item(1, 0.2)] })).toBe(0.5);
  expect(totalUsd({ priced: [item(3, 0.1), { ...item(1, 1), price: null }] })).toBeNull();
  expect(totalUsd({ priced: [{ ...item(1, 1), missing: ["package size"] }] })).toBeNull();
});
