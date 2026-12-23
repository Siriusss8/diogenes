/**
 * Morpheus Data Parser
 *
 * Reads the Morpheus XML, which holds one record per inflected form:
 *
 *   <t><i>1</i><f>λόγων</f><b>λογων</b><l>λόγος</l><e>λογος</e><p>n-p---mg-</p>…</t>
 *
 * where f is the form, l its headword and p its grammatical tag (morph-tags.ts
 * explains those). The file is over 200 MB, so it is read in pieces, and forms
 * that differ only in accents or vowel lengths are combined: a lookup ignores
 * those differences, and it makes the database about five times smaller.
 */

import { normalizeForm } from '@/lib/transliterator';

export interface MorphRow {
  formNormalized: string;
  lemma: string;
  /** Every tag the form can have for this headword, separated by spaces. */
  tags: string;
}

const RECORD = /<f>([^<]*)<\/f>\s*<b>[^<]*<\/b>\s*<l>([^<]*)<\/l>\s*<e>[^<]*<\/e>\s*<p>([^<]*)<\/p>/g;
const RECORD_END = '</t>';

/**
 * Create a parser that takes the XML in pieces of any size. The records of one
 * headword follow each other, so its rows are passed on when the next begins.
 */
export function createMorpheusParser(onRow: (row: MorphRow) => void): {
  write(text: string): void;
  end(): void;
} {
  let pending = '';
  let lemma = '';
  let tagsByForm = new Map<string, Set<string>>();

  function flush(): void {
    for (const [formNormalized, tags] of tagsByForm) {
      onRow({ formNormalized, lemma, tags: [...tags].join(' ') });
    }
    tagsByForm = new Map();
  }

  return {
    write(text) {
      pending += text;
      const end = pending.lastIndexOf(RECORD_END);
      if (end === -1) return;

      for (const [, form, headword, tag] of pending.slice(0, end).matchAll(RECORD)) {
        const formNormalized = normalizeForm(form);
        if (!formNormalized || !headword || !tag) continue;

        if (headword !== lemma) {
          flush();
          lemma = headword;
        }
        const tags = tagsByForm.get(formNormalized);
        if (tags) tags.add(tag);
        else tagsByForm.set(formNormalized, new Set([tag]));
      }
      pending = pending.slice(end + RECORD_END.length);
    },
    end: flush,
  };
}
