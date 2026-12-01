import { postIdAt, postIdTimeMs } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { NEW_POST_OVERLAP_MS, newerThan } from './newer-than';

describe('newerThan', () => {
  it('reaches back by the overlap', () => {
    const since = postIdAt(1_800_000_000_000, 5);
    expect(postIdTimeMs(BigInt(newerThan(since.toString())))).toBe(
      1_800_000_000_000 - NEW_POST_OVERLAP_MS,
    );
  });

  it('never goes below zero', () => {
    expect(newerThan('1')).toBe('0');
  });
});
