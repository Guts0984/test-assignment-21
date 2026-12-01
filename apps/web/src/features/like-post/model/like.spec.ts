import { describe, expect, it } from 'vitest';
import type { PostCard } from '@/shared/api';
import { likedSince, markLiked, withLike } from './like';

const post = { likedByMe: false, likeCount: 0 } as PostCard;

describe('optimistic like', () => {
  it('moves the count only when the state changes and never below zero', () => {
    expect(withLike(post, false)).toBe(post);
    expect(withLike(post, true)).toMatchObject({ likedByMe: true, likeCount: 1 });
    expect(withLike({ ...post, likedByMe: true }, false).likeCount).toBe(0);
  });
});

describe('late answers', () => {
  it('are recognised as older than a tap', () => {
    expect(likedSince('1', 0)).toBe(false);
    markLiked('1', 100);
    expect(likedSince('1', 50)).toBe(true);
    expect(likedSince('1', 100)).toBe(true);
    expect(likedSince('1', 101)).toBe(false);
    expect(likedSince('2', 0)).toBe(false);
  });
});
