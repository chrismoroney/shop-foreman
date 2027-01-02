import { readQuantities, type Dimension } from "@/agent/quantities";
import type { RejectedClaim, RejectionReason } from "@/agent/verify-extraction";
import {
  DraftBrief,
  DraftField,
  draftValues,
  unanswered,
  type Answer,
  type DraftValue,
} from "@/domain/intake";
import type { RatingBasis, Tool } from "@/domain/schema";

/** The brief's fields in words, and back. Nothing here decides what is missing. */

type FieldAnswer = Answer<DraftValue<DraftField>>;
export type ChoiceField = "ratingBasis" | "ratedMomentBasis";
export type TextField = Exclude<DraftField, ChoiceField | "tools">;

interface FieldInfo {
  label: string;
  unit: string;
  help: string | null;
}

export const fieldInfo: Record<DraftField, FieldInfo> = {
  lengthIn: { label: "Shelf length", unit: "in", help: "From left to right." },
  depthIn: { label: "Shelf depth", unit: "in", help: "From the wall to the front edge." },
  load: {
    label: "Total load",
    unit: "lb",
    help: "Everything the shelf will hold, added up. Don't count the shelf itself.",
  },
  studPositionsIn: {
    label: "Center of each stud",
    unit: "in",
    help: "Measured from the shelf's left end, with commas between them.",
  },
  studSpacingIn: {
    label: "Stud spacing",
    unit: "in",
    help: "From the center of one stud to the center of the next.",
  },
  firstStudIn: {
    label: "First stud",
    unit: "in",
    help: "From the shelf's left end to the center of the first stud.",
  },
  hardwareName: {
    label: "Bracket or rod",
    unit: "",
    help: "The brand and model of the hidden-rod hardware. Changing it clears the details below, because they belong to one product.",
  },
  loadRatingLb: {
    label: "Load rating",
    unit: "lb",
    help: "The most weight the maker says it can hold. Look on the packaging or the maker's website.",
  },
  ratingBasis: {
    label: "The load rating is for",
    unit: "",
    help: "A rating for a pair of brackets is shared between them, so this changes the result a lot.",
  },
  rodsPerBracket: {
    label: "Rods on one bracket",
    unit: "rods",
    help: "Only needed if a rating is for a bracket or a pair.",
  },
  ratedDepthIn: {
    label: "Shelf depth the rating is for",
    unit: "in",
    help: "The same bracket can have a lower rating on a deeper shelf. The app won't use a rating for a deeper shelf than it was given for.",
  },
  ratedMomentLbIn: {
    label: "Rated moment",
    unit: "lb-in",
    help: "The most twisting force the maker allows where the rod meets the wall. If the maker doesn't give one, say you don't know. The app then works from the load rating instead.",
  },
  ratedMomentBasis: {
    label: "The rated moment is for",
    unit: "",
    help: "Only needed if there is a rated moment.",
  },
  rodDiameterIn: {
    label: "Rod diameter",
    unit: "in",
    help: "How thick one rod is. The rod has to fit inside the board and not bend too far.",
  },
  rodLengthInsideShelfIn: {
    label: "Rod length inside the shelf",
    unit: "in",
    help: "From the shelf's back edge to the rod's tip. Don't count the part inside the wall.",
  },
  tools: { label: "Your tools", unit: "", help: "Glued-up boards are only considered if you have clamps." },
  budgetUsd: {
    label: "Budget",
    unit: "US dollars",
    help: "For boards and hardware. The app has no prices of its own yet, so it may not be able to check this.",
  },
};

export const toolNames: Record<Tool, string> = {
  circular_saw: "Circular saw",
  table_saw: "Table saw",
  miter_saw: "Miter saw",
  hand_saw: "Hand saw",
  drill: "Drill",
  drill_press: "Drill press",
  clamps: "Clamps",
  planer: "Planer",
  router: "Router",
  sander: "Sander",
  stud_finder: "Stud finder",
  level: "Level",
};

export const basisNames: Record<RatingBasis, string> = {
  per_rod: "One rod",
  per_bracket: "One bracket",
  per_pair: "A pair of brackets",
};

