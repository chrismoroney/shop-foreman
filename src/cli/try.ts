import type { ClientOptions } from "@anthropic-ai/sdk";
import { MAX_ATTEMPTS, runDesignLoop, type Attempt } from "@/agent/design-loop";
import { extractBrief } from "@/agent/extract-brief";
import { costCeilingUsd, totalCostUsd } from "@/agent/model-cost";
import type { CallReport, ProviderFailure } from "@/agent/provider";
import { checkData } from "@/data";
import { emptyDraft, finishBrief } from "@/domain/intake";
import { statusWords } from "@/format";
import { connectClaude, modelFrom } from "@/server/claude";

const USAGE = 'Usage: npm run try -- "<what you want to build>" [--yes]';

const dollars = (usd: number | null): string => (usd === null ? "unknown" : `$${usd.toFixed(4)}`);
/** Rounded up, so that the ceiling shown is never below the real one. */
const ceilingDollars = (usd: number): string => `$${(Math.ceil(usd * 100) / 100).toFixed(2)}`;

const failureLine = ({ reason, detail }: ProviderFailure): string => `Failed (${reason}): ${detail}`;

function callLine({ model, latencyMs, usage }: CallReport): string {
  const tokens = usage ? `${usage.inputTokens} in, ${usage.outputTokens} out` : "tokens not reported";
  return `  ${model}, ${(latencyMs / 1000).toFixed(1)} s, ${tokens}`;
}

function attemptLines(attempt: Attempt): string[] {
  const head = `Design attempt ${attempt.attempt} of ${MAX_ATTEMPTS}`;
  if (attempt.status === "provider_failure") return [head, `  ${failureLine(attempt.failure)}`];
  if (attempt.status === "invalid") {
    const issues = attempt.issues.map(({ path, message }) => `  ${path || "reply"}: ${message}`);
    return [`${head}: not a usable design`, ...issues];
  }
  const open = attempt.results.filter(({ status }) => status !== "pass");
  return [
    `${head}: ${statusWords[attempt.verdict.status]}`,
    ...open.map(({ status, label }) => `  ${statusWords[status]}: ${label}`),
  ];
}

export interface TryOptions {
  args: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  print: (line: string) => void;
  /** Replaced in tests. */
  fetch?: NonNullable<ClientOptions["fetch"]>;
}

/** One message through intake and, if nothing is left to ask, the design loop. Returns the exit code. */
export async function runTry({ args, env, print, fetch }: TryOptions): Promise<number> {
  const message = args.filter((arg) => !arg.startsWith("--")).join(" ").trim();
  const flags = args.filter((arg) => arg.startsWith("--"));
  if (message === "" || flags.some((flag) => flag !== "--yes")) {
    print(USAGE);
    return 1;
  }

  const model = modelFrom(env);
  const ceiling = costCeilingUsd(model, 1 + MAX_ATTEMPTS);
  print(`Request: ${message}`);
  print(`Model: ${model}`);
  print(`Calls: 1 to read the request, then up to ${MAX_ATTEMPTS} to design it if nothing is missing.`);
  if (ceiling === null) {
    print("Cost ceiling: unknown, because src/data/model-prices.ts has no price for this model.");
    print("Nothing was sent. Add a sourced price first.");
    return 1;
  }
  print(`Cost ceiling: ${ceilingDollars(ceiling)} at list price. Each call is sent once, with no retries.`);
  if (!flags.includes("--yes")) {
    print("Nothing was sent. Add --yes to make these paid calls.");
    return 0;
  }

  const connection = connectClaude(env, { maxRetries: 0, ...(fetch && { fetch }) });
  if (!connection.ok) {
    print(`Nothing was sent. ${connection.error.message}`);
    return 1;
  }
  const { provider } = connection;

  print("");
  print("Reading the request");
  const intake = await extractBrief(provider, { message, draft: emptyDraft, asked: null });
  print(callLine(intake.report));
  if (!intake.ok) {
    print(`  ${failureLine(intake.failure)}`);
    print(`Cost: ${dollars(totalCostUsd([intake.report]))}`);
    return 1;
  }
  for (const [field, answer] of Object.entries(intake.draft)) {
    if (answer.status === "answered") print(`  ${field}: ${JSON.stringify(answer.value)}`);
    if (answer.status === "unknown") print(`  ${field}: you don't know`);
  }
  for (const { field, quote, reason } of intake.rejected) {
    print(`  Rejected ${field} from "${quote}": ${reason}`);
  }

  const finished = finishBrief(intake.draft);
  if (!finished.ok) {
    print("Still to ask, so no design was requested:");
    for (const { question } of finished.missing) print(`  ${question}`);
    print(`Cost: ${dollars(totalCostUsd([intake.report]))}`);
    return 0;
  }

  const outcome = await runDesignLoop(
    provider,
    { brief: finished.brief, hardware: finished.hardware, data: checkData },
    {
      onEvent: (event) => {
        if (event.type !== "attempt_finished") return;
        for (const line of attemptLines(event.attempt)) print(line);
        print(callLine(event.attempt.report));
      },
    },
  );
  print(`Result: ${outcome.status}`);
  if ("design" in outcome) print(JSON.stringify(outcome.design, null, 2));
  for (const line of outcome.unresolved) print(`  ${line}`);
  const reports = [intake.report, ...outcome.attempts.map(({ report }) => report)];
  print(`Cost: ${dollars(totalCostUsd(reports))}`);
  return outcome.status === "provider_failure" ? 1 : 0;
}
