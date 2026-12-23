/**
 * Offers to rebuild a dictionary that an earlier version of the app built. Its
 * entries have gaps and words out of order, which only the sources can mend.
 */

import type { AppShell } from '@/components/app-shell';
import { buildDictionary, DownloadError, isOutdated } from './build-dictionary';
import type { SearchEngine } from './search-engine';

const STORAGE_KEY = 'diogenes-rebuild-later';
const ASK_AGAIN_AFTER = 7 * 24 * 60 * 60 * 1000;
const DONE_NOTICE_TIME = 8000;

/** Browsers can refuse access to storage; then the offer just returns sooner. */
function wasPutOff(now: number): boolean {
  try {
    return now - Number(localStorage.getItem(STORAGE_KEY) ?? 0) < ASK_AGAIN_AFTER;
  } catch {
    return false;
  }
}

function putOff(now: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(now));
  } catch { /* asked again next time */ }
}

export function offerRebuild(engine: SearchEngine, shell: AppShell, version: string | null): void {
  if (!isOutdated(version) || !navigator.onLine || wasPutOff(Date.now())) return;

  const later = {
    label: 'Not now',
    run: () => {
      putOff(Date.now());
      shell.showNotice('');
    },
  };

  const rebuild = async () => {
    const showProgress = (done: number) => shell.showNotice(
      'Rebuilding the dictionary. You can keep using it, but leave this page open.',
      `${Math.round(done * 100)}%`,
    );
    showProgress(0);
    try {
      await buildDictionary(engine, ({ done }) => showProgress(done));
      await shell.reloadEntries();
      const finished = 'The dictionary is rebuilt.';
      shell.showNotice(finished);
      setTimeout(() => {
        if (shell.notice === finished) shell.showNotice('');
      }, DONE_NOTICE_TIME);
    } catch (err) {
      console.warn('Could not rebuild the dictionary:', err);
      shell.showNotice(
        err instanceof DownloadError
          ? 'The download didn\u2019t finish, so your dictionary is unchanged. Check your internet connection, then try again.'
          : 'The dictionary couldn\u2019t be rebuilt, so yours is unchanged. Free up some storage, then try again.',
        '',
        [{ label: 'Try again', primary: true, run: rebuild }, later],
      );
    }
  };

  shell.showNotice(
    'Some entries in your dictionary have missing or jumbled text. Rebuilding it fixes them. It downloads about 65 MB and keeps your history and saved words.',
    '',
    [{ label: 'Rebuild dictionary', primary: true, run: rebuild }, later],
  );
}