/** What a text box shows for an answer. */
export function textFor(draft: DraftBrief, field: TextField): string {
  if (field === "load") {
    return draft.load.status === "answered" ? String(draft.load.value.totalLb) : "";
  }
  const answer = draft[field];
  if (answer.status !== "answered") return "";
  return Array.isArray(answer.value) ? answer.value.join(", ") : String(answer.value);
}

/** An answer in words, with its unit. Null if the field isn't answered. */
export function valueWords(draft: DraftBrief, field: DraftField): string | null {
  if (draft[field].status !== "answered") return null;
  if (field === "tools") {
    const tools = draft.tools.status === "answered" ? draft.tools.value : [];
    return tools.length > 0 ? tools.map((tool) => toolNames[tool].toLowerCase()).join(", ") : "none";
  }
  if (field === "ratingBasis" || field === "ratedMomentBasis") {
    const answer = draft[field];
    return answer.status === "answered" ? basisNames[answer.value].toLowerCase() : null;
  }
  const text = textFor(draft, field);
  if (field === "budgetUsd") return `$${text}`;
  const { unit } = fieldInfo[field];
  return unit ? `${text} ${unit}` : text;
}

const dimensions: Record<Exclude<TextField, "hardwareName">, Dimension> = {
  lengthIn: "length",
  depthIn: "length",
  load: "weight",
  studPositionsIn: "length",
  studSpacingIn: "length",
  firstStudIn: "length",
  loadRatingLb: "weight",
  rodsPerBracket: "rods",
  ratedDepthIn: "length",
  ratedMomentLbIn: "moment",
  rodDiameterIn: "length",
  rodLengthInsideShelfIn: "length",
  budgetUsd: "money",
};

/** Every number in the text, in the field's unit. Null if there is anything else in it. */
function readNumbers(text: string, dimension: Dimension): number[] | null {
  const quantities = readQuantities(text);
  // In "1, 2 and 3 ft" the 1 could be inches or feet. With inches it makes no difference.
  const someWithoutUnit = quantities.some(({ end, unitEnd }) => end === unitEnd);
  const otherUnit = /f(?:t|oot|eet)\b|y(?:d|ard)|['’′](?!['’′])/i.test(text);
  if (quantities.length > 1 && someWithoutUnit && otherUnit) return null;

  const values: number[] = [];
  let end = 0;
  for (const quantity of quantities) {
    const between = text.slice(end, quantity.start);
    const separated = values.length === 0 ? /^\$?\s*$/ : /^\s*(?:,|&|,?\s*and\b)\s*$/i;
    const fits = quantity.dimension === dimension || quantity.dimension === "bare";
    if (quantity.problem || !fits || !separated.test(between)) return null;
    values.push(quantity.value);
    end = quantity.unitEnd;
  }
  return values.length > 0 && /^\.?$/.test(text.slice(end)) ? values : null;
}

const examples: Partial<Record<TextField, string>> = {
  studPositionsIn: "Enter the distance to each stud in inches, such as 8, 24, 40.",
  rodsPerBracket: "Enter a whole number of rods, such as 2.",
  budgetUsd: "Enter one amount in dollars that is more than 0.",
  hardwareName: "Enter a name of up to 80 characters.",
  firstStudIn: "Enter one number in inches. It can be 0, but not less.",
};
const unitWords: Record<string, string> = { in: "inches", lb: "pounds" };
const exampleFor = (field: TextField): string => {
  const { unit } = fieldInfo[field];
  const fraction = unit === "in" ? " Fractions such as 11 1/4 work too." : "";
  return examples[field] ?? `Enter one number in ${unitWords[unit] ?? unit} that is more than 0.${fraction}`;
};

/**
 * Reads a text box. An empty one is unanswered. So is one that can't be read,
 * so that an old value never stays in use behind text the user can see.
 */
