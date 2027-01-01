import { describe, expect, it } from "vitest";
import { runTry } from "@/cli/try";
import { workedExample } from "@/demo/worked-example";
import { extraction } from "../support/extraction";
import { FAKE_KEY, fakeFetch, httpError, toolReply } from "../support/fake-claude";

const env = { ANTHROPIC_API_KEY: FAKE_KEY };

async function run(args: string[], change: object = {}, ...replies: Parameters<typeof fakeFetch>) {
  const { fetch, sent } = fakeFetch(...replies);
  const lines: string[] = [];
  const code = await runTry({ args, env: { ...env, ...change }, print: (line) => lines.push(line), fetch });
  const output = lines.join("\n");
  expect(output).not.toContain(FAKE_KEY);
  return { code, output, sent };
}

describe("without --yes", () => {
  it("prints the calls and the ceiling, and sends nothing", async () => {
    const { code, output, sent } = await run(["a 48 in shelf"]);
    expect(code).toBe(0);
    expect(output).toContain("Request: a 48 in shelf");
    expect(output).toContain("Model: claude-opus-5-6");
    expect(output).toContain("Calls: 1 to read the request, then up to 4");
    expect(output).toContain("Cost ceiling: $2.44");
    expect(output).toContain("Nothing was sent.");
    expect(sent).toHaveLength(0);
  });
});

describe("sends nothing", () => {
  it.each<[string, string[], object, RegExp]>([
    ["without a request", ["--yes"], {}, /^Usage/],
    ["with an unknown flag", ["a shelf", "--yes", "--fast"], {}, /^Usage/],
    ["without a key", ["a shelf", "--yes"], { ANTHROPIC_API_KEY: undefined }, /No Claude API key/],
    ["without a price", ["a shelf", "--yes"], { SHOP_FOREMAN_MODEL: "other" }, /ceiling: unknown/],
  ])("%s", async (_name, args, change, words) => {
    const { code, output, sent } = await run(args, change);
    expect(code).toBe(1);
    expect(output).toMatch(words);
    expect(sent).toHaveLength(0);
  });
});

describe("with --yes", () => {
  it("stops after one call if questions are left", async () => {
    const claims = extraction({ lengthIn: [{ value: 48, quote: "48 in" }] });
    const reply = toolReply("submit_brief_answers", claims);
    const { code, output, sent } = await run(["48 in long", "--yes"], {}, reply);
    expect(code).toBe(0);
    expect(output).toContain("lengthIn: 48");
    expect(output).toContain("How deep should the shelf be");
    expect(output).toContain("Cost: $0.0080");
    expect(sent).toHaveLength(1);
  });

  it("doesn't retry, so the ceiling holds", async () => {
    const { code, output, sent } = await run(["x", "--yes"], {}, httpError(529, "overloaded_error"));
    expect(code).toBe(1);
    expect(output).toContain("Failed (unavailable): HTTP 529, overloaded_error");
    expect(output).toContain("Cost: unknown");
    expect(sent).toHaveLength(1);
  });

  it("goes on to the design when nothing is missing", async () => {
    const message =
      "48 in long and 11.25 in deep for 160 lb. No tools. I don't know the studs, the hardware or my budget.";
    const quote = "I don't know the studs, the hardware or my budget";
    const claims = extraction({
      lengthIn: [{ value: 48, quote: "48 in" }],
      depthIn: [{ value: 11.25, quote: "11.25 in" }],
      loadLb: [{ value: 160, quote: "160 lb" }],
      noTools: [{ quote: "No tools" }],
      unknown: (["studPositionsIn", "hardwareName", "budgetUsd"] as const).map((field) => ({
        field,
        quote,
      })),
    });
    const { revision: _revision, ...design } = workedExample(0.75).design;
    const { code, output, sent } = await run(
      [message, "--yes"],
      {},
      toolReply("submit_brief_answers", claims),
      toolReply("submit_design", design),
    );
    expect(code).toBe(0);
    expect(output).toContain("Design attempt 1 of 4: Can't verify");
    expect(output).toContain("Result: cannot_verify");
    expect(output).toContain("Cost: $0.0160");
    expect(sent).toHaveLength(2);
  });
});
