import { describe, expect, it } from "vitest";
import { lumberDefaults, lumberStock } from "@/data";
import { canRip, MAX_PIECES, packParts, type CutListInput } from "@/domain/cutlist";
import { LumberStock, Part } from "@/domain/schema";

const kerfIn = lumberDefaults.kerfIn.value; // 0.125

/** A full-width piece of 1x12 (really 0.75 x 11.25 in) unless overridden. */
const part = (id: string, lengthIn: number, overrides: Partial<Part> = {}): Part =>
  Part.parse({
    id,
    role: "slab",
    materialId: "yellow-poplar",
    stockId: "1x12",
    lengthIn,
    widthIn: 11.25,
    thicknessIn: 0.75,
    grain: "along_length",
    quantity: 1,
    ...overrides,
  });

const soldOnlyIn = (...lengthsIn: number[]) =>
  lumberStock.map((entry) =>
    LumberStock.parse({ ...entry, soldLengthsIn: { ...entry.soldLengthsIn, value: lengthsIn } }),
  );

const pack = (parts: Part[], overrides: Partial<CutListInput> = {}) =>
  packParts({ parts, stock: lumberStock, kerfIn, tools: ["table_saw"], ...overrides });

describe("canRip", () => {
  it.each([
    [["table_saw"], true],
    [["circular_saw"], true],
    [["miter_saw", "hand_saw", "planer", "router"], false],
    [[], false],
  ] as const)("%j gives %s", (tools, expected) => {
    expect(canRip(tools)).toBe(expected);
  });
});

describe("kerf", () => {
  it("does not fit two 48 in parts on one 8 ft board", () => {
    // 48 + 0.125 + 48 = 96.125 > 96, so each needs its own board.
    // Each board: cut at 48, kerf to 48.125, offcut 96 - 48.125 = 47.875.
    const { boards, unfit } = pack([part("a", 48), part("b", 48)], { stock: soldOnlyIn(96) });
    expect(unfit).toEqual([]);
    expect(boards).toHaveLength(2);
    for (const board of boards) {
      expect(board.cuts).toEqual([{ type: "crosscut", atIn: 48 }]);
      expect(board.offcuts).toEqual([{ from: "end", lengthIn: 47.875, widthIn: 11.25 }]);
    }
  });

  it("puts the same two parts on a 10 ft board when one is sold", () => {
    // 96.125 > 96 but <= 120. Second piece starts at 48.125 and ends at 96.125.
    // Offcut: 120 - 96.125 - 0.125 = 23.75.
    const { boards } = pack([part("a", 48, { quantity: 2 })]);
    expect(boards).toEqual([
      {
        materialId: "yellow-poplar",
        stockId: "1x12",
        lengthIn: 120,
        widthIn: 11.25,
        thicknessIn: 0.75,
        pieces: [
          { partId: "a", copy: 1, startIn: 0, lengthIn: 48, widthIn: 11.25 },
          { partId: "a", copy: 2, startIn: 48.125, lengthIn: 48, widthIn: 11.25 },
        ],
        cuts: [
          { type: "crosscut", atIn: 48 },
          { type: "crosscut", atIn: 96.125 },
        ],
        offcuts: [{ from: "end", lengthIn: 23.75, widthIn: 11.25 }],
      },
    ]);
  });

  it("needs no cut for a part that is a whole board", () => {
    const { boards } = pack([part("a", 96)]);
    expect(boards).toMatchObject([{ lengthIn: 96, cuts: [], offcuts: [] }]);
  });

  it("needs no kerf after the last part of an exact fit", () => {
    // 47.9375 + 0.125 + 47.9375 = 96 exactly, with one cut.
    const { boards } = pack([part("a", 47.9375, { quantity: 2 })]);
    expect(boards).toHaveLength(1);
    expect(boards[0]).toMatchObject({
      lengthIn: 96,
      cuts: [{ type: "crosscut", atIn: 47.9375 }],
      offcuts: [],
    });
  });

  it("is not fooled by floating-point noise in an exact fit", () => {
    // 3 x 20.1 + 0.1 + 0.1 = 60.5, which floating point makes 60.50000000000001.
    const { boards } = pack([part("a", 20.1, { quantity: 3 })], {
      kerfIn: 0.1,
      stock: soldOnlyIn(60.5),
    });
    expect(boards).toMatchObject([{ lengthIn: 60.5, offcuts: [] }]);
    expect(boards[0]?.cuts).toHaveLength(2);
  });

  it("lets the blade take a remainder thinner than the kerf", () => {
    // 96 - 95.9375 = 0.0625 left, less than 0.125: a cut, but no offcut.
    const { boards } = pack([part("a", 95.9375)]);
    expect(boards).toMatchObject([
      { lengthIn: 96, cuts: [{ type: "crosscut", atIn: 95.9375 }], offcuts: [] },
    ]);
  });
});

