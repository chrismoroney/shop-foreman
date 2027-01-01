import { roundLengthIn } from "../length";
import type { ReferenceLoad } from "../schema";
import type { DraftBrief } from "./draft-brief";

const IN_PER_FT = 12;

export interface ReferenceLoadOffer {
  reference: ReferenceLoad;
  lengthIn: number;
  /** The reference range as a total for this length. There is no default. */
  minLb: number;
  maxLb: number;
  question: string;
}

/**
 * Typical loads to offer while the user hasn't given a number. Needs the
 * length, because the sources give a weight per foot. An offer changes nothing
 * in the draft until the user confirms a total.
 */
export function offerReferenceLoads(
  draft: DraftBrief,
  references: readonly ReferenceLoad[],
): ReferenceLoadOffer[] {
  if (draft.load.status === "answered" || draft.lengthIn.status !== "answered") return [];
  const lengthIn = draft.lengthIn.value;
  return references.map((reference) => {
    const total = (lbPerFt: number) => roundLengthIn((lbPerFt * lengthIn) / IN_PER_FT);
    const minLb = total(reference.minLbPerFt);
    const maxLb = total(reference.maxLbPerFt);
    const show = (lb: number) => Number(lb.toFixed(1));
    return {
      reference,
      lengthIn,
      minLb,
      maxLb,
      question: `For comparison, ${reference.source.title} gives ${reference.minLbPerFt} to ${reference.maxLbPerFt} lb per foot for "${reference.name}". On your ${lengthIn} in shelf that is about ${show(minLb)} to ${show(maxLb)} lb in total. Which total should I use?`,
    };
  });
}

/**
 * Records a total the user picked from an offer. Call it only for the user's
 * own action, never for model output. Returns null if there is no such offer
 * for this draft or the total is outside its range, since a number from
 * outside it isn't backed by the source.
 */
export function confirmReferenceLoad(
  draft: DraftBrief,
  reference: ReferenceLoad,
  totalLb: number,
): DraftBrief | null {
  const [offer] = offerReferenceLoads(draft, [reference]);
  if (!offer || !(totalLb >= offer.minLb && totalLb <= offer.maxLb)) return null;
  const value = { totalLb, distribution: "uniform", basis: "reference_confirmed" } as const;
  return { ...draft, load: { status: "answered", value, quote: null } };
}
