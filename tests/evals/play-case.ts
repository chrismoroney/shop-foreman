import { runDesignLoop, type LoopOutcome } from "@/agent/design-loop";
import { extractBrief } from "@/agent/extract-brief";
import { ScriptedProvider } from "@/agent/scripted-provider";
import { checkData } from "@/data";
import type { ReviewInput } from "@/domain/run-checks";
import {
  emptyDraft,
  finishBrief,
  missingEssentials,
  type DraftBrief,
  type FinishedBrief,
  type MissingEssential,
} from "@/domain/intake";
import type { Design, ProjectBrief } from "@/domain/schema";
import { nextReply } from "../../evals/conversation";
import type { EvalCase, FollowUp } from "../../evals/schema";
import { readings } from "./readings";

export interface Conversation {
  draft: DraftBrief;
  finished: FinishedBrief;
  rejected: string[];
  unusedReplies: number;
  unusedReadings: number;
}

/** Plays a case's messages through the real intake, with the hand-written readings as the model. */
export async function converse(evalCase: EvalCase): Promise<Conversation> {
  const script = readings[evalCase.id] ?? [];
  const provider = new ScriptedProvider(
    script.map((output) => ({ job: "extractBrief" as const, output })),
  );
  const unused = [...evalCase.followUps];
  const rejected: string[] = [];
  let draft = emptyDraft;

  const send = async (message: string, asked: MissingEssential | null) => {
    const read = await extractBrief(provider, { message, draft, asked });
    if (!read.ok) throw new Error(`${evalCase.id}: ${read.failure.detail}`);
    draft = read.draft;
    rejected.push(...read.rejected.map(({ field, reason }) => `${field}: ${reason}`));
  };

  await send(evalCase.message, null);
  for (;;) {
    const next: { asked: MissingEssential; reply: FollowUp } | null = nextReply(
      unused,
      missingEssentials(draft),
    );
    if (!next) break;
    unused.splice(unused.indexOf(next.reply), 1);
    await send(next.reply.message, next.asked);
  }
  return {
    draft,
    finished: finishBrief(draft),
    rejected,
    unusedReplies: unused.length,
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
