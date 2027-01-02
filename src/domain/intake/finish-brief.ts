import { Hardware, ProjectBrief, type SourcedNumber } from "../schema";
import { hardwareIsUnknown, USER_HARDWARE_ID, type Answer, type DraftBrief } from "./draft-brief";
import { missingEssentials, type MissingEssential } from "./missing-essentials";
import { studsBehindShelf } from "./studs";

export type FinishedBrief =
  | { ok: true; brief: ProjectBrief; hardware: Hardware | null }
  | { ok: false; missing: MissingEssential[] };

const valueOf = <T>(answer: Answer<T>): T | null =>
  answer.status === "answered" ? answer.value : null;

/** A number the user gave. Its source is always the user, whatever product they named. */
function fromUser(answer: Answer<number>): SourcedNumber | null {
  if (answer.status !== "answered") return null;
  const note = answer.quote === null ? "Entered by you" : `You wrote: "${answer.quote}"`;
  return { value: answer.value, source: { kind: "user", note } };
}

function userHardware(draft: DraftBrief): Hardware | null {
  if (hardwareIsUnknown(draft)) return null;
  return Hardware.parse({
    id: USER_HARDWARE_ID,
    name: valueOf(draft.hardwareName) ?? "Your hardware",
    manufacturer: null,
    loadRatingLb: fromUser(draft.loadRatingLb),
    ratingBasis: valueOf(draft.ratingBasis),
    rodsPerBracket: valueOf(draft.rodsPerBracket),
    ratedDepthIn: fromUser(draft.ratedDepthIn),
    ratedMomentLbIn: fromUser(draft.ratedMomentLbIn),
    ratedMomentBasis: valueOf(draft.ratedMomentBasis),
    rodDiameterIn: fromUser(draft.rodDiameterIn),
    rodLengthInsideShelfIn: fromUser(draft.rodLengthInsideShelfIn),
  });
}

/** Turns a draft with nothing missing into the brief that the checks use. "Don't know" becomes null. */
export function finishBrief(draft: DraftBrief): FinishedBrief {
  const missing = missingEssentials(draft);
  const lengthIn = valueOf(draft.lengthIn);
  if (missing.length > 0 || lengthIn === null) return { ok: false, missing };

  const hardware = userHardware(draft);
  const brief = ProjectBrief.parse({
    lengthIn,
    depthIn: valueOf(draft.depthIn),
    load: valueOf(draft.load),
    studPositionsIn: studsBehindShelf(draft, lengthIn),
    hardwareId: hardware?.id ?? null,
    tools: valueOf(draft.tools),
    budgetUsd: valueOf(draft.budgetUsd),
  });
  return { ok: true, brief, hardware };
}
