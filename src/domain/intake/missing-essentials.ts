import { DraftField, hardwareIsUnknown, type DraftBrief } from "./draft-brief";
import { studsBehindShelf } from "./studs";

export interface MissingEssential {
  field: DraftField;
  /**
   * "needed": the user said they don't know, but there is no shelf to check
   * without it. "unusable": none of the studs given is behind the shelf.
   */
  reason: "unanswered" | "conflict" | "needed" | "unusable";
  question: string;
}

const basisQuestion = "apply to one rod, one bracket, or a pair of brackets?";

const questions: Record<DraftField, string> = {
  lengthIn: "How long should the shelf be, in inches?",
  depthIn: "How deep should the shelf be, front to back, in inches?",
  load: "How much weight will the shelf hold in total, in pounds?",
  studPositionsIn:
    "Where are the wall studs? Give the center of each one in inches from the shelf's left end, or the spacing and the position of the first one.",
  studSpacingIn: "How far apart are the studs, center to center, in inches?",
  firstStudIn: "How far is the center of the first stud from the shelf's left end, in inches?",
  hardwareName: "Which hidden-rod bracket or rod will you use? Give the brand and model if you can.",
  loadRatingLb: "What load rating does the hardware's maker give, in pounds?",
  ratingBasis: `Does that load rating ${basisQuestion}`,
  rodsPerBracket: "How many rods does one bracket have?",
  ratedDepthIn: "What shelf depth is that load rating for, in inches?",
  ratedMomentLbIn:
    "Does the maker also give a rated moment? If so, what is it, in lb-in or lb-ft? If you can't find one, say you don't know.",
  ratedMomentBasis: `Does that rated moment ${basisQuestion}`,
  rodDiameterIn: "What is the diameter of one rod, in inches?",
  rodLengthInsideShelfIn:
    "How much of each rod is inside the shelf, in inches? Measure from the shelf's back edge and don't count any part inside the wall.",
  tools:
    "Which of these tools do you have: circular saw, table saw, miter saw, hand saw, drill, drill press, clamps, planer, router, sander, stud finder, level?",
  budgetUsd: "What is your budget for boards and hardware, in US dollars?",
};

/** ProjectBrief has no "unknown" for these, so "don't know" can't be the final answer. */
const needed: Partial<Record<DraftField, string>> = {
  lengthIn: "I can't design a shelf without its length. Please measure the space.",
  depthIn:
    "I can't design a shelf without its depth. Please measure the deepest thing it will hold.",
  load: "I can't check a shelf without a load, and I won't guess one. Please weigh or estimate what will go on it.",
  tools: "I need to know which tools you have. If you have none of them, say you have no tools.",
};

/** The fields that matter for this draft. A follow-up appears once the answer it depends on is known. */
function relevantFields(draft: DraftBrief): Set<DraftField> {
  const fields = new Set<DraftField>(["lengthIn", "depthIn", "load", "tools", "budgetUsd"]);
  const known = (field: DraftField) => draft[field].status === "answered";
  const unknown = (field: DraftField) => draft[field].status === "unknown";

  const disputed = (field: "studPositionsIn" | "studSpacingIn" | "firstStudIn") => {
    const answer = draft[field];
    return answer.status === "unanswered" && answer.conflict !== null;
  };
  if (disputed("studPositionsIn")) {
    fields.add("studPositionsIn");
  } else if (!known("studPositionsIn")) {
    const bySpacing = (["studSpacingIn", "firstStudIn"] as const).some(
      (field) => known(field) || disputed(field),
    );
    if (bySpacing) fields.add("studSpacingIn").add("firstStudIn");
    else if (!unknown("studSpacingIn") && !unknown("firstStudIn")) fields.add("studPositionsIn");
  }

  fields.add("hardwareName");
  const named = draft.hardwareName.status !== "unanswered";
  if (named && !hardwareIsUnknown(draft)) {
    fields.add("loadRatingLb").add("ratedMomentLbIn");
    fields.add("rodDiameterIn").add("rodLengthInsideShelfIn");
    if (known("loadRatingLb")) fields.add("ratingBasis").add("ratedDepthIn");
    if (known("ratedMomentLbIn")) fields.add("ratedMomentBasis");
    const shared = ([rating, basis]: readonly [DraftField, "ratingBasis" | "ratedMomentBasis"]) => {
      const answer = draft[basis];
      return known(rating) && answer.status === "answered" && answer.value !== "per_rod";
    };
    if (
      shared(["loadRatingLb", "ratingBasis"]) ||
      shared(["ratedMomentLbIn", "ratedMomentBasis"])
    ) {
      fields.add("rodsPerBracket");
    }
  }
  return fields;
}

/**
 * What still has to be asked, always in the order of DraftBrief's fields. This
 * is the only thing that decides what is missing. The model has no say in it.
 */
export function missingEssentials(draft: DraftBrief): MissingEssential[] {
  const relevant = relevantFields(draft);
  const missing = DraftField.options.flatMap((field): MissingEssential[] => {
    if (!relevant.has(field)) return [];
    const answer = draft[field];
    const question = questions[field];
    if (answer.status === "unanswered") {
      if (answer.conflict === null) return [{ field, reason: "unanswered", question }];
      const both = `You gave answers that don't agree: ${answer.conflict.join(" / ")}.`;
      return [{ field, reason: "conflict", question: `${both} ${question}` }];
    }
    const why = needed[field];
    if (answer.status === "unknown" && why !== undefined) {
      return [{ field, reason: "needed", question: `${why} ${question}` }];
    }
    return [];
  });

  if (
    draft.lengthIn.status === "answered" &&
    studsBehindShelf(draft, draft.lengthIn.value)?.length === 0
  ) {
    const question = `I can't find a usable stud behind a ${draft.lengthIn.value} in shelf in what you gave. ${questions.studPositionsIn}`;
    missing.push({ field: "studPositionsIn", reason: "unusable", question });
  }
  const order = ({ field }: MissingEssential) => DraftField.options.indexOf(field);
  return missing.sort((a, b) => order(a) - order(b));
}
