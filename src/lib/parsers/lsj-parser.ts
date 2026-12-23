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

  // Extract grammatical info that appears between <orth> and the first <sense>
  let grammar = extractGrammar(entryFree);

  // Many short entries keep their text outside any <sense>, or have only a
  // quotation. Show the whole text rather than nothing.
  if (!senses.some(hasContent)) {
    const plain = extractPlainEntry(entryFree);
    senses.length = 0;
    if (plain.text) {
      grammar = plain.grammar;
      senses.push({ level: UNNUMBERED, label: '', definition: plain.text, subsenses: [], citations: [] });
    }
  }

  return {
    id,
    lemma,
    lemmaNormalized,
    shortDef: null, // shortDef is populated separately from shortdefs data
    grammar,
    senses,
    citations,
    crossRefs,
    source,
  };
}

/** Level of a sense that holds the text of an entry without numbered senses. */
const UNNUMBERED = 0;

function hasContent(sense: Sense): boolean {
  return Boolean(sense.definition) || sense.citations.length > 0 || sense.subsenses.some(hasContent);
}

/**
 * Read an entry as running text, in document order. The gender and endings that
 * open it become its grammar, as they do for other entries.
 */
function extractPlainEntry(entryFree: Element): { grammar: string | null; text: string } {
  const nodes = Array.from(entryFree.childNodes);
  const rest = nodes.slice(nodes.indexOf(entryFree.querySelector(':scope > orth')!) + 1);

  const grammar: string[] = [];
  while (rest.length > 0) {
    const text = rest[0].textContent?.trim() ?? '';
    if (/^(gen|itype)$/.test(rest[0].nodeName)) grammar.push(text);
    else if (!/^[\s,]*$/.test(text)) break;
    rest.shift();
  }

  const parts: string[] = [];
  const collect = (node: Node) => {
    const text = node.textContent?.replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (node.nodeName === 'bibl') parts.push(`\u2039${text}\u203A`);
    else if (node.nodeType === 3 /* TEXT_NODE */) parts.push(text);
    else node.childNodes.forEach(collect);
  };
  rest.forEach(collect);

  // The source often has no space between an element and the text around it
  const text = parts.reduce((joined, part) => {
    const attached = /^[,.;:·!?)\]]|^-(?!\p{L})/u.test(part) || /[([]$/.test(joined);
    return joined + (attached ? '' : ' ') + part;
  }, '');

  return {
    grammar: grammar.join(', ') || null,
    text: text.replace(/^[\s,;:.]+/, '').replace(/[\s,;:]+$/, ''),
  };
}

/**
 * Extract grammatical info (gender, inflection type, etc.) from elements
 * that appear between <orth> and the first <sense>.
 */
