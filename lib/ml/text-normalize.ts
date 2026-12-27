/**
 * Text normalization and numeric rounding utilities mirroring src/preprocessing.py.
 */

export function normalizeSearchString(text: string): string {
  if (!text) return "";
  // NFKD decompose and strip combining marks (accents)
  const stripped = text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  // Convert middle dots, replacement chars, hyphens, underscores, slashes, colons, dots to spaces
  const punctuationCleaned = stripped.replace(
    /[\u00b7\u2022\ufffd\-_/\\:.]/g,
    " "
  );
  // Remove remaining non-alphanumeric / non-whitespace chars (matching Python [^\w\s])
  const alnumOnly = punctuationCleaned.replace(/[^\p{L}\p{N}_\s]/gu, "");
  return alnumOnly.replace(/\s+/g, " ").trim().toLowerCase();
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function clip(value: number, low: number, high: number): number {
  if (value < low) return low;
  if (value > high) return high;
  return value;
}
