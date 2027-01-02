import { runDesignLoop, type LoopOutcome } from "@/agent/design-loop";
import { ScriptedProvider } from "../support/scripted-provider";
import { checkData } from "@/data";
import type { ReviewInput } from "@/domain/run-checks";
import { finishBrief, type FinishedBrief } from "@/domain/intake";
import type { Design, ProjectBrief } from "@/domain/schema";
import { converse as play } from "../../evals/conversation";
import type { EvalCase } from "../../evals/schema";
import { readings } from "./readings";

export interface ProvenConversation {
  finished: FinishedBrief;
  rejected: string[];
  unusedReplies: number;
  unusedReadings: number;
}

/** Plays a case's messages through the real intake, with the hand-written readings as the model. */
export async function converse(evalCase: EvalCase): Promise<ProvenConversation> {
  const script = readings[evalCase.id] ?? [];
  const provider = new ScriptedProvider(
    script.map((output) => ({ job: "extractBrief" as const, output })),
  );
  const { draft, rejected, unusedReplies, failure } = await play(provider, evalCase);
  if (failure) throw new Error(`${evalCase.id}: ${failure.detail}`);
  return {
    finished: finishBrief(draft),
    rejected: rejected.map(({ field, reason }) => `${field}: ${reason}`),
    unusedReplies,
    unusedReadings: script.length - provider.requests.length,
  };
}

export function expectedBrief({ id, expected }: EvalCase): ProjectBrief {
  if (expected.outcome === "needs_information") throw new Error(`${id} never gets a brief`);
  return expected.brief;
}

export const reviewOf = (evalCase: EvalCase, design: Design): ReviewInput => ({
  ...checkData,
  design,
  brief: expectedBrief(evalCase),
  hardware: evalCase.hardware ? [evalCase.hardware] : [],
});

/** Runs the real loop with a model that always gives the same design. */
export function loopOn(evalCase: EvalCase, design: Design): Promise<LoopOutcome> {
  const { revision: _revision, ...output } = design;
  const reply = { job: "proposeDesign" as const, output };
  return runDesignLoop(new ScriptedProvider([reply, reply, reply, reply]), {
    brief: expectedBrief(evalCase),
    hardware: evalCase.hardware,
    data: checkData,
  });
}
