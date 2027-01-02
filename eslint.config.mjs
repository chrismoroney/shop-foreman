import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "coverage/**", "next-env.d.ts"]),
  {
    // Allows `const { dropped: _dropped, ...rest } = value` to omit a key.
    files: ["**/*.ts", "**/*.tsx"],
    rules: { "@typescript-eslint/no-unused-vars": ["warn", { ignoreRestSiblings: true }] },
  },
  {
    // Any model can sit behind the provider interface, so it can't know about one SDK.
    files: ["src/agent/provider.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@anthropic-ai/*"], message: "The provider interface is vendor-neutral." }] },
      ],
    },
  },
  {
    // The core principle, enforced: domain code is pure and cannot reach the
    // model, the UI or the framework.
    files: ["src/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/agent/*", "**/agent/*", "@/app/*", "@/components/*", "@anthropic-ai/*", "next", "next/*", "react", "react-dom", "three", "three/*", "@react-three/*"],
              message: "src/domain is deterministic: no model, UI or framework imports.",
            },
            {
              group: ["@/data", "@/data/*", "**/data", "**/data/*"],
              message: "src/domain receives data as arguments, so checks stay pure and testable.",
            },
          ],
        },
      ],
      "no-restricted-globals": ["error", "fetch", "process"],
    },
  },
]);