export function readText(
  field: TextField,
  text: string,
): { answer: FieldAnswer; error: string | null } {
  const trimmed = text.trim();
  if (trimmed === "") return { answer: unanswered, error: null };

  let value: unknown;
  if (field === "hardwareName") {
    value = trimmed;
  } else if (field === "studPositionsIn") {
    const spaced = trimmed.replace(/\s*[,;]\s*/g, ", ");
    const positions = readNumbers(spaced, dimensions[field]);
    value = positions && [...new Set(positions)].sort((a, b) => a - b);
  } else {
    const numbers = readNumbers(trimmed, dimensions[field]);
    const number = numbers?.length === 1 ? numbers[0] : null;
    value =
      field === "load"
        ? { totalLb: number, distribution: "uniform", basis: "user_stated" }
        : number;
  }
  const parsed = draftValues[field].safeParse(value);
  return parsed.success
    ? { answer: { status: "answered", value: parsed.data, quote: null }, error: null }
    : { answer: unanswered, error: exampleFor(field) };
}

/** Where an answer came from. `asked` is whether code still needs it, and `demo` whose words a quote is. */
export function sourceWords(
  draft: DraftBrief,
  field: DraftField,
  { asked, demo }: { asked: boolean; demo: boolean },
): string {
  const answer = draft[field];
  if (answer.status === "unknown") return "You don't know.";
  if (answer.status === "unanswered") {
    if (answer.conflict) return `Your answers don't agree: ${answer.conflict.join(" / ")}.`;
    return asked ? "Not answered yet." : "Blank, and not asked for yet.";
  }
  if (answer.quote !== null) {
    return `${demo ? "From the demo's example message" : "You wrote"}: “${answer.quote}”`;
  }
  if (draft.load === answer && draft.load.value.basis === "reference_confirmed") {
    return "You chose this from a typical range with a source.";
  }
  return "You entered this in the form.";
}

const rejectionWords: Record<RejectionReason, string> = {
  unclear_unit: "I couldn't tell the unit. Use inches, feet, pounds or dollars.",
  range: "It's a range or a choice, and I need one number.",
  quote_not_in_message: "Those words aren't in your message.",
  number_not_in_quote: "There is no number there that fits.",
  several_numbers: "There are several numbers, and I can't tell which one you mean.",
  not_a_total: "It's an amount for each item or each foot, and I need the total.",
  open_ended: "It gives a minimum, and I need the most it will be.",
  words_do_not_match: "The words don't clearly say that.",
  not_usable: "That value can't be used.",
  incomplete_list: "I couldn't read every stud position, so I didn't use any of them.",
};

export const isRejectionReason = (value: unknown): value is RejectionReason =>
  typeof value === "string" && Object.hasOwn(rejectionWords, value);

/** What one chat message changed in the brief, and what code refused to use. */
export function describeReply(
  before: DraftBrief,
  after: DraftBrief,
  rejected: readonly RejectedClaim[],
): string[] {
  const changes = DraftField.options.flatMap((field): string[] => {
    if (JSON.stringify(before[field]) === JSON.stringify(after[field])) return [];
    const { label } = fieldInfo[field];
    const answer = after[field];
    if (answer.status === "answered") return [`${label}: ${valueWords(after, field)}.`];
    if (answer.status === "unknown") return [`${label}: you don't know.`];
    return [answer.conflict ? `${label}: your answers don't agree.` : `${label}: cleared.`];
  });
  const refused = rejected.map(
    ({ field, quote, reason }) =>
      `I didn't use “${quote}” for ${fieldInfo[field].label.toLowerCase()}. ${rejectionWords[reason]}`,
  );
  const lines = [...new Set([...changes, ...refused])];
  return lines.length > 0 ? lines : ["I didn't find an answer I could use in that message."];
}

/** Says what else an edit cleared. Null if nothing. */
export function clearedByEdit(
  before: DraftBrief,
  after: DraftBrief,
  edited: DraftField,
): string | null {
  const cleared = DraftField.options.filter(
    (field) =>
      field !== edited && before[field].status === "answered" && after[field].status !== "answered",
  );
  if (cleared.length === 0) return null;
  const names = cleared.map((field) => fieldInfo[field].label.toLowerCase()).join(", ");
  return `Changing “${fieldInfo[edited].label}” also cleared: ${names}. Please enter what still applies.`;
}
