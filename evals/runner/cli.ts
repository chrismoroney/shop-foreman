import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { EFFORT } from "@/agent/claude/claude-provider";
import { MAX_OUTPUT_TOKENS } from "@/agent/claude/limits";
import { MAX_ATTEMPTS } from "@/agent/design-loop";
import { costCeilingUsd, usageCostUsd } from "@/agent/model-cost";
import type { ModelProvider } from "@/agent/provider";
import { charsPerToken, modelPrices, toolPromptTokens, type ModelPrice } from "@/data";
import { connectClaude, modelFrom, type ConfigError } from "@/server/claude";
import { evalCases } from "../cases";
import type { EvalCase } from "../schema";
import {
  ceilingUsd,
  estimateFromRuns,
  estimateFromSizes,
  MAX_RETRIES,
  mostCalls,
  pilotCases,
  type MeasuredEstimate,
} from "./estimate";
import { measure } from "./metrics";
import { MOCK_MODEL, mockModel } from "./mock-model";
import { dollars, reportLines } from "./report";
import { runCases } from "./run-cases";
import { readRealSummary, type Summary } from "./summary";

const DEFAULT_CONCURRENCY = 2;

const USAGE = `Usage: npm run eval -- [options]
  --yes              make the paid calls. Without it nothing is sent
  --mock             use a free stand-in for the model instead
  --pilot            run one case for each expected outcome and estimate a full run from their cost
  --cases <id,id>    run only these cases
  --limit <n>        run only the first n cases
  --concurrency <n>  cases to run at a time (default ${DEFAULT_CONCURRENCY})
  --max-cost <usd>   start no more cases once this much is spent`;

interface Options {
  yes: boolean;
  mock: boolean;
  pilot: boolean;
  cases: string[] | null;
  limit: number | null;
  concurrency: number;
  maxCostUsd: number | null;
}

/** Thrown for a mistake in the arguments. */
class UsageError extends Error {}

function readOptions(args: readonly string[]): Options {
  const flag = { type: "boolean", default: false } as const;
  const text = { type: "string" } as const;
  const { values } = parseArgs({
    args: [...args],
    options: {
      yes: flag,
      mock: flag,
      pilot: flag,
      cases: text,
      limit: text,
      concurrency: text,
      "max-cost": text,
    },
  });
  const number = (name: "limit" | "concurrency" | "max-cost", pattern: RegExp, kind: string) => {
    const value = values[name];
    if (value === undefined) return null;
    if (!pattern.test(value) || Number(value) === 0) {
      throw new UsageError(`--${name} has to be ${kind} above 0.`);
    }
    return Number(value);
  };
  const { yes, mock, pilot } = values;
  const cases = values.cases?.split(",").map((id) => id.trim()) ?? null;
  const limit = number("limit", /^\d+$/, "a whole number");
  if (pilot && (cases || limit !== null)) {
    throw new UsageError("--pilot picks its own cases, so it can't be used with --cases or --limit.");
  }
  return {
    yes,
    mock,
    pilot,
    cases,
    limit,
    concurrency: number("concurrency", /^\d+$/, "a whole number") ?? DEFAULT_CONCURRENCY,
    maxCostUsd: number("max-cost", /^\d+(\.\d+)?$/, "an amount in dollars"),
  };
}

function selectCases({ pilot, cases, limit }: Options): EvalCase[] {
  if (pilot) return pilotCases(evalCases);
  const unknown = cases?.filter((id) => !evalCases.some((evalCase) => evalCase.id === id)) ?? [];
  if (unknown.length > 0) throw new UsageError(`No case is called ${unknown.join(" or ")}.`);
  return evalCases
    .filter(({ id }) => cases === null || cases.includes(id))
    .slice(0, limit ?? undefined);
}

export interface CodeVersion {
  commit: string | null;
  uncommittedChanges: boolean | null;
}

/** Saved results don't count as changes, because they don't change what runs. */
function readCodeVersion(): CodeVersion {
  const git = (...args: string[]) =>
    execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    const changes = git("status", "--porcelain", "--", ".", ":(exclude)evals/results");
    return { commit: git("rev-parse", "HEAD"), uncommittedChanges: changes !== "" };
  } catch {
    return { commit: null, uncommittedChanges: null };
  }
}

const measuredLines = ({ parts }: MeasuredEstimate): string[] =>
  parts.map(
    ({ outcome, cases, averageUsd, measuredRuns }) =>
      `  ${cases} ${outcome} x ${dollars(averageUsd)}, the average of ${measuredRuns} measured run(s)`,
  );

