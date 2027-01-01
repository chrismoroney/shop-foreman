import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((path) => /\.tsx?$/.test(path))
  .map((path) => ({ path, text: readFileSync(`src/${path}`, "utf8") }));

// Next.js fails the build if client code imports a module marked "server-only".
it("reads the environment in one module, which client code can't import", () => {
  const readers = sources.filter(({ text }) => /process\.env|ANTHROPIC_API_KEY/.test(text));
  expect(readers.map(({ path }) => path)).toEqual(["server/claude.ts"]);
  expect(readers[0]!.text).toMatch(/^import "server-only";/);
});
