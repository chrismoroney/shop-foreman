import { describe, expect, it } from "vitest";
import { extractBrief } from "@/agent/extract-brief";
import { proposeDesign } from "@/agent/propose-design";
import { ScriptedProvider } from "../support/scripted-provider";
import { lumberStock, woodMaterials } from "@/data";
import { emptyDraft, missingEssentials } from "@/domain/intake";
import { sampleBrief, sampleDesign } from "@/domain/sample";
import { extraction } from "../support/extraction";

const report = { model: "test-model", latencyMs: 12, usage: { inputTokens: 300, outputTokens: 40 } };

describe("extractBrief", () => {
  it("records verified answers, rejects an invented load and asks for the rest", async () => {
    const message = "A 4 ft shelf, 10 in deep, for heavy board games";
    const provider = new ScriptedProvider([
      {
        job: "extractBrief",
        output: extraction({
          lengthIn: [{ value: 48, quote: "4 ft" }],
          depthIn: [{ value: 10, quote: "10 in" }],
          loadLb: [{ value: 200, quote: "heavy board games" }],
        }),
        report,
      },
    ]);
    const outcome = await extractBrief(provider, { message, draft: emptyDraft, asked: null });
    expect(outcome).toMatchObject({
      ok: true,
      report,
      draft: { lengthIn: { value: 48, quote: "4 ft" }, load: { status: "unanswered" } },
      rejected: [{ field: "load", quote: "heavy board games", reason: "number_not_in_quote" }],
    });
    expect(missingEssentials(outcome.draft)[0]?.field).toBe("load");
    expect(provider.requests).toEqual([{ job: "extractBrief", request: { message, asked: null } }]);
  });

  it("asks again after two different lengths, then takes the reply", async () => {
    const provider = new ScriptedProvider([
      {
        job: "extractBrief",
        output: extraction({
          lengthIn: [{ value: 48, quote: "48 in long" }, { value: 60, quote: "60 in" }],
        }),
      },
      { job: "extractBrief", output: extraction({ lengthIn: [{ value: 60, quote: "60" }] }) },
    ]);
    const first = await extractBrief(provider, {
      message: "It is 48 in long. The length is 60 in.",
      draft: emptyDraft,
      asked: null,
    });
    const [asked] = missingEssentials(first.draft);
    expect(asked).toMatchObject({ field: "lengthIn", reason: "conflict" });
    const second = await extractBrief(provider, { message: "60", draft: first.draft, asked: asked! });
    expect(second.draft.lengthIn).toEqual({ status: "answered", value: 60, quote: "60" });
  });

  it("takes 'don't know' for the question that was asked", async () => {
    const asked = missingEssentials(emptyDraft).find(({ field }) => field === "studPositionsIn")!;
    const quote = "No idea";
    const provider = new ScriptedProvider([
      { job: "extractBrief", output: extraction({ unknown: [{ field: asked.field, quote }] }) },
    ]);
    const { draft } = await extractBrief(provider, { message: quote, draft: emptyDraft, asked });
    expect(draft.studPositionsIn).toEqual({ status: "unknown" });
    expect(missingEssentials(draft).map(({ field }) => field)).not.toContain("studPositionsIn");
  });

  it.each([
    ["prose", "The shelf is 48 in long."],
    ["an extra field", { ...extraction(), verdict: "pass" }],
    ["a claim with no quote", { ...extraction(), lengthIn: [{ value: 48 }] }],
  ])("returns a typed failure for %s and keeps the draft", async (_name, output) => {
    const provider = new ScriptedProvider([{ job: "extractBrief", output, report }]);
    const outcome = await extractBrief(provider, { message: "48", draft: emptyDraft, asked: null });
    expect(outcome).toMatchObject({ ok: false, failure: { reason: "invalid_output" }, report });
    expect(outcome.draft).toBe(emptyDraft);
  });

  it("passes on a provider's own failure", async () => {
    const failure = { reason: "rate_limited", detail: "try later" } as const;
    const provider = new ScriptedProvider([{ job: "extractBrief", failure }]);
    const outcome = await extractBrief(provider, { message: "48", draft: emptyDraft, asked: null });
    expect(outcome).toMatchObject({ ok: false, failure });
  });
});

describe("proposeDesign", () => {
  const request = {
    brief: sampleBrief,
    hardware: null,
    materials: woodMaterials,
    stock: lumberStock,
    revise: null,
  };
  const { revision: _revision, ...proposal } = sampleDesign;

  it("returns a parsed proposal", async () => {
    const provider = new ScriptedProvider([{ job: "proposeDesign", output: proposal }]);
    expect(await proposeDesign(provider, request)).toMatchObject({ ok: true, output: proposal });
  });

  it("rejects a proposal that carries its own rating", async () => {
    const output = { ...proposal, loadRatingLb: 500 };
    const provider = new ScriptedProvider([{ job: "proposeDesign", output }]);
    expect(await proposeDesign(provider, request)).toMatchObject({
      ok: false,
      failure: { reason: "invalid_output" },
    });
  });
});

describe("ScriptedProvider", () => {
  it("throws when a test calls it out of turn", async () => {
    const provider = new ScriptedProvider([{ job: "proposeDesign", output: {} }]);
    await expect(provider.extractBrief({ message: "48", asked: null })).rejects.toThrow(
      "script expected proposeDesign, got extractBrief",
    );
  });
});
