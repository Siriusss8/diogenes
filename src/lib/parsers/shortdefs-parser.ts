/**
 * Shortdefs TSV Parser
 *
 * Parses tab-separated files from the helmadik/shortdefs repository.
 * Each line maps a Greek lemma to a short English gloss:
 *
 *   λόγος\tword, speech, account, reason
 *   ἄνθρωπος\thuman being, person
 *
 * Lines are split by tab. Empty lines and malformed rows (missing tab,
 * empty fields) are skipped gracefully.
 */

export interface ShortDefEntry {
  lemma: string;
  shortDef: string;
}

/**
 * Parse a shortdefs TSV string into an array of {lemma, shortDef} pairs.
 *
 * Rules:
 * - Lines are split by newline (\n or \r\n)
 * - Each line is split by the first tab character
 * - Empty lines are skipped
 * - Lines without a tab are skipped (malformed)
 * - Lines where either lemma or shortDef is empty after trimming are skipped
 * - Extra tabs beyond the first are included in the shortDef value
 * - Both lemma and shortDef are trimmed of leading/trailing whitespace
 */
export function parseShortdefs(tsv: string): ShortDefEntry[] {
  const results: ShortDefEntry[] = [];
  const lines = tsv.split(/\r?\n/);

  for (const line of lines) {
    // Skip empty or whitespace-only lines
    if (!line.trim()) continue;

    // Find the first tab character
    const tabIndex = line.indexOf('\t');

    // Skip lines without a tab (malformed)
    if (tabIndex === -1) continue;

    const lemma = line.slice(0, tabIndex).trim();
    const shortDef = line.slice(tabIndex + 1).trim();

    // Skip if either field is empty after trimming
    if (!lemma || !shortDef) continue;

    results.push({ lemma, shortDef });
  }

  return results;
}
