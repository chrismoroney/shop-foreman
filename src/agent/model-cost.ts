import { modelPrices } from "@/data";
import { MAX_OUTPUT_TOKENS, MAX_REQUEST_BYTES } from "./claude/limits";
import type { CallReport, TokenUsage } from "./provider";

const TOKENS_PER_MTOK = 1_000_000;

/** What the reported tokens cost at list price. Null if the model has no price here or the usage is unknown. */
export function usageCostUsd(model: string, usage: TokenUsage | null): number | null {
  const price = modelPrices.find((entry) => entry.model === model);
  if (!price || !usage) return null;
  const { inputTokens, outputTokens } = usage;
  return (
    (inputTokens * price.inputUsdPerMTok + outputTokens * price.outputUsdPerMTok) / TOKENS_PER_MTOK
  );
}

/** Null if any call's cost is unknown, because a partial total would look too cheap. */
export function totalCostUsd(reports: readonly Pick<CallReport, "model" | "usage">[]): number | null {
  return reports.reduce<number | null>((total, { model, usage }) => {
    const cost = usageCostUsd(model, usage);
    return total === null || cost === null ? null : total + cost;
  }, 0);
}

/** For the instructions that the API adds to a request with tools. Its docs give 285 tokens for Opus 5.6. */
const ADDED_INPUT_TOKENS = 2_000;

/**
 * The most that this many calls can cost, if each is sent once. Counts a whole
 * token for every byte allowed in a request, and real text needs fewer. Null
 * if the model has no price here.
 */
export function costCeilingUsd(model: string, calls: number): number | null {
  const inputTokens = calls * (MAX_REQUEST_BYTES + ADDED_INPUT_TOKENS);
  return usageCostUsd(model, { inputTokens, outputTokens: calls * MAX_OUTPUT_TOKENS });
}