/** The newest real run of this model and effort that covers every outcome needed. */
function findMeasured(resultsDir: string, model: string, cases: readonly EvalCase[]) {
  let files: string[];
  try {
    files = readdirSync(resultsDir).filter((name) => name.endsWith(".json"));
  } catch {
    return null; // Nothing has been saved yet.
  }
  for (const file of files.sort().reverse()) {
    const read = readRealSummary(readFileSync(join(resultsDir, file), "utf8"));
    if (!read.ok || read.summary.model !== model || read.summary.effort !== EFFORT) continue;
    const estimate = estimateFromRuns(read.summary.runs, cases);
    if (estimate) return { file, estimate };
  }
  return null;
}

/** Rounded up, so that a limit shown is never below the real one. */
const atMost = (usd: number): string => `$${(Math.ceil(usd * 100) / 100).toFixed(2)}`;
const count = (value: number): string => value.toLocaleString("en-US");

interface Plan {
  model: string;
  price: ModelPrice;
  cases: readonly EvalCase[];
  options: Options;
  resultsDir: string;
}

async function planLines({ model, price, cases, options, resultsDir }: Plan): Promise<string[]> {
  const sizes = await estimateFromSizes(model, cases);
  const measured = findMeasured(resultsDir, model, cases);
  const calls = cases.reduce((total, evalCase) => total + mostCalls(evalCase), 0);
  const perMillion = `$${price.inputUsdPerMTok} in and $${price.outputUsdPerMTok} out per million tokens, checked ${price.checkedOn}`;
  const estimate = measured
    ? [
        `Estimated cost: about ${atMost(measured.estimate.costUsd)}, from the real run in ${measured.file}:`,
        ...measuredLines(measured.estimate),
      ]
    : [
        `Estimated cost: about ${atMost(sizes.costUsd ?? 0)} BEFORE thinking, so expect to pay more.`,
        `  How: ${sizes.calls} calls, if every message is read right and the first design passes wherever one can.`,
        `  Played offline, their requests have ${count(sizes.inputChars)} characters and the right answers ${count(sizes.outputChars)}.`,
        `  At roughly ${charsPerToken.value} characters a token, plus ${toolPromptTokens.value} tokens a call that the API adds for tools,`,
        `  that is ${count(sizes.usage.inputTokens)} tokens in and ${count(sizes.usage.outputTokens)} out, at ${perMillion}.`,
        "  Left out: the model's thinking, which is billed as output, and extra attempts. Neither has",
        "  been measured. --pilot --yes measures both on a few cases.",
      ];

  const ceiling = ceilingUsd(model, cases) ?? 0;
  const { maxCostUsd, concurrency } = options;
  const running = cases
    .map((evalCase) => ceilingUsd(model, [evalCase]) ?? 0)
    .sort((a, b) => b - a)
    .slice(0, concurrency)
    .reduce((total, usd) => total + usd, 0);
  return [
    `Model: ${model}, ${EFFORT} effort`,
    `Cases: ${cases.length} of ${evalCases.length}, ${concurrency} at a time`,
    ...estimate,
    `Worst case: ${atMost(ceiling)}. That is ${calls} calls, each sent ${1 + MAX_RETRIES} times because of retries, at the size limits of a request and a reply.`,
    maxCostUsd === null
      ? "Cost cap: none. --max-cost sets one."
      : `Cost cap: no new case starts once ${dollars(maxCostUsd)} is spent. Cases that are running still finish, which in the worst case adds ${atMost(running)}.`,
  ];
}

type ProviderFor = (evalCase: EvalCase) => ModelProvider;
type EvalConnection = { ok: true; providerFor: ProviderFor } | { ok: false; error: ConfigError };

/** The only way from here to the paid API. */
function connectReal(env: EvalOptions["env"]): EvalConnection {
  const connection = connectClaude(env, { maxRetries: MAX_RETRIES });
  return connection.ok ? { ok: true, providerFor: () => connection.provider } : connection;
}

export interface EvalOptions {
  args: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  print: (line: string) => void;
  /** Aborting it starts no more cases, and still saves the summary. */
  signal?: AbortSignal;
  resultsDir?: string;
  now?: () => Date;
  codeVersion?: () => CodeVersion;
  /** Replaces the real connection in tests. A run that uses it is always marked as mock. */
  connect?: () => EvalConnection;
}

