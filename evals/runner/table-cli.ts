import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { readmeTable } from "./report";
import { readRealSummary } from "./summary";

/** Turns a saved real summary into Markdown for the README. Returns the exit code. */
export function runTable(
  args: readonly string[],
  print: (line: string) => void,
  printError: (line: string) => void,
): number {
  const [file, ...others] = args;
  if (!file || others.length > 0) {
    printError("Usage: npm run --silent eval:table -- evals/results/<summary>.json");
    return 1;
  }
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    printError("The file can't be read.");
    return 1;
  }
  const read = readRealSummary(text);
  if (!read.ok) {
    printError(`No table. ${read.problem}`);
    return 1;
  }
  print(readmeTable(read.summary, basename(file)));
  return 0;
}
