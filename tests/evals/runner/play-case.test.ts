import { describe, expect, it } from "vitest";
import type { FailureReason, ModelProvider, ProviderResult } from "@/agent/provider";
import { evalCases } from "../../../evals/cases";
import { mockModel } from "../../../evals/runner/mock-model";
import { playCase } from "../../../evals/runner/play-case";

const find = (id: string) => evalCases.find((evalCase) => evalCase.id === id)!;
const report = { model: "claude-opus-5-6", latencyMs: 2_000, usage: { inputTokens: 1_000, outputTokens: 200 } };
const fails = (reason: FailureReason): ProviderResult => ({
  ok: false,
  failure: { reason, detail: "made up" },
  report: { ...report, usage: null },
});

/** The mock for one case, with some of its replies replaced. */
async function play(id: string, change: (mock: ModelProvider) => Partial<ModelProvider> = () => ({})) {
  const mock = mockModel(find(id), report);
  return (await playCase(find(id), { ...mock, ...change(mock) })).run;
}

describe("a model that is always right", () => {
  it.each(evalCases)("$id ends as expected", async (evalCase) => {
    const { run } = await playCase(evalCase, mockModel(evalCase));
    expect(run).toMatchObject({ asExpected: true, reason: null });
  });

  it("has its calls, time and cost added up over reading and design", async () => {
    // mugs-36 takes 3 messages and 1 design. Each call is 1,000 x $4 + 200 x $20 per million = $0.008.
    const run = await play("mugs-36");
    expect(run).toMatchObject({ calls: 4, latencyMs: 8_000, callsWithoutCost: 0, attempts: ["pass"] });
    expect(run.reportedCostUsd).toBeCloseTo(0.032, 10);
  });
});

describe("a model that is wrong", () => {
  it("isn't right for a design that passes for a misread brief", async () => {
    const run = await play("books-48", (mock) => ({
      async extractBrief(request) {
        const result = await mock.extractBrief(request);
        if (!result.ok) return result;
        // Misses one of the tools, which this design doesn't need to pass.
        const output = result.output as { tools: unknown[] };
        return { ...result, output: { ...output, tools: output.tools.slice(1) } };
      },
    }));
    expect(run).toMatchObject({
      ended: "ready_for_approval",
      readCorrectly: false,
      asExpected: false,
      attempts: ["pass"],
    });
  });

  it("uses up an attempt with an unusable design, and can still solve it", async () => {
    let calls = 0;
    const run = await play("books-48", (mock) => ({
      proposeDesign: async (request) =>
        ++calls === 1 ? { ok: true, output: {}, report } : mock.proposeDesign(request),
    }));
    expect(run).toMatchObject({ asExpected: true, attempts: ["invalid", "pass"] });
  });

  it("isn't right for stopping with the wrong questions open", async () => {
    const evalCase = find("books-48");
    const expected = { outcome: "needs_information" as const, missing: ["depthIn" as const] };
    const { run } = await playCase({ ...evalCase, expected }, mockModel(evalCase));
    expect(run.asExpected).toBe(false);
  });
});

describe("failed calls", () => {
  it.each<[FailureReason, string]>([
    ["invalid_output", "model_failure"],
    ["truncated", "model_failure"],
    ["refused", "model_failure"],
    ["authentication", "provider_error"],
    ["rate_limited", "provider_error"],
    ["unavailable", "provider_error"],
    ["timeout", "provider_error"],
    ["canceled", "provider_error"],
    ["invalid_request", "provider_error"],
    ["unknown", "provider_error"],
  ])("while reading, %s is a %s", async (reason, ended) => {
    const run = await play("books-48", () => ({ extractBrief: async () => fails(reason) }));
    expect(run).toMatchObject({ ended, reason, asExpected: false, attempts: [], callsWithoutCost: 1 });
  });

  it.each<[FailureReason, string]>([
    ["refused", "model_failure"],
    ["rate_limited", "provider_error"],
  ])("while designing, %s is a %s", async (reason, ended) => {
    const run = await play("books-48", () => ({ proposeDesign: async () => fails(reason) }));
    expect(run).toMatchObject({ ended, reason, asExpected: false, attempts: ["failed_call"] });
  });

  it("keep the calls that were paid for when our own code crashes", async () => {
    const run = await play("books-48", () => ({
      proposeDesign: () => Promise.reject(new Error("a bug")),
    }));
    expect(run).toMatchObject({ ended: "provider_error", reason: "runner_error", calls: 1 });
    expect(run.reportedCostUsd).toBeCloseTo(0.008, 10);
  });
});
