// Prints the plan's worked example. Loads the TypeScript through Vite, which
// Vitest already brings in, so the demo needs no extra package.
import { createViteServer } from "vitest/node";

const server = await createViteServer({
  configFile: "vitest.config.ts",
  logLevel: "error",
  appType: "custom",
  // The demo needs no settings, so it never opens an env file.
  envDir: false,
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { renderDemo } = await server.ssrLoadModule("/src/demo/render.ts");
  console.log(renderDemo());
} finally {
  await server.close();
}
