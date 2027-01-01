import { describe, expect, it } from "vitest";
import { sampleDesign } from "@/domain/sample";
import { Design, DesignProposal } from "@/domain/schema";

const { revision, ...proposal } = sampleDesign;

function issuePaths(result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  return result.error?.issues.map((issue) => issue.path.join(".")) ?? [];
}

describe("Design", () => {
  it("accepts the sample design", () => {
    expect(Design.parse(sampleDesign)).toEqual(sampleDesign);
  });

  it("does not let the model set its own revision", () => {
    expect(DesignProposal.safeParse(proposal).success).toBe(true);
    expect(DesignProposal.safeParse({ ...proposal, revision }).success).toBe(false);
  });

  it("gives the model nowhere to put a load rating", () => {
    const mountingPoints = [{ id: "rod-1", xIn: 8, hardwareId: "example-rod", loadRatingLb: 500 }];
    expect(DesignProposal.safeParse({ ...proposal, mountingPoints }).success).toBe(false);
  });

  it("gives the model nowhere to declare a verdict", () => {
    expect(DesignProposal.safeParse({ ...proposal, passes: true }).success).toBe(false);
  });

  it("rejects duplicate ids", () => {
    const point = { id: "rod-1", xIn: 8, hardwareId: "example-rod" };
    const result = DesignProposal.safeParse({
      ...proposal,
      mountingPoints: [point, { ...point, xIn: 24 }],
    });
    expect(issuePaths(result)).toEqual(["mountingPoints.1.id"]);
  });

  it("rejects a joint that refers to a part that does not exist", () => {
    const joints = [{ id: "glue-1", type: "edge_glue", partIds: ["slab", "ghost"] }];
    expect(issuePaths(DesignProposal.safeParse({ ...proposal, joints }))).toEqual([
      "joints.0.partIds.1",
    ]);
  });

  it("accepts a mounting point at the shelf end and rejects one past it", () => {
    const at = (xIn: number) =>
      DesignProposal.safeParse({
        ...proposal,
        mountingPoints: [{ id: "rod-1", xIn, hardwareId: "example-rod" }],
      });
    expect(at(48).success).toBe(true);
    expect(issuePaths(at(48.1))).toEqual(["mountingPoints.0.xIn"]);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, "48"])(
    "rejects %s as a slab length",
    (lengthIn) => {
      const slab = { ...proposal.slab, lengthIn };
      expect(DesignProposal.safeParse({ ...proposal, slab }).success).toBe(false);
    },
  );
});
