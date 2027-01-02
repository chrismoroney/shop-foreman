import { USER_HARDWARE_ID } from "@/domain/intake";
import type { Hardware, SourcedNumber } from "@/domain/schema";

export const MADE_UP_NOTE = "MADE UP for the evals, not a real specification";

const madeUp = (value: number | null): SourcedNumber | null =>
  value === null ? null : { value, source: { kind: "user", note: MADE_UP_NOTE } };

interface MadeUpValues extends Pick<
  Hardware,
  "name" | "ratingBasis" | "rodsPerBracket" | "ratedMomentBasis"
> {
  loadRatingLb: number | null;
  ratedDepthIn: number | null;
  ratedMomentLbIn: number | null;
  rodDiameterIn: number | null;
  rodLengthInsideShelfIn: number | null;
}

/**
 * Hardware for one eval case. Every number is invented to exercise a check. It
 * has the ID the app gives to hardware that the user describes.
 */
export const madeUpHardware = (values: MadeUpValues): Hardware => ({
  id: USER_HARDWARE_ID,
  name: `Made-up ${values.name}`,
  manufacturer: null,
  loadRatingLb: madeUp(values.loadRatingLb),
  ratingBasis: values.ratingBasis,
  rodsPerBracket: values.rodsPerBracket,
  ratedDepthIn: madeUp(values.ratedDepthIn),
  ratedMomentLbIn: madeUp(values.ratedMomentLbIn),
  ratedMomentBasis: values.ratedMomentBasis,
  rodDiameterIn: madeUp(values.rodDiameterIn),
  rodLengthInsideShelfIn: madeUp(values.rodLengthInsideShelfIn),
});
