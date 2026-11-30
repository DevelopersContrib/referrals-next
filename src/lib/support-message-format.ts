/**
 * Normalize support message bodies for storage and admin display.
 * Inbound mail often arrives as messy HTML→text with entities and quote noise.
 */

const ENTITY_MAP: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  mdash: "—",
  ndash: "–",
  hellip: "…",
};

/** Decode common HTML entities (named + numeric). */
export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&([a-z]+);/gi, (match, name: string) => {
      const mapped = ENTITY_MAP[name.toLowerCase()];
      return mapped ?? match;
    });
}

/** HTML → readable plain text for ingest. */
export function htmlToSupportText(html: string): string {
  const withBreaks = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|tr|h[1-6]|li|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[^>]+>/g, " ");
  return formatSupportMessageBody(withBreaks);
}

/**
 * Clean a stored message for display (and for plain-text ingest).
 * Collapses whitespace, trims quote/signature junk lightly, keeps paragraph breaks.
 */
export function formatSupportMessageBody(raw: string): string {
  let s = decodeHtmlEntities(String(raw || ""));
  s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // Soft-strip common email quote / reply headers (keep content above).
  const quoteCut = s.search(
    /\n(?:On .+ wrote:|From:\s+.+\nSent:\s+|-{2,}\s*Original Message\s*-{2,}|_{5,})/i,
  );
  if (quoteCut >= 24) s = s.slice(0, quoteCut).trimEnd();
  // Drop trailing signature blocks that are only dashes + company boilerplate noise.
  s = s.replace(/\n--\s*\n[\s\S]*$/m, (block, offset) =>
    offset > 40 ? "" : block,
  );
  s = s
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s.slice(0, 8000);
}

/** Friendly author label for the admin thread. */
export function supportAuthorLabel(
  authorType: string,
  isInternal: boolean,
): string {
  if (isInternal) return "Internal note";
  switch (authorType) {
    case "customer":
    case "requester":
      return "Customer";
    case "staff":
      return "Staff";
    case "agent":
      return "AI agent";
    case "system":
      return "System";
    default:
      return authorType.replace(/_/g, " ");
  }
}
