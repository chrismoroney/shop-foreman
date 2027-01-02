import type { CallReport, ModelProvider, ProviderResult } from "@/agent/provider";
import { readings } from "../../tests/evals/readings";
import { makeDesign, referenceDesigns } from "../../tests/evals/reference-designs";
import type { EvalCase } from "../schema";

export const MOCK_MODEL = "mock";

/** For a case that can't be solved. No design passes those, so any whole board will do. */
const unsolvable = { materialId: "douglas-fir-coast", stockId: "2x12", strips: 1 };

/**
 * Stands in for a model that is always right, using the answers that prove the
 * cases. With it, every case has to end as expected, so anything else is a bug
 * in the runner. The answers stay on this machine: no real model is given them.
 */
export function mockModel(
  evalCase: EvalCase,
  report: CallReport = { model: MOCK_MODEL, latencyMs: 0, usage: null },
): ModelProvider {
  const left = [...(readings[evalCase.id] ?? [])];
  const reply = (output: unknown): ProviderResult => ({ ok: true, output, report });
  return {
    async extractBrief() {
      const reading = left.shift();
      if (!reading) throw new Error(`The mock has no more readings for ${evalCase.id}.`);
      return reply(reading);
    },
    async proposeDesign({ brief }) {
      const rodsIn = brief.studPositionsIn ?? [];
      const reference = referenceDesigns[evalCase.id] ?? { ...unsolvable, rodsIn };
      const { revision: _revision, ...proposal } = makeDesign(brief, reference);
      return reply(proposal);
    },
  };
}
