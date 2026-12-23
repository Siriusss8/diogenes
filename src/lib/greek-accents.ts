/**
 * Accents, breathings and edits for the on-screen Greek keyboard.
 * Each edit takes the text and cursor, and returns both as they should be after.
 */

export interface TextEdit {
  text: string;
  caret: number;
}

export type GreekMark =
  | 'acute' | 'grave' | 'circumflex' | 'smooth' | 'rough' | 'iota' | 'diaeresis';

/** The combining character for each mark, and the slot it fills on a letter. */
const MARKS: Record<GreekMark, { char: string; slot: number }> = {
  // Unicode composes these in slot order. Marks sharing a slot replace each other.
  smooth: { char: '\u0313', slot: 0 },
  rough: { char: '\u0314', slot: 0 },
  diaeresis: { char: '\u0308', slot: 0 },
  acute: { char: '\u0301', slot: 1 },
  grave: { char: '\u0300', slot: 1 },
  circumflex: { char: '\u0342', slot: 1 },
  iota: { char: '\u0345', slot: 2 },
};

/** Where the letter before the cursor starts, counting any separate accents as part of it. */
function letterStart(text: string, caret: number): number {
  let start = caret;
  while (start > 0 && /\p{M}/u.test(text[start - 1])) start--;
  return Math.max(0, start - (/[\uDC00-\uDFFF]/.test(text[start - 1] ?? '') ? 2 : 1));
}

/**
 * Put a mark on the letter before the cursor, or take it off if already there.
 * Returns null when Greek has no such letter, for example a circumflex on ε.
 */
export function applyMark(text: string, caret: number, mark: GreekMark): TextEdit | null {
  const start = letterStart(text, caret);
  const [letter = '', ...marks] = text.slice(start, caret).normalize('NFD');
  if (!/[αεηιουωρ]/i.test(letter)) return null;

  const slots = ['', '', ''];
  for (const char of marks) {
    const known = Object.values(MARKS).find(m => m.char === char);
    if (!known) return null;
    slots[known.slot] = char;
  }
  const { char, slot } = MARKS[mark];
  slots[slot] = slots[slot] === char ? '' : char;

  const composed = (letter + slots.join('')).normalize('NFC');
  if (composed.length !== 1) return null;
  return { text: text.slice(0, start) + composed + text.slice(caret), caret: start + 1 };
}

/** Replace the selection, or insert at the cursor. */
export function insertText(text: string, start: number, end: number, inserted: string): TextEdit {
  return { text: text.slice(0, start) + inserted + text.slice(end), caret: start + inserted.length };
}

/** Delete the selection, or else the letter before the cursor with its accents. */
export function deleteBack(text: string, start: number, end: number): TextEdit {
  const from = start === end ? letterStart(text, start) : start;
  return { text: text.slice(0, from) + text.slice(end), caret: from };
}