/** Runs the evals, and makes paid calls only with --yes. Returns the exit code. */
export async function runEval({
  args,
  env,
  print,
  signal,
  resultsDir = "evals/results",
  now = () => new Date(),
  codeVersion = readCodeVersion,
  connect,
}: EvalOptions): Promise<number> {
  if (env.CI !== undefined) {
    print("The evals never run in CI, and the CI environment variable is set. Nothing was sent.");
    return 1;
  }
  let options: Options;
  let cases: EvalCase[];
  try {
    options = readOptions(args);
    cases = selectCases(options);
  } catch (error) {
    print(error instanceof Error ? error.message : "The options can't be read.");
    print(USAGE);
    return 1;
  }

  const model = options.mock ? MOCK_MODEL : modelFrom(env);
  const price = modelPrices.find((entry) => entry.model === model) ?? null;
  let providerFor: ProviderFor = (evalCase) => mockModel(evalCase);
  if (options.mock) {
    print(`MOCK RUN of ${cases.length} cases. Nothing is sent and nothing is spent.`);
  } else {
    if (!price) {
      print(`Model: ${model}`);
      print("Its cost is unknown, because src/data/model-prices.ts has no price for it.");
      print("Nothing was sent. Add a sourced price first.");
      return 1;
    }
    for (const line of await planLines({ model, price, cases, options, resultsDir })) print(line);
    if (!options.yes) {
      print("Nothing was sent. Add --yes to make these paid calls.");
      return 0;
    }
    const connection = connect ? connect() : connectReal(env);
    if (!connection.ok) {
      print(`Nothing was sent. ${connection.error.message}`);
      return 1;
    }
    providerFor = connection.providerFor;
  }

  const mock = options.mock || connect !== undefined;
  const startedAt = now().toISOString();
  const stamp = `${startedAt.slice(0, 19).replaceAll(":", "-")}Z`;
  const name = `${mock ? "mock-" : ""}${stamp}${options.pilot ? "-pilot" : ""}`;
  const summaryDir = mock ? join(resultsDir, "mock") : resultsDir;
  const rawDir = join(resultsDir, "raw", name);
  // Before any call, so that a paid run can't end with nowhere to save. Fails if the run exists.
  mkdirSync(summaryDir, { recursive: true });
  mkdirSync(join(resultsDir, "raw"), { recursive: true });
  mkdirSync(rawDir);
  const version = codeVersion();

  // A call without a known cost may still have been billed, so the cap assumes the worst.
  const worstCallUsd = costCeilingUsd(model, 1 + MAX_RETRIES) ?? 0;
  let done = 0;
  const { runs, notStarted, stoppedBy } = await runCases({
    cases,
    providerFor,
    concurrency: options.concurrency,
    maxCostUsd: options.maxCostUsd,
    spendingOf: (report) =>
      options.mock ? 0 : (usageCostUsd(report.model, report.usage) ?? worstCallUsd),
    signal,
    onFinished: (transcript, spentUsd) => {
      const { run, crash } = transcript;
      const result = run.ended === "provider_error" ? "not scored" : run.asExpected ? "right" : "WRONG";
      const reason = run.reason ? ` (${run.reason})` : "";
      done += 1;
      print(
        `[${done}/${cases.length}] ${run.caseId}: ${run.ended}${reason}, ${result}${options.mock ? "" : `, ${dollars(spentUsd)} so far`}`,
      );
      if (crash !== null) print(crash);
      writeFileSync(join(rawDir, `${run.caseId}.json`), JSON.stringify(transcript, null, 2));
    },
  });

  const summary: Summary = {
    version: 1,
    mock,
    startedAt,
    finishedAt: now().toISOString(),
    model,
    effort: options.mock ? null : EFFORT,
    ...version,
    settings: {
      pilot: options.pilot,
      cases: options.cases,
      limit: options.limit,
      concurrency: options.concurrency,
      maxCostUsd: options.maxCostUsd,
      maxAttempts: MAX_ATTEMPTS,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      maxRetries: MAX_RETRIES,
    },
    prices: price && {
      checkedOn: price.checkedOn,
      inputUsdPerMTok: price.inputUsdPerMTok,
      outputUsdPerMTok: price.outputUsdPerMTok,
      source: price.source.url,
    },
    casesInSet: evalCases.length,
    notStarted,
    stoppedBy,
    metrics: measure(runs),
    runs,
  };
  const file = join(summaryDir, `${name}.json`);
  writeFileSync(file, `${JSON.stringify(summary, null, 2)}\n`, { flag: "wx" });

  print("");
  for (const line of reportLines(summary)) print(line);
  if (notStarted.length > 0) print(`Not started (${stoppedBy}): ${notStarted.join(", ")}`);
  if (stoppedBy === "runner_error") print("The runner had an error and stopped early.");
  if (options.pilot) {
    const full = estimateFromRuns(runs, evalCases);
    print("");
    if (full) {
      print(`Estimated cost of a full run: about ${atMost(full.costUsd)}, scaled up from this pilot:`);
      for (const line of measuredLines(full)) print(line);
      print("One case stands in for all others like it, so this is rough.");
    } else {
      print("Estimated cost of a full run: unknown, because the pilot has no known cost for some outcome.");
    }
  }
  print(`Summary: ${file}`);
  print(`Transcripts: ${rawDir}`);
  return stoppedBy === "runner_error" ? 1 : 0;
}
