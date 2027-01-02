import { checkData } from "@/data";
import { finishBrief, type DraftBrief } from "@/domain/intake";
import type { ReviewInput } from "@/domain/run-checks";
import type { Design } from "@/domain/schema";

/** What a design for this brief was checked with. Null if the brief isn't complete. */
export function reviewInputs(draft: DraftBrief): ((design: Design) => ReviewInput) | null {
  const finished = finishBrief(draft);
  if (!finished.ok) return null;
  const { brief, hardware } = finished;
  return (design) => ({ ...checkData, design, brief, hardware: hardware ? [hardware] : [] });
}
