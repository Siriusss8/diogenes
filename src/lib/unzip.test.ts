import { describe, it, expect } from 'vitest';
import { unzip } from './unzip';
import { zip } from '@/test/morpheus-sample';

describe('unzip', () => {
  it('should stream the file and give its full size', async () => {
    const text = 'λόγος '.repeat(5000);
    const { stream, size } = unzip(await zip(text));
    expect(size).toBe(new TextEncoder().encode(text).length);
    expect(await new Response(stream).text()).toBe(text);
  });

  it('should reject data that is not a zip', () => {
    expect(() => unzip(new TextEncoder().encode('<html>Not found</html>'))).toThrow(/not a zip/i);
  });

  it('should reject a compression method it cannot read', async () => {
    const data = await zip('x', 12);
    expect(() => unzip(data)).toThrow(/compression/i);
  });
});
