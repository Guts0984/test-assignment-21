import { describe, expect, it } from 'vitest';
import { readCookie } from './handshake';

describe('socket handshake', () => {
  it('reads exactly the named cookie', () => {
    expect(readCookie('bat=1; at=2; rt=3', 'at')).toBe('2');
    expect(readCookie('bat=1', 'at')).toBeUndefined();
    expect(readCookie(undefined, 'at')).toBeUndefined();
  });
});
