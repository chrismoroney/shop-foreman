import type { RejectedClaim } from "@/agent/verify-extraction";
import type { FinalPlan, PlanRequest } from "@/approval/final-plan";
import type { DraftBrief, MissingEssential } from "@/domain/intake";
import type { RunAttempt, RunEnding } from "./session";

/** What the page needs done elsewhere. The server does it with a real model, and the demo with a script. */
export interface Backend {
  readMessage(input: ReadMessageInput, signal: AbortSignal): Promise<ReadMessageResult>;
  /** Reports progress as it happens, and returns how the run ended. */
  design(
    draft: DraftBrief,
    onProgress: (progress: DesignProgress) => void,
    signal: AbortSignal,
  ): Promise<RunEnding>;
  /** Has the server check an approved revision again and write its final plan. Free: no model is involved. */
  finalPlan(request: PlanRequest, signal: AbortSignal): Promise<FinalPlanResult>;
}

export interface ReadMessageInput {
  message: string;
  draft: DraftBrief;
  asked: MissingEssential | null;
}

export type ReadMessageResult =
  | { ok: true; draft: DraftBrief; rejected: RejectedClaim[] }
  /** In plain words. */
  | { ok: false; message: string };

export type FinalPlanResult =
  | { ok: true; plan: FinalPlan }
  /** In plain words. */
  | { ok: false; message: string };

export type DesignProgress =
  | { type: "attempt_started"; attempt: number; maxAttempts: number }
  | { type: "attempt_finished"; attempt: RunAttempt };
