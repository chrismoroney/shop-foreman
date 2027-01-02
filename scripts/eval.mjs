// Runs the evals. Makes paid calls to the Claude API only with --yes. Without
// it, this prints what it would call and what that could cost.
import { existsSync } from "node:fs";
import { withModule } from "./load-module.mjs";

// The mock needs no settings, and CI must never see a key. The file also holds the model's name.
const settings = ".env.local";
const needsSettings = !process.argv.includes("--mock") && process.env.CI === undefined;
if (needsSettings && existsSync(settings)) process.loadEnvFile(settings);

// The first Ctrl+C lets running cases finish and saves the summary. The second quits at once.
const interrupt = new AbortController();
process.once("SIGINT", () => {
  console.log("Starting no more cases. Press Ctrl+C again to quit without a summary.");
  interrupt.abort();
});

process.exitCode = await withModule("/evals/runner/cli.ts", ({ runEval }) =>
  runEval({
    args: process.argv.slice(2),
    env: process.env,
    print: (line) => console.log(line),
    signal: interrupt.signal,
  }),
);
