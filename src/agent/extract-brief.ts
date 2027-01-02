import { recordAnswers, type DraftBrief, type MissingEssential } from "@/domain/intake";
import { BriefExtraction } from "./brief-extraction";
import { parseOutput } from "./parse-output";
import type { CallOptions, CallReport, ModelProvider, ProviderFailure } from "./provider";
import { verifyExtraction, type RejectedClaim } from "./verify-extraction";

export const MAX_MESSAGE_CHARS = 4_000;

export interface ExtractBriefInput {
  message: string;
  draft: DraftBrief;
  /** The question the message replies to, or null for a first or unprompted message. */
  asked: MissingEssential | null;
}

export type ExtractBriefOutcome =
  | { ok: true; draft: DraftBrief; rejected: RejectedClaim[]; report: CallReport }
  /** The draft is unchanged. */
  | { ok: false; draft: DraftBrief; failure: ProviderFailure; report: CallReport };

/** One chat message: the model finds answers, and code verifies them before any reach the draft. */
export async function extractBrief(
  provider: ModelProvider,
  { message, draft, asked }: ExtractBriefInput,
  options?: CallOptions,
): Promise<ExtractBriefOutcome> {
  const question = asked && { field: asked.field, question: asked.question };
  const result = parseOutput(
    await provider.extractBrief({ message, asked: question }, options),
    BriefExtraction,
  );
  if (!result.ok) return { ...result, draft };
  const { answers, rejected } = verifyExtraction(message, result.output, asked?.field ?? null);
  return { ok: true, draft: recordAnswers(draft, answers), rejected, report: result.report };
}
