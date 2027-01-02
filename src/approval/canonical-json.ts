/**
 * One text for one value: no spaces, object keys sorted by UTF-16 code unit,
 * lists in their own order, and numbers and strings as JSON.stringify writes them.
 * These are the rules of RFC 8785. Throws for anything that JSON can't hold,
 * because JSON.stringify would drop it or turn it into null without a word.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "string") {
    // Half of a surrogate pair has no UTF-8 form, so different texts could share a hash.
    if (/\p{Surrogate}/u.test(value)) throw new TypeError("canonical JSON can't hold half a character");
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError(`canonical JSON can't hold ${value}`);
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const fields = value as Record<string, unknown>;
    // The default order of sort() is by UTF-16 code unit, whatever the machine's language.
    const entries = Object.keys(fields)
      .sort()
      .map((key) => `${canonicalJson(key)}:${canonicalJson(fields[key])}`);
    return `{${entries.join(",")}}`;
  }
  throw new TypeError(`canonical JSON can't hold a value of type ${typeof value}`);
}
