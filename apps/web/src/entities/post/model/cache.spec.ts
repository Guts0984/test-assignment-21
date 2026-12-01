import { describe, expect, it } from 'vitest';
import type { PostCard } from '@/shared/api';
import { mapPages, prependPosts, type Pages } from './cache';

const post = (id: string) => ({ id, likeCount: 0 }) as PostCard;
const data: Pages = {
  pageParams: [undefined, 'c'],
  pages: [
    { items: [post('5'), post('4')], nextCursor: 'c' },
    { items: [post('3')], nextCursor: null },
  ],
};
const ids = (pages: Pages) => pages.pages.flatMap((p) => p.items.map((i) => i.id));

describe('feed cache', () => {
  it('puts only unknown posts on top', () => {
    expect(ids(prependPosts(data, [post('7'), post('6'), post('4')]))).toEqual([
      '7',
      '6',
      '5',
      '4',
      '3',
    ]);
    expect(prependPosts(data, [post('5')])).toBe(data);
  });

  it('keeps the object when nothing changes and removes what the change drops', () => {
    expect(mapPages(data, (p) => p)).toBe(data);
    expect(ids(mapPages(data, (p) => (p.id === '4' ? undefined : p)))).toEqual(['5', '3']);
  });
});
