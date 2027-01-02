// Turns a saved summary of a real eval run into a Markdown table. Refuses mock runs.
import { withModule } from "./load-module.mjs";

process.exitCode = await withModule("/evals/runner/table-cli.ts", ({ runTable }) =>
  runTable(process.argv.slice(2), console.log, console.error),
);
