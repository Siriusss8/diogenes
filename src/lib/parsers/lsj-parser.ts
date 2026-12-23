/**
 * LSJ XML Parser
 *
 * Parses TEI-encoded LSJ (Liddell-Scott-Jones) XML data into DictionaryEntry objects.
 * Uses DOMParser for parsing individual <entryFree> elements, suitable for
 * browser/worker contexts.
 *
 * For large XML files, use parseLSJStream() which processes entries one at a time
 * via a SAX-style state machine to keep memory usage low.
 */

import type { Citation, DictionaryEntry, Sense } from '@/types/index';

/**
 * Normalize a Greek string by stripping all combining diacritical marks
 * and folding sigma variants to a single form.
 * Uses Unicode NFD decomposition then removes combining characters (U+0300–U+036F).
 * Final sigma (ς) and lunate sigma (ϲ) are folded to medial sigma (σ)
 * so stored lemmas match transliterated search queries (which emit medial sigma).
 */
export function normalizeLemma(greek: string): string {
  return greek
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .replace(/[\u03C2\u03F2]/g, '\u03C3');
}

/**
 * Parse a single <entryFree> XML element string into a DictionaryEntry.
 * Returns null if the element cannot be parsed or lacks required data.
 */
export function parseEntry(xml: string, id: number): DictionaryEntry | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');

  const entryFree = doc.querySelector('entryFree');
  if (!entryFree) {
    // Try parsing as if the xml IS the entryFree content wrapped
    const wrapped = parser.parseFromString(`<root>${xml}</root>`, 'text/xml');
    const entry = wrapped.querySelector('entryFree');
    if (!entry) return null;
    return extractEntry(entry, id);
  }

  return extractEntry(entryFree, id);
}

/**
 * Extract a DictionaryEntry from a parsed <entryFree> DOM element.
 */
function extractEntry(entryFree: Element, id: number): DictionaryEntry | null {
  // Extract lemma from <orth> element
  const orthEl = entryFree.querySelector('orth');
  const lemma = orthEl?.textContent?.trim() ?? '';

  if (!lemma) return null;

  const lemmaNormalized = normalizeLemma(lemma);

  // Extract senses hierarchy
  const senses = extractSenses(entryFree);

  // Extract citations from top-level (not inside senses)
  const citations = extractCitations(entryFree);

  // Extract cross-references
  const crossRefs = extractCrossRefs(entryFree);

  // Determine source
  const source = 'lsj';

  // Principal parts, origins and the whole of many short entries stand outside
  // any <sense>. They open the entry, so they come first here too.
  if (!senses.some(hasContent)) senses.length = 0;
  const opening = extractOpening(entryFree);
  if (opening.text) {
    senses.unshift({ level: UNNUMBERED, label: '', definition: opening.text, subsenses: [], citations: [] });
  }

  return {
    id,
    lemma,
    lemmaNormalized,
    shortDef: null, // shortDef is populated separately from shortdefs data
    grammar: opening.grammar,
    senses,
    citations,
    crossRefs,
    source,
  };
}

/** Level of a sense that holds the text outside the numbered senses. */
const UNNUMBERED = 0;

function hasContent(sense: Sense): boolean {
  return Boolean(sense.definition) || sense.citations.length > 0 || sense.subsenses.some(hasContent);
}

/**
 * Read the text outside the numbered senses. The gender and endings that open it
 * become the entry's grammar.
 */
function extractOpening(entryFree: Element): { grammar: string | null; text: string } {
  const nodes = Array.from(entryFree.childNodes);
  const rest = nodes.slice(nodes.indexOf(entryFree.querySelector(':scope > orth')!) + 1);

  const grammar: string[] = [];
  while (rest.length > 0) {
    const text = rest[0].textContent?.trim() ?? '';
    // (A), (B)… tell apart words that are spelled the same
    const homograph = /^,?\s*(\([A-F]\))[\s,]*$/.exec(text)?.[1];
    if (homograph) grammar.push(homograph);
    else if (/^(gen|itype)$/.test(rest[0].nodeName)) grammar.push(text);
    else if (!/^[\s,]*$/.test(text)) break;
    rest.shift();
  }

  return { grammar: grammar.join(', ') || null, text: readText(rest) };
}

/** Surround the words the source marks as a translation. Never seen in the source. */
export const TRANSLATION_START = '\uE000';
export const TRANSLATION_END = '\uE001';

/**
 * Read nodes as running text, in document order, leaving out nested senses.
 * References become \u2039\u2026\u203A, and translations are marked, so that they can be told
 * from the words around them.
 */
