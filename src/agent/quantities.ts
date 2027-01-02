/**
 * Reads the numbers in a chat message, with their units, without the model's
 * help. Anything it isn't sure about is marked with a problem. That costs the
 * user one more question, which is better than a wrong load.
 */

/** "bare" has no unit. Inches and pounds are only assumed for it when the caller says so. */
export type Dimension = "length" | "weight" | "moment" | "money" | "rods" | "bare";

export type QuantityProblem =
  /** Followed by a word or symbol that isn't a known unit, such as "48 cm" or "200 books". */
  | "unclear_unit"
  /** One end of a range, or one of several alternatives. */
  | "range";

export interface Quantity {
  /** Where the digits are in the message, without the unit. */
  start: number;
  end: number;
  /** Where the unit ends. Same as `end` if there is none. */
  unitEnd: number;
  /** In inches, pounds, lb-in, dollars or rods. */
  value: number;
  dimension: Dimension;
  problem: QuantityProblem | null;
}

const IN_PER_FT = 12;
const IN_PER_YD = 36;

const glyphs: Record<string, number> = {
  "½": 1 / 2,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
};
const ones = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const numberWord = [...ones, ...tens].sort((a, b) => b.length - a.length).join("|");

/** In order of preference: "1 1/2" has to be tried before "1/2", and that before "1". */
const numberPattern = new RegExp(
  [
    // Not inside a word or a longer number, but allowed after the x in 48x12 and 4'x10".
    `(?<=^|[^\\w.]|[\\d"'”’″′]x)`,
    "(?:",
    "(?:(?<whole>\\d+)(?:\\s+and\\s+|\\s*-\\s*|\\s+))?(?<top>\\d+)\\/(?<bottom>\\d+)",
    `|(?:(?<glyphWhole>\\d+)[\\s-]?)?(?<glyph>[${Object.keys(glyphs).join("")}])`,
    "|(?<digits>\\d{1,3}(?:,\\d{3})+(?!\\d)(?:\\.\\d+)?|\\d*\\.\\d+|\\d+)(?<digitsTail>\\s+and\\s+a\\s+(?:half|quarter))?",
    `|(?<words>(?:${numberWord})(?:[\\s-]+(?:and\\s+)?(?:${numberWord}|hundred|thousand|dozen|half|quarter|quarters)\\b)*)\\b(?<wordsTail>\\s+and\\s+a\\s+(?:half|quarter))?`,
    ")",
  ].join(""),
  "giu",
);

const tailValue = (tail: string | undefined): number => {
  if (tail === undefined) return 0;
  return /half/i.test(tail) ? 1 / 2 : 1 / 4;
};

/** One to ninety-nine. Null for anything longer, such as "one hundred and sixty". */
function readWords(words: string): number | null {
  const [first = "", second, ...rest] = words.toLowerCase().split(/[\s-]+/);
  const ten = tens.indexOf(first);
  const tenValue = (ten + 2) * 10;
  if (second === undefined) return ten >= 0 ? tenValue : ones.indexOf(first) + 1;
  const one = ones.indexOf(second) + 1;
  return rest.length === 0 && ten >= 0 && one >= 1 && one <= 9 ? tenValue + one : null;
}

function readNumber(groups: Record<string, string | undefined>): number | null {
  const { whole, top, bottom, glyphWhole, glyph, digits, digitsTail, words, wordsTail } = groups;
  if (top !== undefined) {
    const value = Number(whole ?? 0) + Number(top) / Number(bottom);
    return Number.isFinite(value) ? value : null;
  }
  if (glyph !== undefined) return Number(glyphWhole ?? 0) + glyphs[glyph]!;
  if (digits !== undefined) return Number(digits.replaceAll(",", "")) + tailValue(digitsTail);
  const value = readWords(words ?? "");
  return value === null ? null : value + tailValue(wordsTail);
}

