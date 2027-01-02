import { describe, expect, it } from "vitest";
import { canonicalJson } from "@/approval/canonical-json";
import { hashRevision, Revision } from "@/approval/revision";

describe("canonicalJson", () => {
  it("sorts keys at every level and keeps the order of lists", () => {
    const value = { b: [3, 1.5, { z: null, a: true }], a: 'é\n"x"', B: 0.01 };
    expect(canonicalJson(value)).toBe(
      '{"B":0.01,"a":"é\\n\\"x\\"","b":[3,1.5,{"a":true,"z":null}]}',
    );
    expect(canonicalJson([2, 1])).not.toBe(canonicalJson([1, 2]));
  });

  it("writes equal numbers the same way", () => {
    expect(canonicalJson([-0, 48.0, 1e21])).toBe("[0,48,1e+21]");
  });

  it.each([[undefined], [Number.NaN], [Infinity], ["\ud800"], [1n], [{ a: undefined }]])(
    "refuses what JSON would drop or change: %o",
    (value) => {
      expect(() => canonicalJson(value)).toThrow(TypeError);
    },
  );
});

describe("hashRevision", () => {
  const revision = Revision.parse({
    brief: {
      lengthIn: 48,
      depthIn: 11.25,
      load: { totalLb: 160, distribution: "uniform", basis: "user_stated" },
      studPositionsIn: [8, 24, 40],
      hardwareId: null,
      tools: ["drill"],
      budgetUsd: null,
    },
    hardware: null,
    design: {
      revision: 2,
      slab: { lengthIn: 48, depthIn: 11.25, thicknessIn: 1.5 },
      parts: [
        {
          id: "slab",
          role: "slab",
          materialId: "yellow-poplar",
          stockId: "2x12",
          lengthIn: 48,
          widthIn: 11.25,
          thicknessIn: 1.5,
          grain: "along_length",
          quantity: 1,
        },
      ],
      joints: [],
      mountingPoints: [{ id: "rod-1", xIn: 8, hardwareId: "r" }],
      assumptions: [],
      rationale: "é",
    },
  });

  it("matches a hash worked out without this code", async () => {
    // Python: sha256(json.dumps(revision, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode())
    expect(await hashRevision(revision)).toBe("82b9ed1dc8b50444d32f0e9ea412d6d0522a328096589e71bb83e3c1837d3121");
  });

  it("ignores the order of keys, and sees any other change", async () => {
    const hash = await hashRevision(revision);
    const { design, brief, hardware } = revision;
    expect(await hashRevision({ design, hardware, brief })).toBe(hash);
    const changed = [
      { ...revision, brief: { ...brief, tools: [] } },
      { ...revision, design: { ...design, revision: 3 } },
      { ...revision, design: { ...design, rationale: "e" } },
    ];
    for (const other of changed) expect(await hashRevision(other)).not.toBe(hash);
  });
});
