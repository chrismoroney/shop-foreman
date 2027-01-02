import { beforeEach, vi } from "vitest";

/** No test may reach the network or see a real key. Tests that need fetch pass in a fake one. */
beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", undefined);
  vi.stubGlobal("fetch", () => {
    throw new Error("A test tried to use the network.");
  });
});
