import {
  draftValues,
  type DraftField,
  type DraftValue,
  type Reported,
  type ReportedAnswers,
} from "@/domain/intake";
import type { RatingBasis, Tool } from "@/domain/schema";
import type { BriefExtraction } from "./brief-extraction";
import { readQuantities, type Dimension, type Quantity, type QuantityProblem } from "./quantities";

export type RejectionReason =
  | QuantityProblem
  | "quote_not_in_message"
  /** The quote has no such number in the right kind of unit. */
  | "number_not_in_quote"
  /** The quote has several numbers, so it doesn't show which one is meant. */
  | "several_numbers"
  /** A weight or price for each item or each foot, where a total is needed. */
  | "not_a_total"
  /** "At least 100 lb" doesn't say how much the shelf has to hold. */
  | "open_ended"
  /** The words don't say what the model claims they do. */
  | "words_do_not_match"
  /** Such as a length of 0. */
  | "not_usable"
  /** Another stud position in the same message was rejected, so the list may be incomplete. */
  | "incomplete_list";

export interface RejectedClaim {
  field: DraftField;
  quote: string;
  reason: RejectionReason;
}

export interface VerifiedExtraction {
  answers: ReportedAnswers;
  rejected: RejectedClaim[];
}

type Checked<T> = { ok: true; value: T } | { ok: false; reason: RejectionReason };
const reject = (reason: RejectionReason): Checked<never> => ({ ok: false, reason });

type NumberField = { [F in DraftField]: DraftValue<F> extends number ? F : never }[DraftField];

interface NumberRule {
  dimension: Dimension;
  /** Accepts a number with no unit, because the question asks for inches, pounds or dollars. */
  bareAllowed: boolean;
  /** Anything else about the text around the number that rules it out. */
  check?: (message: string, quantity: Quantity, all: readonly Quantity[]) => RejectionReason | null;
}

const perFoot = /^\.?\s*(?:\/|per\b|an?\b|each\b|every\b)\s*(?:linear\s+|running\s+)?(?:foot|ft|feet|inch|in|yard|yd)\b/i;
const perItem =
  /^\.?\s*(?:\/|(?:(?:for|on|in)\s+)?(?:per|each|apiece|every)\b|an?\s+(?:shelf|box|book|item|piece|game)\b)/i;
/** "4 x 40 lb", "4 boxes of 40 lb", "two 40 lb boxes". */
const countedBefore = /^\s*(?:(?:[x×]|times|[a-z]+\s+(?:of|at|weighing))\s*)?$/i;
const openEnded = /\b(?:at least|more than|over|above|minimum(?: of)?|upwards of|exceeding)\s*\$?$/i;

const after = (message: string, { unitEnd }: Quantity): string => message.slice(unitEnd);

function checkTotal(message: string, quantity: Quantity): RejectionReason | null {
  const rest = after(message, quantity);
  return perFoot.test(rest) || perItem.test(rest) ? "not_a_total" : null;
}

function checkLoad(
  message: string,
  quantity: Quantity,
  all: readonly Quantity[],
): RejectionReason | null {
  if (openEnded.test(message.slice(0, quantity.start))) return "open_ended";
  const previous = all[all.indexOf(quantity) - 1];
  if (
    previous?.dimension === "bare" &&
    countedBefore.test(message.slice(previous.unitEnd, quantity.start))
  ) {
    return "not_a_total";
  }
  return checkTotal(message, quantity);
}

const checkRating: NumberRule["check"] = (message, quantity) =>
  perFoot.test(after(message, quantity)) ? "not_a_total" : null;

/** A bare number of rods has to be the end of a phrase or "2 per bracket". */
const checkRodCount: NumberRule["check"] = (message, quantity) =>
  quantity.dimension === "rods" ||
  /^\s*(?:$|[,;.!]|(?:per|each|on each|in each)\b)/i.test(after(message, quantity))
    ? null
    : "words_do_not_match";

/** A maker's "rod length" may include the part inside the wall, so the user has to have said which. */
const checkRodLength: NumberRule["check"] = (message, quantity, all) => {
  const alone = all.length === 1 && /^\W*$/.test(message.slice(0, quantity.start) + after(message, quantity));
  return alone || /\b(?:inside|into|within|in) (?:of )?(?:the |my )?(?:shelf|slab|board|wood)\b/i.test(message)
    ? null
    : "words_do_not_match";
};

