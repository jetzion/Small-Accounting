/** Matching the vendor name printed on a receipt to a vendor record, without AI. */

const SUFFIXES = new Set(["inc", "llc", "ltd", "co", "corp", "corporation", "company", "incorporated", "limited"]);

/** Lowercase words without punctuation, "&" as "and", no leading "the", no company suffixes. */
export function nameWords(name: string): string[] {
  const words = name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words[0] === "the") words.shift();
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1])) words.pop();
  return words;
}

/**
 * The vendor whose name matches the receipt's: the same words, or else all of the vendor's
 * words appearing in order within the receipt's (e.g. "Home Depot" in "THE HOME DEPOT #4521").
 * The longest such name wins; a tie, or no match, gives null.
 */
export function matchVendor<V extends { name: string }>(receiptName: string | null, vendors: V[]): V | null {
  if (!receiptName) return null;
  const text = ` ${nameWords(receiptName).join(" ")} `;
  if (text.trim() === "") return null;

  const scored = vendors
    .map((v) => ({ v, words: nameWords(v.name).join(" ") }))
    .filter(({ words }) => words.length >= 3)
    .map(({ v, words }) => ({ v, exact: text.trim() === words, contained: text.includes(` ${words} `), length: words.length }));

  const exact = scored.filter((s) => s.exact);
  if (exact.length) return exact.length === 1 ? exact[0].v : null;
  const contained = scored.filter((s) => s.contained).sort((a, b) => b.length - a.length);
  if (contained.length === 0 || (contained.length > 1 && contained[0].length === contained[1].length)) return null;
  return contained[0].v;
}
