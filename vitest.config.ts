import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Next.js resolves this import itself. Tests and scripts run on the server, where it does nothing.
      "server-only": "next/dist/compiled/server-only/empty.js",
    },
  },
  test: {
    environment: "node",
    // A test that checks nothing fails.
    expect: { requireAssertions: true },
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/support/no-network.ts"],
  },
});
