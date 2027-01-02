import { parseCatalog } from "@/data/catalog";
import { EvalCase } from "../schema";
import { buildable } from "./buildable";
import { contradictory } from "./contradictory";
import { hardwareData } from "./hardware-data";
import { impossible } from "./impossible";
import { incomplete } from "./incomplete";

/** Checked when it loads, so a bad case or a repeated ID stops the run before any call. */
export const evalCases: readonly EvalCase[] = parseCatalog<EvalCase>(EvalCase, [
  ...buildable,
  ...incomplete,
  ...contradictory,
  ...impossible,
  ...hardwareData,
]);
