// Runs one of the project's TypeScript modules through Vite, which Vitest
// already brings in, so the scripts need no extra package.
import { createViteServer } from "vitest/node";

/** Loads the module, passes it to `run`, and always shuts Vite down again. */
export async function withModule(path, run) {
  const server = await createViteServer({
    configFile: "vitest.config.ts",
    logLevel: "error",
    appType: "custom",
    // Vite never opens an env file. A script that needs one loads it itself.
    envDir: false,
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    return await run(await server.ssrLoadModule(path));
  } finally {
    await server.close();
  }
}
