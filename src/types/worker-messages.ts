import type {
  DictionaryEntry,
  MorphAnalysis,
  HistoryItem,
  BookmarkItem,
  DbStatus,
} from './index';
import type { MorphRow } from '@/lib/parsers/morpheus-parser';

/** Distributive Omit that preserves discriminated union members. */
export type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

export type WorkerRequest =
  | { id: string; type: 'search'; query: string; limit?: number }
  | { id: string; type: 'lookup'; lemma: string }
  | { id: string; type: 'morphology'; form: string }
  | { id: string; type: 'autocomplete'; prefix: string; limit?: number }
  | { id: string; type: 'history.add'; query: string }
  | { id: string; type: 'history.list' }
  | { id: string; type: 'bookmark.add'; lemma: string; timestamp?: number }
  | { id: string; type: 'bookmark.remove'; lemma: string }
  | { id: string; type: 'bookmark.list' }
  | { id: string; type: 'status' }
  | { id: string; type: 'setup.beginEntries' }
  | { id: string; type: 'setup.insertEntries'; entries: Array<{id: number; lemma: string; lemmaNormalized: string; shortDef: string | null; content: string; source: string}> }
  | { id: string; type: 'setup.finishEntries'; version: string }
  | { id: string; type: 'setup.clearLeftovers' }
  | { id: string; type: 'setup.beginMorphology' }
  | { id: string; type: 'setup.insertMorphology'; rows: MorphRow[] }
  | { id: string; type: 'setup.setMetadata'; key: string; value: string };

export type WorkerResponse =
  | { id: string; type: 'results'; entries: DictionaryEntry[]; suggestions?: string[] }
  | { id: string; type: 'entry'; entry: DictionaryEntry | null }
  | { id: string; type: 'morphology'; analyses: MorphAnalysis[] }
  | { id: string; type: 'autocomplete'; suggestions: string[] }
  | { id: string; type: 'history'; items: HistoryItem[] }
  | { id: string; type: 'bookmarks'; items: BookmarkItem[] }
  | { id: string; type: 'status'; status: DbStatus }
  | { id: string; type: 'setup.done'; more?: boolean }
  | { id: string; type: 'error'; message: string };
