// Sends one real request to the Claude API, but only with --yes. Without it,
// this prints what it would call and the most it could cost.
import { withModule } from "./load-module.mjs";

process.exitCode = await withModule("/src/cli/try.ts", ({ runTry }) =>
  runTry({ args: process.argv.slice(2), env: process.env, print: (line) => console.log(line) }),
);
