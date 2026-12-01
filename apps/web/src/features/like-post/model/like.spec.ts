import { describe, expect, it } from 'vitest';
import type { PostCard } from '@/shared/api';
import { withLike } from './like';

const post = { likedByMe: false, likeCount: 0 } as PostCard;

describe('optimistic like', () => {
  it('moves the count only when the state changes and never below zero', () => {
    expect(withLike(post, false)).toBe(post);
    expect(withLike(post, true)).toMatchObject({ likedByMe: true, likeCount: 1 });
    expect(withLike({ ...post, likedByMe: true }, false).likeCount).toBe(0);
  });
});
