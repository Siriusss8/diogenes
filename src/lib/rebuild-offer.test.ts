import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { AppShell, NoticeAction } from '@/components/app-shell';
import { buildDictionary, DownloadError } from './build-dictionary';
import { CURRENT_VERSION } from './db-builder';
import { offerRebuild } from './rebuild-offer';
import type { SearchEngine } from './search-engine';

vi.mock('./build-dictionary', async original => ({ ...(await original<object>()), buildDictionary: vi.fn() }));

const engine = {} as SearchEngine;
const DAY = 24 * 60 * 60 * 1000;

function createShell() {
  const shell = {
    notice: '', progress: '', actions: [] as NoticeAction[], reloadEntries: vi.fn(async () => {}),
    showNotice(text: string, progress = '', actions: NoticeAction[] = []) { Object.assign(shell, { notice: text, progress, actions }); },
    press: async (label: string) => { await shell.actions.find(action => action.label === label)!.run(); },
  };
  return shell;
}
const offer = (version: string | null = '1.0.0') => {
  const shell = createShell();
  offerRebuild(engine, shell as unknown as AppShell, version);
  return shell;
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  vi.mocked(buildDictionary).mockReset().mockResolvedValue();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('offerRebuild', () => {
  it('should ask before downloading, and say what it costs and keeps', () => {
    const shell = offer();
    expect(shell.notice).toMatch(/65 MB.*keeps your history and saved words/);
    expect(shell.actions.map(action => action.label)).toEqual(['Rebuild dictionary', 'Not now']);
    expect(buildDictionary).not.toHaveBeenCalled();
  });

  it('should stay away when the dictionary is current, or there is no connection', () => {
    expect(offer(CURRENT_VERSION).notice).toBe('');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(offer().notice).toBe('');
  });

  it('should show progress, refresh the page, then clear its last message', async () => {
    const shell = offer();
    vi.mocked(buildDictionary).mockImplementation(async (_engine, onProgress) => {
      onProgress!({ step: '', detail: '', done: 0.42 });
      expect(shell).toMatchObject({ progress: '42%', actions: [] });
      expect(shell.reloadEntries).not.toHaveBeenCalled();
    });
    await shell.press('Rebuild dictionary');
    expect(shell.reloadEntries).toHaveBeenCalledOnce();
    expect(shell.notice).toBe('The dictionary is rebuilt.');
    vi.advanceTimersByTime(8000);
    expect(shell.notice).toBe('');
  });

  it.each([[new DownloadError(), /internet connection/], [new Error('disk'), /storage/]])('should explain a failure and offer another try', async (error, message) => {
    const shell = offer();
    vi.mocked(buildDictionary).mockRejectedValueOnce(error);
    await shell.press('Rebuild dictionary');
    expect(shell.notice).toMatch(message);
    expect(shell.notice).toMatch(/unchanged/);
    await shell.press('Try again');
    expect(shell.notice).toBe('The dictionary is rebuilt.');
  });

  it('should ask again a week after "Not now"', async () => {
    const shell = offer();
    await shell.press('Not now');
    expect(shell.notice).toBe('');
    vi.advanceTimersByTime(6 * DAY);
    expect(offer().notice).toBe('');
    vi.advanceTimersByTime(DAY);
    expect(offer().notice).not.toBe('');
  });
});