const lengthRule: NumberRule = { dimension: "length", bareAllowed: true };
const numberRules: Record<NumberField, NumberRule> = {
  lengthIn: lengthRule,
  depthIn: lengthRule,
  studSpacingIn: lengthRule,
  firstStudIn: lengthRule,
  ratedDepthIn: lengthRule,
  rodDiameterIn: lengthRule,
  rodLengthInsideShelfIn: { ...lengthRule, check: checkRodLength },
  loadRatingLb: { dimension: "weight", bareAllowed: true, check: checkRating },
  // No bare numbers: lb-in and lb-ft are both common and 12 times apart.
  ratedMomentLbIn: { dimension: "moment", bareAllowed: false },
  rodsPerBracket: { dimension: "rods", bareAllowed: true, check: checkRodCount },
  budgetUsd: { dimension: "money", bareAllowed: true, check: checkTotal },
};
const loadRule: NumberRule = { dimension: "weight", bareAllowed: true, check: checkLoad };

/** Only for comparing decimals with fractions. Code keeps its own reading, not the model's. */
const sameNumber = (a: number, b: number): boolean =>
  Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));

interface Span {
  start: number;
  end: number;
}

function findQuote(message: string, quote: string): Span[] {
  const spans: Span[] = [];
  if (quote.trim() === "") return spans;
  for (let at = message.indexOf(quote); at >= 0; at = message.indexOf(quote, at + 1)) {
    spans.push({ start: at, end: at + quote.length });
  }
  return spans;
}

/**
 * Confirms a claimed number against the message. Units are read from the whole
 * message, so a quote of "48" from "48 ft" can't pass as 48 in.
 */
function verifyNumber(
  message: string,
  all: readonly Quantity[],
  claim: { value: number; quote: string },
  rule: NumberRule,
  severalAllowed = false,
): Checked<number> {
  const spans = findQuote(message, claim.quote);
  if (spans.length === 0) return reject("quote_not_in_message");

  const results = spans.flatMap((span): Checked<number>[] => {
    const quoted = all.filter(({ start, end }) => start >= span.start && end <= span.end);
    const withUnit = quoted.filter(({ dimension }) => dimension === rule.dimension);
    const bare = rule.bareAllowed ? quoted.filter(({ dimension }) => dimension === "bare") : [];
    const candidates = withUnit.length > 0 ? withUnit : bare;
    if (candidates.length === 0) return [];
    const first = candidates[0]!;
    if (!severalAllowed && candidates.some(({ value }) => !sameNumber(value, first.value))) {
      return [reject("several_numbers")];
    }
    const match = candidates.find(({ value }) => sameNumber(value, claim.value));
    if (!match) return [reject(first.problem ?? "number_not_in_quote")];
    const problem = match.problem ?? rule.check?.(message, match, all) ?? null;
    if (!Number.isFinite(match.value)) return [reject("not_usable")];
    return [problem ? reject(problem) : { ok: true, value: match.value }];
  });
  // If the same words appear twice and mean different things, the quote doesn't settle it.
  return results.find(({ ok }) => !ok) ?? results[0] ?? reject("number_not_in_quote");
}

/** Checks words instead of a number: the quote has to contain text that matches the pattern. */
function verifyWords(message: string, quote: string, pattern: RegExp): Checked<Span> {
  const spans = findQuote(message, quote);
  if (spans.length === 0) return reject("quote_not_in_message");
  // Matched in the whole message, so a quote can't cut "per bracket pair" short.
  const matches = [...message.matchAll(pattern)].map(({ index, 0: text }) => ({
    start: index,
    end: index + text.length,
  }));
  const found = matches.find((match) =>
    spans.some(({ start, end }) => match.start >= start && match.end <= end),
  );
  return found ? { ok: true, value: found } : reject("words_do_not_match");
}