const lb = "(?:lbs?|pounds?)";
const ft = "(?:ft|foot|feet)";
const inch = "(?:in|inch|inches)";
const units: { pattern: RegExp; dimension: Dimension; factor: number }[] = [
  // Moments first, because "lb-in" also starts with a weight and "ft-lb" with a length.
  // "100 lb in total" is a weight, so "lb in" needs a hyphen or the end of a clause.
  { pattern: new RegExp(`${lb}\\s*[-·]\\s*${inch}\\b|${lb} in(?=\\s*(?:[.,;)]|$))|${inch}[\\s-]*${lb}\\b`, "iy"), dimension: "moment", factor: 1 },
  { pattern: new RegExp(`${lb}[\\s·-]*${ft}\\b|${ft}[\\s-]*${lb}\\b`, "iy"), dimension: "moment", factor: IN_PER_FT },
  { pattern: new RegExp(`${lb}\\b`, "iy"), dimension: "weight", factor: 1 },
  { pattern: new RegExp(`${ft}\\b|['’′](?!['’′]|(?!x\\s*\\d)[a-z])`, "iy"), dimension: "length", factor: IN_PER_FT },
  // "in" is also an ordinary word, as in "100 in total".
  { pattern: /inch(?:es)?\b|in\b(?!\s+(?:total|all|the|a|my|our|each)\b)|["”″]|''|’’/iy, dimension: "length", factor: 1 },
  { pattern: /(?:yards?|yds?)\b/iy, dimension: "length", factor: IN_PER_YD },
  { pattern: /(?:dollars?|bucks|usd)\b/iy, dimension: "money", factor: 1 },
  { pattern: /(?:(?:hidden|steel|metal|support)\s+)?(?:rods?|prongs?|pins?)\b/iy, dimension: "rods", factor: 1 },
];

/** What may follow a number with no unit. Anything else might be a unit this code doesn't know. */
const plainFollow =
  /^\s*(?:$|[,;:.!?)](?!\d)|[x×]\s*[\d.]|(?:long|wide|deep|length|depth|diameter|apart|total|in total|max|maximum|by|and|or|to|on|from|for|at|is|per|each|with|but|inside|please)\b)/i;
const moneyFollow = /^(?![a-z%])(?!\s*(?:k|grand|cents|hundred|thousand|million)\b)/i;

function readOne(message: string, match: RegExpMatchArray): Quantity {
  const start = match.index ?? 0;
  const end = start + match[0].length;
  const value = readNumber(match.groups ?? {});
  const before = message.slice(0, start);
  const quantity: Quantity = {
    start,
    end,
    unitEnd: end,
    value: value ?? 0,
    dimension: "bare",
    problem: value === null ? "unclear_unit" : null,
  };
  if (/[-–—+€£¥#]$/.test(before)) quantity.problem = "unclear_unit";
  if (/\$\s?$/.test(before)) {
    if (!moneyFollow.test(message.slice(end))) quantity.problem = "unclear_unit";
    return { ...quantity, dimension: "money" };
  }

  const gap = /^[\s-]*/.exec(message.slice(end))?.[0].length ?? 0;
  for (const { pattern, dimension, factor } of units) {
    pattern.lastIndex = end + gap;
    const unit = pattern.exec(message);
    if (unit) {
      const unitEnd = pattern.lastIndex;
      return { ...quantity, unitEnd, value: quantity.value * factor, dimension };
    }
  }
  if (!plainFollow.test(message.slice(end))) quantity.problem = "unclear_unit";
  return quantity;
}

const isFeet = (message: string, { dimension, end, unitEnd }: Quantity): boolean =>
  dimension === "length" && /^[\s-]*(?:f|['’′](?!['’′]))/i.test(message.slice(end, unitEnd));

/** Joins "4 ft 6 in" into one length. A "4 ft 6" with no second unit isn't clear enough. */
function joinFeetAndInches(message: string, found: readonly Quantity[]): Quantity[] {
  const joined: Quantity[] = [];
  for (const next of found) {
    const feet = joined.at(-1);
    const between = feet && message.slice(feet.unitEnd, next.start);
    if (!feet || between === undefined || !isFeet(message, feet) || feet.problem) {
      joined.push(next);
    } else if (next.dimension === "length" && /^[\s-]*(?:and\s+)?$/i.test(between)) {
      const inchesPart = !isFeet(message, next) && next.value < IN_PER_FT;
      const problem = inchesPart ? next.problem : "unclear_unit";
      joined[joined.length - 1] = {
        ...feet,
        end: next.end,
        unitEnd: next.unitEnd,
        value: feet.value + next.value,
        problem,
      };
    } else if (next.dimension === "bare" && /^[\s-]*$/.test(between)) {
      joined[joined.length - 1] = { ...feet, problem: "unclear_unit" };
      joined.push({ ...next, problem: "unclear_unit" });
    } else if (next.dimension === "bare" && /^\s*(?:[x×]|by|and|,)\s*$/i.test(between)) {
      // "4 ft x 1" could mean a foot or an inch.
      joined.push({ ...next, problem: "unclear_unit" });
    } else {
      joined.push(next);
    }
  }
  return joined;
}

/** Applies what one number says about its neighbor: "48 x 12 in", "100 to 150 lb". */
function relateNeighbors(message: string, found: readonly Quantity[]): Quantity[] {
  const related = found.map((quantity) => ({ ...quantity }));
  for (let i = related.length - 2; i >= 0; i -= 1) {
    const current = related[i]!;
    const next = related[i + 1]!;
    const between = message.slice(current.unitEnd, next.start);
    const comparable = current.dimension === next.dimension || current.dimension === "bare" || next.dimension === "bare";

    const isRange =
      /^\s*(?:-|–|—|to|or)\s*\$?$/i.test(between) ||
      (/^\s*and\s*\$?$/i.test(between) && /\bbetween\s*\$?$/i.test(message.slice(0, current.start)));
    if (isRange && comparable) {
      current.problem = "range";
      next.problem = "range";
      continue;
    }
    const isList = /^\s*(?:[x×&,]|by|(?:,\s*)?and)\s*$/i.test(between);
    if (isList && current.dimension === "bare" && next.dimension === "length") {
      const unit = message.slice(next.end, next.unitEnd);
      // A joined "4 ft 6 in" has two units, so a number before it is unclear.
      const isJoined = /[a-z'’′]/i.test(message.slice(next.start, next.end));
      if (isJoined) current.problem = "unclear_unit";
      else if (/^[\s-]*y/i.test(unit)) current.value *= IN_PER_YD;
      else if (isFeet(message, next)) current.value *= IN_PER_FT;
      current.dimension = "length";
      if (!isJoined && /^\s*[x×&]/.test(between)) current.problem = null;
    }
  }
  return related;
}

export function readQuantities(message: string): Quantity[] {
  const found = [...message.matchAll(numberPattern)].map((match) => readOne(message, match));
  return relateNeighbors(message, joinFeetAndInches(message, found));
}