function readText(nodes: Node[]): string {
  const parts: string[] = [];
  const collect = (node: Node) => {
    if (node.nodeName === 'sense') return;
    const text = node.textContent?.replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (node.nodeName === 'bibl') parts.push(`\u2039${text}\u203A`);
    else if (node.nodeName === 'tr') parts.push(TRANSLATION_START + text + TRANSLATION_END);
    else if (node.nodeType === 3 /* TEXT_NODE */) parts.push(text);
    else node.childNodes.forEach(collect);
  };
  nodes.forEach(collect);

  // The source often has no space between an element and the text around it
  const text = parts.reduce((joined, part) => {
    if (joined.endsWith(TRANSLATION_END) && part.startsWith(TRANSLATION_START)) return `${joined}; ${part}`;
    const attached = /^[,.;:\u00B7!?)\]]|^-(?!\p{L})|^['\u2019]s\b/u.test(part) || /[([\u2014]$/.test(joined);
    return joined + (attached ? '' : ' ') + part;
  }, '');

  const trimmed = text.replace(/^[\s,;:.]+/, '').replace(/[\s,;:]+$/, '');
  return /[\p{L}\p{N}=]/u.test(trimmed) ? trimmed : '';
}

/**
 * Extract the hierarchical sense tree from an element.
 * Handles nested <sense> elements with level and n attributes.
 */
function extractSenses(parent: Element): Sense[] {
  // Get only direct child <sense> elements
  const senseElements = Array.from(parent.children).filter(
    (el) => el.tagName === 'sense',
  );

  return senseElements.map((el) => parseSenseElement(el));
}

/**
 * Parse a single <sense> element into a Sense object, recursively handling subsenses.
 */
function parseSenseElement(el: Element): Sense {
  const label = el.getAttribute('n') ?? '';
  const level = parseInt(el.getAttribute('level') ?? '1', 10);

  const definition = readText(Array.from(el.childNodes));

  // Extract citations within this sense
  const citations = extractCitations(el);

  // Recursively extract subsenses
  const subsenses = extractSenses(el);

  return {
    level,
    label,
    definition,
    subsenses,
    citations,
  };
}

/**
 * Extract citations from <bibl> elements within a parent element.
 * Only extracts direct child citations (not from nested senses).
 */
function extractCitations(parent: Element): Citation[] {
  const citations: Citation[] = [];
  const biblElements = parent.querySelectorAll(':scope > bibl');

  for (const bibl of Array.from(biblElements)) {
    const author = bibl.querySelector('author')?.textContent?.trim() ?? '';
    const work = bibl.querySelector('title')?.textContent?.trim() ?? '';
    const reference = bibl.textContent?.trim() ?? '';
    const quoteEl = bibl.querySelector('quote');
    const text = quoteEl?.textContent?.trim();

    if (author || work || reference) {
      citations.push({
        author,
        work,
        reference,
        ...(text ? { text } : {}),
      });
    }
  }

  return citations;
}

/**
 * Extract cross-references from <ref> elements.
 */
function extractCrossRefs(parent: Element): string[] {
  const refs: string[] = [];
  const refElements = parent.querySelectorAll('ref');

  for (const ref of Array.from(refElements)) {
    const target = ref.getAttribute('target') ?? ref.textContent?.trim() ?? '';
    if (target) {
      refs.push(target);
    }
  }

  return refs;
}

/**
 * Parse a complete LSJ XML document string into an array of DictionaryEntry objects.
 * Suitable for smaller XML fragments or when the full document fits in memory.
 */
export function parseLSJ(xml: string): DictionaryEntry[] {
  const entries: DictionaryEntry[] = [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');

  const entryElements = doc.querySelectorAll('entryFree');
  let id = 1;

  for (const el of Array.from(entryElements)) {
    const entry = extractEntry(el, id);
    if (entry) {
      entries.push(entry);
      id++;
    }
  }

  return entries;
}

/**
 * Callback type for streaming parser.
 */
export type EntryCallback = (entry: DictionaryEntry) => void;

/**
 * Read the entries of an LSJ XML file one at a time, so that the caller can
 * pause between them. Finds each <entryFree>...</entryFree> block in the string
 * and parses it by itself, which avoids holding the whole DOM tree in memory.
 *
 * @returns Each entry, and how far into the file it ends, from 0 to 1
 */
export function* readLSJEntries(xml: string): Generator<{ entry: DictionaryEntry; position: number }> {
  let id = 1;
  let startIdx = 0;

  const openTag = '<entryFree';
  const closeTag = '</entryFree>';

  while (startIdx < xml.length) {
    const entryStart = xml.indexOf(openTag, startIdx);
    if (entryStart === -1) break;

    const entryEnd = xml.indexOf(closeTag, entryStart);
    if (entryEnd === -1) break;

    startIdx = entryEnd + closeTag.length;
    const entry = parseEntry(xml.slice(entryStart, startIdx), id);
    if (entry) {
      id++;
      yield { entry, position: startIdx / xml.length };
    }
  }
}

/**
 * Parse a whole LSJ XML file in one go.
 *
 * @param xml - The full XML string to parse
 * @param onEntry - Callback invoked for each successfully parsed entry
 * @returns The total number of entries parsed
 */
export function parseLSJStream(xml: string, onEntry: EntryCallback): number {
  let count = 0;
  for (const { entry } of readLSJEntries(xml)) {
    onEntry(entry);
    count++;
  }
  return count;
}