/** "Each" alone could be a rod or a bracket, so it isn't enough. */
const basisWords: Record<RatingBasis, RegExp> = {
  per_rod: /(?:\b(?:per|each|every|one|a|\/)\s+|\/\s*)(?:single\s+)?rod\b|^\W*(?:one\s+)?rod\W*$/gi,
  per_bracket:
    /(?:\b(?:per|each|every|one|a)\s+|\/\s*)(?:single\s+)?bracket\b(?![\s-]+pair)|^\W*(?:one\s+)?bracket\W*$/gi,
  per_pair: /\bpair\b/gi,
};

const toolWords: Record<Tool, RegExp> = {
  circular_saw: /\bcircular[\s-]+saw/gi,
  table_saw: /\btable[\s-]*saw/gi,
  miter_saw: /\b(?:miter|mitre|chop)[\s-]*saw/gi,
  hand_saw: /\bhand[\s-]*saw/gi,
  drill: /\bdrill(?!s?[\s-]+press)/gi,
  drill_press: /\bdrill[\s-]+press/gi,
  clamps: /\bclamps?\b/gi,
  planer: /\bplaner/gi,
  router: /\brouter/gi,
  sander: /\bsander/gi,
  stud_finder: /\bstud[\s-]*(?:finder|detector)/gi,
  level: /\b(?:spirit\s+|bubble\s+|laser\s+)?level\b/gi,
};

