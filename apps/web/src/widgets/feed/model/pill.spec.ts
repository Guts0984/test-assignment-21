import { describe, expect, it } from 'vitest';
import { newPostsLabel } from './pill';

describe('new posts pill', () => {
  it.each([
    [1, '1 new post'],
    [2, '2 new posts'],
    [11, '11 new posts'],
    [21, '21 new posts'],
  ])('%i', (count, label) => {
    expect(newPostsLabel(count, false)).toBe(label);
  });

  it('says when there are more than it counted', () => {
    expect(newPostsLabel(50, true)).toBe('50+ new posts');
  });
});
