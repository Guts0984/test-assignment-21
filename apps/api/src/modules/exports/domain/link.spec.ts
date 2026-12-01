import { describe, expect, it } from 'vitest';
import { downloadUrl, linkValid } from './link';

const secret = 'k'.repeat(32);
const url = new URL(downloadUrl(secret, 'e1', 7, 1000), 'http://x');
const link = {
  exportId: 'e1',
  owner: 7,
  expires: 1000,
  signature: url.searchParams.get('signature')!,
};

describe('export link', () => {
  it('works until it expires', () => {
    expect(linkValid(secret, link, 999)).toBe(true);
    expect(linkValid(secret, link, 1000)).toBe(false);
  });

  it.each([
    { exportId: 'e2' },
    { owner: 8 },
    { expires: 2000 },
    { signature: 'A'.repeat(43) },
    { signature: '' },
  ])('refuses an altered link: %o', (change) => {
    expect(linkValid(secret, { ...link, ...change }, 999)).toBe(false);
  });
});
