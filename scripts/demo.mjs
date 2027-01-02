// Prints the plan's worked example.
import { withModule } from "./load-module.mjs";

await withModule("/src/demo/render.ts", ({ renderDemo }) => console.log(renderDemo()));
