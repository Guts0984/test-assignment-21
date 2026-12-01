import { describe, expect, it } from 'vitest';
import { decodePosition, encodePosition } from './cursor';

describe('notification cursor', () => {
  it('round-trips a database timestamp with microseconds', () => {
    const position = { at: '2026-12-01 10:11:12.123456+00', id: '42' };
    expect(decodePosition(encodePosition(position))).toEqual(position);
  });

  it.each([
    '',
    'abc',
    encodePosition({ at: "2026-12-01'; --", id: '1' }),
    encodePosition({ at: '2026-12-01 10:11:12+00', id: '0' }),
    Buffer.from('v1:5').toString('base64url'),
  ])('refuses %j', (cursor) => {
    expect(decodePosition(cursor)).toBeUndefined();
  });
});