describe("fitting the board's actual size", () => {
  const reasonsFor = (piece: Part, tools: CutListInput["tools"] = ["table_saw"]) =>
    pack([piece], { tools }).unfit[0]?.reasons;

  it("does not fit a 12 in deep part on a 1x12, which is really 11.25 in", () => {
    // 12 - 11.25 = 0.75 in too wide.
    expect(pack([part("a", 48, { widthIn: 12 })])).toEqual({
      boards: [],
      unfit: [{ partId: "a", copy: 1, reasons: ["too_wide"] }],
    });
  });

  it("rejects nominal thickness", () => {
    expect(reasonsFor(part("a", 48, { thicknessIn: 1 }))).toEqual(["thickness_mismatch"]);
  });

  it("rejects a part longer than any board", () => {
    // Longest sold is 144.
    expect(reasonsFor(part("a", 144))).toBeUndefined();
    expect(reasonsFor(part("a", 144.01))).toEqual(["too_long"]);
  });

  it("rejects stock that isn't in the list", () => {
    expect(reasonsFor(part("a", 48, { stockId: "3x12" }))).toEqual(["unknown_stock"]);
  });

  it("lists every reason at once", () => {
    const piece = part("a", 150, { widthIn: 12, thicknessIn: 1 });
    expect(reasonsFor(piece)).toEqual(["thickness_mismatch", "too_wide", "too_long"]);
  });

  it("lays a part with its grain across its length the other way round", () => {
    // 10 long and 20 wide with grain along the width: 20 in of board, ripped to 10.
    const piece = part("a", 10, { widthIn: 20, grain: "along_width" });
    expect(pack([piece]).boards[0]?.pieces).toMatchObject([{ lengthIn: 20, widthIn: 10 }]);
    // 48 in across the grain is wider than the 11.25 in board.
    expect(reasonsFor(part("a", 48, { grain: "along_width" }))).toEqual(["too_wide"]);
  });
});

describe("cutting to width", () => {
  const narrow = part("a", 48, { widthIn: 10 });

  it("needs a saw that can rip", () => {
    expect(pack([narrow], { tools: ["miter_saw", "hand_saw"] }).unfit).toEqual([
      { partId: "a", copy: 1, reasons: ["needs_rip_saw"] },
    ]);
  });

  it("records the rip and both offcuts", () => {
    // 72 in board. Side: 11.25 - 10 - 0.125 = 1.125. End: 72 - 48 - 0.125 = 23.875.
    const { boards } = pack([narrow], { tools: ["circular_saw"] });
    expect(boards).toHaveLength(1);
    expect(boards[0]).toMatchObject({
      lengthIn: 72,
      cuts: [
        { type: "crosscut", atIn: 48 },
        { type: "rip", partId: "a", copy: 1, widthIn: 10 },
      ],
      offcuts: [
        { from: "side", lengthIn: 48, widthIn: 1.125 },
        { from: "end", lengthIn: 23.875, widthIn: 11.25 },
      ],
    });
  });
});

describe("packing", () => {
  const parts = [
    part("a", 40),
    part("b", 100),
    part("c", 60, { quantity: 2 }),
    part("d", 40, { widthIn: 9 }),
    part("too-wide", 40, { widthIn: 12 }),
    part("other-wood", 30, { materialId: "walnut-black" }),
    part("also-too-wide", 40, { widthIn: 12 }),
  ];

  it("fills boards longest part first", () => {
    // Longest sold is 144. In order: b 100, c 60, c 60, a 40, d 40.
    //   b: new board 1.                 c: 100.125 + 60 > 144, new board 2.
    //   c: 60 + 0.125 + 60 = 120.125, board 2.
    //   a: 100 + 0.125 + 40 = 140.125, board 1.
    //   d: 140.25 + 40 > 144 and 120.25 + 40 > 144, new board 3.
    // Shortest lengths that hold them: 140.125 -> 144, 120.125 -> 144, 40 -> 72.
    // Walnut can't share a poplar board: 30 -> 72.
    const { boards, unfit } = pack(parts);
    expect(
      boards.map(({ materialId, lengthIn, pieces }) => [
        materialId,
        lengthIn,
        pieces.map(({ partId, copy }) => `${partId}.${copy}`).join(),
      ]),
    ).toEqual([
      ["walnut-black", 72, "other-wood.1"],
      ["yellow-poplar", 144, "b.1,a.1"],
      ["yellow-poplar", 144, "c.1,c.2"],
      ["yellow-poplar", 72, "d.1"],
    ]);
    expect(unfit.map(({ partId }) => partId)).toEqual(["also-too-wide", "too-wide"]);
  });

  it("gives the same result for any order of the parts or the stock", () => {
    const expected = pack(parts);
    for (let i = 0; i < parts.length; i++) {
      const rotated = [...parts.slice(i), ...parts.slice(0, i)];
      expect(pack(rotated)).toEqual(expected);
      expect(pack(rotated.reverse(), { stock: lumberStock.toReversed() })).toEqual(expected);
    }
    expect(pack(parts, { stock: soldOnlyIn(144, 72, 120, 96) })).toEqual(expected);
  });

  it("accounts for every inch of each board", () => {
    // pieces + offcut + one kerf per crosscut = board length (no thin remainders here).
    for (const { lengthIn, pieces, cuts, offcuts } of pack(parts).boards) {
      const total =
        pieces.reduce((sum, piece) => sum + piece.lengthIn, 0) +
        offcuts.filter(({ from }) => from === "end").reduce((sum, end) => sum + end.lengthIn, 0) +
        kerfIn * cuts.filter(({ type }) => type === "crosscut").length;
      expect(total).toBeCloseTo(lengthIn, 9);
    }
  });

  it("refuses an absurd number of pieces instead of hanging", () => {
    expect(() => pack([part("a", 10, { quantity: MAX_PIECES })])).not.toThrow();
    expect(() => pack([part("a", 10, { quantity: 1e15 })])).toThrow(RangeError);
  });
});