const negative = /\b(?:no|not|without|except|lack|need|borrow|buy)\b|n['’]t\b/i;
const clauseStart = /[.;!?\n]|\bbut\b|\bI (?:do )?(?:have|own)\b|\bI['’]ve\b/gi;

/** "I don't have clamps" contains the word, but not the tool. */
function verifyTool(message: string, quote: string, tool: Tool): Checked<Tool> {
  const words = verifyWords(message, quote, toolWords[tool]);
  if (!words.ok) return words;
  const before = message.slice(0, words.value.start);
  const clauseAt = [...before.matchAll(clauseStart)].at(-1)?.index ?? 0;
  return negative.test(before.slice(clauseAt))
    ? reject("words_do_not_match")
    : { ok: true, value: tool };
}

const noToolsWords =
  /\b(?:no|without|(?:don['’]?t|do not) (?:have|own)(?: any)?)\s+tools?\b|^\W*none\W*$/gi;

const dontKnowWords =
  /\b(?:(?:do not|don['’]?t|didn['’]?t) know|dunno|not sure|unsure|no idea|no clue|unknown|(?:can['’]?t|cannot|can not) (?:tell|find|say))\b/gi;

/** Ties a "don't know" to a field, for when it isn't the reply to a question about that field. */
const fieldWords: Record<DraftField, RegExp> = {
  lengthIn: /\b(?:how )?long\b|\blength\b/i,
  depthIn: /\bdeep\b|\bdepth\b/i,
  load: /\bload\b|\bweigh|\bheavy\b/i,
  studPositionsIn: /\bstuds?\b/i,
  studSpacingIn: /\bspac(?:ed|ing)\b|\bapart\b/i,
  firstStudIn: /\bfirst\b/i,
  hardwareName: /\bhardware\b|\bbrackets?\b|\bbrand\b|\bmodel\b/i,
  loadRatingLb: /\brat(?:ed|ing)\b|\bcapacity\b/i,
  ratingBasis: /\bper\b|\bapplies\b/i,
  rodsPerBracket: /\b(?:how many|number of) rods\b/i,
  ratedDepthIn: /\brated depth\b|\bdepth\b.*\brat(?:ed|ing)\b|\brat(?:ed|ing)\b.*\bdepth\b/i,
  ratedMomentLbIn: /\bmoment\b/i,
  ratedMomentBasis: /\bmoment\b.*\b(?:per|applies)\b/i,
  rodDiameterIn: /\bdiameter\b|\bthick\b/i,
  rodLengthInsideShelfIn: /\brods?\b.*\b(?:long|length|inside)\b|\blength of (?:the |each )?rods?\b/i,
  tools: /\btools?\b/i,
  budgetUsd: /\bbudget\b|\bspend\b|\bcost\b/i,
};

const numberFields = Object.keys(numberRules) as NumberField[];
const basisFields = ["ratingBasis", "ratedMomentBasis"] as const;

/**
 * Keeps only what the user's own words support. `asked` is the field the user
 * was replying to, which gives a plain "I don't know" its meaning.
 */
export function verifyExtraction(
  message: string,
  extraction: BriefExtraction,
  asked: DraftField | null,
): VerifiedExtraction {
  const all = readQuantities(message);
  const answers: ReportedAnswers = {};
  const rejected: RejectedClaim[] = [];

  /** Sorts claims into verified values and rejections. Undefined if none was verified. */
  const collect = <F extends DraftField, C extends { quote: string }>(
    field: F,
    claims: readonly C[],
    verify: (claim: C) => Checked<unknown>,
  ): Reported<DraftValue<F>> | undefined => {
    const values: Reported<DraftValue<F>>["values"] = [];
    for (const claim of claims) {
      const checked = verify(claim);
      if (!checked.ok) {
        rejected.push({ field, quote: claim.quote, reason: checked.reason });
        continue;
      }
      const parsed = draftValues[field].safeParse(checked.value);
      if (parsed.success) values.push({ value: parsed.data as DraftValue<F>, quote: claim.quote });
      else rejected.push({ field, quote: claim.quote, reason: "not_usable" });
    }
    return values.length > 0 ? { values, unknown: false } : undefined;
  };

  for (const field of numberFields) {
    const found = collect(field, extraction[field], (claim) =>
      verifyNumber(message, all, claim, numberRules[field]),
    );
    if (found) answers[field] = found;
  }

  const load = collect("load", extraction.loadLb, (claim) => {
    const total = verifyNumber(message, all, claim, loadRule);
    if (!total.ok) return total;
    const value = { totalLb: total.value, distribution: "uniform", basis: "user_stated" };
    return { ok: true, value };
  });
  if (load) answers.load = load;

  const studs = extraction.studPositionsIn.map((claim) => ({
    claim,
    checked: verifyNumber(message, all, claim, lengthRule, true),
  }));
  const positions = studs.flatMap(({ checked }) => (checked.ok ? [checked.value] : []));
  if (studs.length > 0 && positions.length === studs.length) {
    const quote = [...new Set(studs.map(({ claim }) => claim.quote))].join("; ");
    answers.studPositionsIn = { values: [{ value: positions, quote }], unknown: false };
  } else {
    for (const { claim, checked } of studs) {
      const reason = checked.ok ? "incomplete_list" : checked.reason;
      rejected.push({ field: "studPositionsIn", quote: claim.quote, reason });
    }
  }

  const name = collect("hardwareName", extraction.hardwareName, ({ quote }) => {
    if (findQuote(message, quote).length === 0) return reject("quote_not_in_message");
    return /[a-z]/i.test(quote) && quote.search(dontKnowWords) < 0
      ? { ok: true, value: quote }
      : reject("words_do_not_match");
  });
  if (name) answers.hardwareName = name;

  for (const field of basisFields) {
    const found = collect(field, extraction[field], ({ value, quote }) => {
      const words = verifyWords(message, quote, basisWords[value]);
      return words.ok ? { ok: true, value } : words;
    });
    if (found) answers[field] = found;
  }

  const toolClaims: { value: Tool | null; quote: string }[] = [
    ...extraction.tools,
    ...extraction.noTools.map(({ quote }) => ({ value: null, quote })),
  ];
  const tools = collect("tools", toolClaims, (claim) => {
    if (claim.value !== null) {
      const tool = verifyTool(message, claim.quote, claim.value);
      return tool.ok ? { ok: true, value: [tool.value] } : tool;
    }
    const words = verifyWords(message, claim.quote, noToolsWords);
    return words.ok ? { ok: true, value: [] } : words;
  });
  if (tools) answers.tools = tools;

  for (const { field, quote } of extraction.unknown) {
    const words = verifyWords(message, quote, dontKnowWords);
    if (!words.ok) rejected.push({ field, quote, reason: words.reason });
    else if (field !== asked && !fieldWords[field].test(quote)) {
      rejected.push({ field, quote, reason: "words_do_not_match" });
    } else markUnknown(answers, field);
  }
  return { answers, rejected };
}

function markUnknown<F extends DraftField>(
  answers: { [K in F]?: Reported<DraftValue<K>> },
  field: F,
): void {
  const values = answers[field]?.values ?? [];
  answers[field] = { values, unknown: true };
}
