import type { MissingEssential } from "@/domain/intake";
import type {
  CheckId,
  Design,
  Hardware,
  LumberStock,
  ProjectBrief,
  WoodMaterial,
} from "@/domain/schema";

/**
 * What a language model has to do for this app, and nothing about which one it
 * is. An adapter for a vendor's SDK translates to and from these types, and
 * none of the SDK's own types may appear here.
 */
export interface ModelProvider {
  /** Finds answers in one chat message. The output should match BriefExtraction. */
  extractBrief(request: ExtractBriefRequest, options?: CallOptions): Promise<ProviderResult>;
  /** Proposes a design, or revises one. The output should match DesignProposal. */
  proposeDesign(request: ProposeDesignRequest, options?: CallOptions): Promise<ProviderResult>;
}

export interface CallOptions {
  signal?: AbortSignal;
}

export interface ExtractBriefRequest {
  /** The user's message, unchanged. Every quote has to come from it. */
  message: string;
  /** The question the user is replying to, so that a bare "48" makes sense. */
  asked: Pick<MissingEssential, "field" | "question"> | null;
}

export interface ProposeDesignRequest {
  brief: ProjectBrief;
  /** Null if the user doesn't know their hardware. */
  hardware: Hardware | null;
  /** The only woods and boards a design may use. */
  materials: readonly WoodMaterial[];
  stock: readonly LumberStock[];
  /** Null for a first proposal. */
  revise: RevisionRequest | null;
}

export interface RevisionRequest {
  /** The latest design that could be read, or null if none could. */
  design: Design | null;
  /** What was wrong with the latest reply, and with the design above. Never empty. */
  problems: RevisionProblem[];
}

/** Why a proposal was turned down, in fields and not prose. See docs/decisions/0006. */
export type RevisionProblem =
  /** The latest reply didn't match the schema, so it was never checked. */
  | ({ kind: "invalid_output" } & SchemaIssue)
  | {
      kind: "check_failed";
      checkId: CheckId;
      actual: number;
      limit: number;
      unit: string;
      suggestion: string;
    }
  /** A check couldn't be calculated because of the design. Lists only what a new design can fix. */
  | { kind: "check_unverified"; checkId: CheckId; missing: string[] };

export interface SchemaIssue {
  /** For example "parts.0.grain". Empty for the reply as a whole. */
  path: string;
  message: string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

/** Reported for failed calls too, because they can still cost money. */
export interface CallReport {
  model: string;
  latencyMs: number;
  /** Null if the provider didn't say. Never an estimate. */
  usage: TokenUsage | null;
}

export type FailureReason =
  | "authentication"
  | "rate_limited"
  | "unavailable"
  | "timeout"
  | "canceled"
  | "refused"
  /** The model stopped at its output limit, so the output is incomplete. */
  | "truncated"
  /** The output doesn't match the schema. */
  | "invalid_output"
  /** The provider rejected the request itself. */
  | "invalid_request"
  | "unknown";

export interface ProviderFailure {
  reason: FailureReason;
  /** For logs and for telling the model what to fix. Must not contain secrets. */
  detail: string;
  /** For invalid_output, one entry per thing the schema rejected. */
  issues?: SchemaIssue[];
}

/**
 * Providers return failures instead of throwing them. Output is `unknown` on
 * purpose: it is untrusted until our code has parsed it.
 */
export type ProviderResult<T = unknown> =
  | { ok: true; output: T; report: CallReport }
  | { ok: false; failure: ProviderFailure; report: CallReport };

