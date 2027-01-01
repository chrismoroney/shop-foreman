import { describe, expect, it } from "vitest";
import { ProjectBrief } from "@/domain/schema";

const brief = {
  lengthIn: 48,
  depthIn: 11.25,
  load: { totalLb: 160, distribution: "uniform", basis: "user_stated" },
  studPositionsIn: [8, 24, 40],
  hardwareId: "example-rod",
  tools: ["circular_saw", "drill"],
  budgetUsd: 120,
};

describe("ProjectBrief", () => {
  it("accepts a complete brief", () => {
    expect(ProjectBrief.safeParse(brief).success).toBe(true);
  });

  it("records unknown studs, hardware and budget as null", () => {
    const unknown = { ...brief, studPositionsIn: null, hardwareId: null, budgetUsd: null };
    expect(ProjectBrief.safeParse(unknown).success).toBe(true);
  });

  it("requires unknowns to be stated, not left out", () => {
    const { studPositionsIn: _omitted, ...rest } = brief;
    expect(ProjectBrief.safeParse(rest).success).toBe(false);
  });

  it("requires a load", () => {
    expect(ProjectBrief.safeParse({ ...brief, load: null }).success).toBe(false);
  });

  it.each([
    ["an empty stud list", []],
    ["studs out of order", [24, 8]],
    ["a repeated stud", [8, 8]],
    ["a stud past the shelf", [8, 56]],
  ])("rejects %s", (_name, studPositionsIn) => {
    expect(ProjectBrief.safeParse({ ...brief, studPositionsIn }).success).toBe(false);
  });
});
