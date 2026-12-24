export interface DictionaryEntry {
  id: number;
  lemma: string;              // polytonic Greek headword
  lemmaNormalized: string;    // accent-stripped
  shortDef: string | null;    // one-line gloss
  grammar: string | null;     // grammatical info (gender, declension, etc.)
  senses: Sense[];            // hierarchical sense tree
  citations: Citation[];
  crossRefs: string[];        // lemmas of cross-referenced entries
  source: string;
}

export interface Sense {
  level: number;              // nesting depth (I, A, 1, a, etc.)
  label: string;              // sense number/letter
  definition: string;
  subsenses: Sense[];
  citations: Citation[];
}

export interface Citation {
  author: string;
  work: string;
  reference: string;          // e.g., "Il.1.1"
  text?: string;              // quoted Greek text
}

export interface MorphAnalysis {
  form: string;               // the inflected form queried
  lemma: string;              // headword, as Morpheus spells it
  headword: string | null;    // the same as the dictionary spells it, if it has it
  partOfSpeech: string;
  parsing: MorphParsing;
}

export interface MorphParsing {
  tense?: string;
  mood?: string;
  voice?: string;
  person?: string;
  number?: string;
  case?: string;
  gender?: string;
  degree?: string;
}

export interface HistoryItem {
  id: number;
  query: string;
  timestamp: number;
}

export interface BookmarkItem {
  id: number;
  lemma: string;
  timestamp: number;
}

export interface DbStatus {
  isReady: boolean;
  setupRequired: boolean;
  /** Whether the device's own storage is open. If not, the database is a temporary, empty one. */
  stored: boolean;
  version: string | null;
  entryCount: number;
  morphCount: number;
}

export interface UpdateInfo {
  currentVersion: string;
  availableVersion: string;
  changelogUrl?: string;
  estimatedSize: number;
}
