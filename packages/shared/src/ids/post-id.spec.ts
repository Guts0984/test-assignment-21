import { describe, expect, it } from 'vitest';
import { postIdAt, postIdTimeMs } from './post-id';

describe('post ids', () => {
  it('orders by time first, whatever the sequence', () => {
    expect(postIdAt(1_800_000_000_001, 0) > postIdAt(1_800_000_000_000, 4_194_303)).toBe(true);
  });

  it('round-trips the time, also when the sequence overflows its bits', () => {
    expect(postIdTimeMs(postIdAt(1_800_000_000_123, 99_999_999))).toBe(1_800_000_000_123);
  });

  it('stays inside a signed 64-bit column until 2080', () => {
    expect(postIdAt(Date.UTC(2080, 0, 1), 4_194_303) < 2n ** 63n).toBe(true);
  });
});
