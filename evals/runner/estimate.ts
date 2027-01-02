import type Anthropic from "@anthropic-ai/sdk";
import { ClaudeProvider } from "@/agent/claude/claude-provider";
import { MAX_ATTEMPTS } from "@/agent/design-loop";
import { costCeilingUsd, usageCostUsd } from "@/agent/model-cost";
import type { ModelProvider, TokenUsage } from "@/agent/provider";
import { charsPerToken, toolPromptTokens } from "@/data";
import type { EvalCase } from "../schema";
import { ExpectedOutcome, isScored, runCostUsd, type CaseRun } from "./case-run";
import { mockModel } from "./mock-model";
import { playCase } from "./play-case";

/** What the SDK does by default, and so what the app does. */
export const MAX_RETRIES = 2;

/** Reading the first message and every follow-up, then every attempt. */
export const mostCalls = ({ followUps }: EvalCase): number => 1 + followUps.length + MAX_ATTEMPTS;

/** The most these cases can cost if every call is sent again each time it can be. Null without a price. */
export function ceilingUsd(model: string, cases: readonly EvalCase[]): number | null {
  const calls = cases.reduce((total, evalCase) => total + mostCalls(evalCase), 0);
  return costCeilingUsd(model, calls * (1 + MAX_RETRIES));
}

export interface SizeEstimate {
  calls: number;
  inputChars: number;
  outputChars: number;
  usage: TokenUsage;
  /** Leaves out thinking and extra attempts, which nobody has measured yet. Null without a price. */
  costUsd: number | null;
}

/**
 * Plays the cases against the mock and measures the requests that the real
 * adapter would have sent. Its client only keeps the size, so nothing leaves.
 */
export async function estimateFromSizes(
  model: string,
  cases: readonly EvalCase[],
): Promise<SizeEstimate> {
  let calls = 0;
  let inputChars = 0;
  let outputChars = 0;
  const client = {
    messages: {
      create: async (params: unknown) => {
        calls += 1;
        inputChars += JSON.stringify(params).length;
        throw new Error("Measured, not sent.");
      },
    },
  } as unknown as Pick<Anthropic, "messages">;
  const claude = new ClaudeProvider(client, model);

  for (const evalCase of cases) {
    const mock = mockModel(evalCase);
    const measured: ModelProvider = {
      async extractBrief(request) {
        await claude.extractBrief(request);
        return mock.extractBrief(request);
      },
      async proposeDesign(request) {
        await claude.proposeDesign(request);
        return mock.proposeDesign(request);
      },
    };
    const { calls: played } = await playCase(evalCase, measured);
    for (const { result } of played) {
      if (result.ok) outputChars += JSON.stringify(result.output).length;
    }
  }
  const usage = {
    inputTokens: Math.ceil(inputChars / charsPerToken.value + calls * toolPromptTokens.value),
    outputTokens: Math.ceil(outputChars / charsPerToken.value),
  };
  return { calls, inputChars, outputChars, usage, costUsd: usageCostUsd(model, usage) };
}

export interface MeasuredEstimate {
  costUsd: number;
  parts: { outcome: ExpectedOutcome; cases: number; averageUsd: number; measuredRuns: number }[];
}

/**
 * Scales measured costs up to other cases. It goes outcome by outcome, because
 * a case that can't be solved uses every attempt and costs more. Null if any
 * outcome that is needed has no run with a known cost.
 */
export function estimateFromRuns(
  runs: readonly CaseRun[],
  cases: readonly EvalCase[],
): MeasuredEstimate | null {
  const parts: MeasuredEstimate["parts"] = [];
  for (const outcome of ExpectedOutcome.options) {
    const needed = cases.filter(({ expected }) => expected.outcome === outcome).length;
    if (needed === 0) continue;
    // A run that a provider error cut short would look too cheap.
    const costs = runs
      .filter((run) => run.expected === outcome && isScored(run))
      .map(runCostUsd)
      .filter((cost) => cost !== null);
    if (costs.length === 0) return null;
    const averageUsd = costs.reduce((total, cost) => total + cost, 0) / costs.length;
    parts.push({ outcome, cases: needed, averageUsd, measuredRuns: costs.length });
  }
  const costUsd = parts.reduce((total, part) => total + part.cases * part.averageUsd, 0);
  return { costUsd, parts };
}

/** One case for each expected outcome, so that a pilot can be scaled up. */
export const pilotCases = (cases: readonly EvalCase[]): EvalCase[] =>
  ExpectedOutcome.options.flatMap(
    (outcome) => cases.find(({ expected }) => expected.outcome === outcome) ?? [],
  );
