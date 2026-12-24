import { describe, it, expect } from 'vitest';
import sqlite from '../../node_modules/@sqlite.org/sqlite-wasm/dist/index.mjs?raw';
import { HELPER_PARAMETER, isStorageHelper, withRequestedAddress } from './storage-helper';

// tests/offline-operation.spec.ts opens the built app offline in a real browser
describe('the SQLite storage helper offline', () => {
  it('should be recognised by the parameter SQLite gives it', () => {
    // Read from the library, so an upgrade that changes it fails here
    const names = [...sqlite.matchAll(/searchParams\.set\(\s*["'`]([^"'`]+)/g)].map(match => match[1]);
    expect(new Set(names)).toEqual(new Set([HELPER_PARAMETER]));
  });

  it('should be told apart from other files', () => {
    expect(isStorageHelper(new URL('/assets/helper.js?vfs=opfs', location.href))).toBe(true);
    expect(isStorageHelper(new URL('/assets/helper.js', location.href))).toBe(false);
    expect(isStorageHelper(new URL('https://example.com/helper.js?vfs=opfs'))).toBe(false);
  });

  it('should drop the saved address but keep the file and its headers', async () => {
    const saved = new Response('code', { headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' } });
    Object.defineProperty(saved, 'url', { value: 'http://localhost/assets/helper.js' });
    const served = withRequestedAddress(saved);
    expect(served.url).toBe('');
    expect(served.headers.get('Cross-Origin-Embedder-Policy')).toBe('credentialless');
    expect(await served.text()).toBe('code');
  });
});
