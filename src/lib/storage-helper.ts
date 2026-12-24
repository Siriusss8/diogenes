/**
 * Serves SQLite's storage helper from the files saved for offline use.
 *
 * SQLite opens the stored dictionary through a helper worker, and starts it
 * with "?vfs=…" on its address. That breaks the usual offline lookup twice:
 * the file is saved without the "?vfs=…", so it isn't found, and the helper
 * reads the setting back from its own address, which for a saved file is the
 * address it was saved under. Without this, the dictionary can't be opened
 * offline and looks as if it was never set up.
 */
export const HELPER_PARAMETER = 'vfs';

export function isStorageHelper(url: URL): boolean {
  return url.origin === self.location.origin && url.searchParams.has(HELPER_PARAMETER);
}

/** Copy a saved response without its address, so the requested one is used. */
export function withRequestedAddress(saved: Response): Response {
  return new Response(saved.body, {
    status: saved.status,
    statusText: saved.statusText,
    headers: saved.headers,
  });
}