function extractGrammar(entryFree: Element): string | null {
  const grammarTags = new Set(['gen', 'itype', 'gramGrp', 'gram', 'pos', 'number']);
  const parts: string[] = [];
  for (const node of Array.from(entryFree.childNodes)) {
    if (node.nodeType === 1 /* ELEMENT_NODE */) {
      const el = node as Element;
      if (el.tagName === 'sense') break; // stop at first sense
      if (grammarTags.has(el.tagName)) {
        const text = el.textContent?.trim();
        if (text) parts.push(text);
      }
    }
  }
  if (parts.length === 0) return null;
  return parts.join(', ');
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

  // Extract definition text from <tr> elements and direct text content
  const definition = extractDefinition(el);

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
 * Extract definition text from a sense element.
 * Looks for <tr> (translation) elements and collects their text.
 */
function extractDefinition(senseEl: Element): string {
  const trElements = Array.from(senseEl.children).filter(
    (el) => el.tagName === 'tr',
  );

  if (trElements.length > 0) {
    // Collect definition text: <tr>, <foreign>, <xr>, <title> elements
    // plus text nodes that appear before the first <bibl>/<cit>.
    // Filter out known citation markers (ap., cf., tit., etc.)
    const citMarkers = /^(ap\.?|cf\.?|v\.?|s\.?v\.?|l\.?c\.?|tit\.?|al\.?|M|codd\.?)$/i;
    const parts: string[] = [];
    const trParts: string[] = [];
    for (const node of Array.from(senseEl.childNodes)) {
      if (node.nodeType === 1 /* ELEMENT_NODE */) {
        const el = node as Element;
        if (el.tagName === 'sense') {
          break; // Stop at subsenses
        }
        if (el.tagName === 'cit') {
          // Include inline citations with markup for styling
          const quote = el.querySelector('quote');
          const foreignInCit = el.querySelector('foreign');
          const bibl = el.querySelector('bibl');
          const greekText = quote?.textContent?.trim() || foreignInCit?.textContent?.trim() || '';
          const author = bibl?.querySelector('author')?.textContent?.trim() ?? '';
          const title = bibl?.querySelector('title')?.textContent?.trim() ?? '';
          const scope = bibl?.querySelector('biblScope')?.textContent?.trim() ?? '';
          const citParts: string[] = [];
          if (greekText) citParts.push('\u00AB' + greekText + '\u00BB');
          if (author) citParts.push(author);
          if (title) citParts.push(title);
          if (scope) citParts.push(scope);
          if (citParts.length > 0) {
            parts.push('\u2039' + citParts.join(' ') + '\u203A');
          }
          continue;
        }
        if (el.tagName === 'bibl') {
          // Standalone bibl: include as reference
          const author = el.querySelector('author')?.textContent?.trim() ?? '';
          const title = el.querySelector('title')?.textContent?.trim() ?? '';
          const scope = el.querySelector('biblScope')?.textContent?.trim() ?? '';
          const citParts = [author, title, scope].filter(Boolean).join(' ');
          if (citParts) parts.push('\u2039' + citParts + '\u203A');
          continue;
        }
        if (el.tagName === 'tr') {
          const text = el.textContent?.trim();
          if (text) trParts.push(text);
        } else if (el.tagName === 'foreign' || el.tagName === 'xr' || el.tagName === 'title' || el.tagName === 'gramGrp' || el.tagName === 'gram' || el.tagName === 'pos' || el.tagName === 'tns' || el.tagName === 'mood' || el.tagName === 'orth' || el.tagName === 'itype' || el.tagName === 'gen' || el.tagName === 'etym' || el.tagName === 'placeName' || el.tagName === 'abbr' || el.tagName === 'pron' || el.tagName === 'per' || el.tagName === 'number' || el.tagName === 'lbl' || el.tagName === 'ref') {
          const text = el.textContent?.trim();
          if (text) parts.push(text);
        }
      } else if (node.nodeType === 3 /* TEXT_NODE */) {
        const text = node.textContent?.trim();
        if (text && !citMarkers.test(text.replace(/[,;.]/g, ''))) {
          parts.push(text);
        }
      }
    }
    const trText = trParts.join('; ');
    if (trText && parts.length > 0) {
      let result = (trText + ' ' + parts.join(' ')).replace(/\s+/g, ' ').trim();
      result = result.replace(/^[,;.:\s]+/, '').replace(/[,;.:\s]+$/, '');
      return result;
    }
    if (trText) return trText;
    if (parts.length > 0) {
      let result = parts.join(' ').replace(/\s+/g, ' ').trim();
      result = result.replace(/^[,;.:\s]+/, '').replace(/[,;.:\s]+$/, '');
      return result;
    }
    return trElements.map((tr) => tr.textContent?.trim() ?? '').join('; ');
  }

  // Fallback: collect text from definition-bearing elements only.
  // Stop at the first <bibl> or <cit> (citation apparatus).
  // Include: <title>, <foreign>, <xr>, <ref>, <itype>, <lbl>, and connecting text nodes
  // that appear BEFORE the first citation.
  const defTags = new Set(['title', 'foreign', 'xr', 'ref', 'itype', 'lbl', 'tr', 'gramGrp', 'gram', 'pos', 'tns', 'mood', 'orth', 'gen', 'etym', 'placeName', 'abbr', 'pron', 'per', 'number']);
  const textParts: string[] = [];

  for (const node of Array.from(senseEl.childNodes)) {
    if (node.nodeType === 1 /* ELEMENT_NODE */) {
      const el = node as Element;
      if (el.tagName === 'sense') break; // Stop at subsenses
      if (el.tagName === 'bibl' || el.tagName === 'cit') continue; // Skip citations
      if (defTags.has(el.tagName)) {
        const text = el.textContent?.trim();
        if (text) textParts.push(text);
      }
    } else if (node.nodeType === 3 /* TEXT_NODE */) {
      const text = node.textContent?.trim();
      // Only include connecting words/punctuation, not citation markers
      if (text && !/^(ap\.?|cf\.?|v\.?|s\.?v\.?|l\.?c\.?|tit\.?|al\.?)$/i.test(text)) {
        textParts.push(text);
      }
    }
  }

  let result = textParts.join(' ').replace(/\s+/g, ' ').trim();
  // Clean up LSJ notation: normalize punctuation spacing
  result = result
    .replace(/\s*,\s*/g, ', ')       // normalize comma spacing
    .replace(/\s*=\s*/g, ' = ')      // normalize equals spacing
    .replace(/^[,;.:\s]+/, '')        // strip leading punctuation
    .replace(/[,;.:\s]+$/, '')        // strip trailing punctuation
    .replace(/^\s*,\s*=\s*/, '= ')  // ",= X" → "= X"
    .trim();
  // Skip definitions that are just punctuation/whitespace
  if (!result || /^[,;.=:\s]*$/.test(result)) {
    return '';
  }
  return result;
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
 * Parse LSJ XML using a streaming SAX-style approach.
 * Extracts <entryFree>...</entryFree> blocks from the XML string using
 * a state machine, then parses each block individually. This avoids
 * loading the entire DOM tree into memory at once.
 *
 * @param xml - The full XML string to parse
 * @param onEntry - Callback invoked for each successfully parsed entry
 * @returns The total number of entries parsed
 */
export function parseLSJStream(xml: string, onEntry: EntryCallback): number {
  let count = 0;
  let id = 1;
  let startIdx = 0;

  const openTag = '<entryFree';
  const closeTag = '</entryFree>';

  while (startIdx < xml.length) {
    const entryStart = xml.indexOf(openTag, startIdx);
    if (entryStart === -1) break;

    const entryEnd = xml.indexOf(closeTag, entryStart);
    if (entryEnd === -1) break;

    const entryXml = xml.slice(entryStart, entryEnd + closeTag.length);
    const entry = parseEntry(entryXml, id);

    if (entry) {
      onEntry(entry);
      count++;
      id++;
    }

    startIdx = entryEnd + closeTag.length;
  }

  return count;
}
