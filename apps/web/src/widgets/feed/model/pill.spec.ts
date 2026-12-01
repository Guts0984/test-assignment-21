import { describe, expect, it } from 'vitest';
import { newPostsLabel } from './pill';

describe('new posts pill', () => {
  it.each([
    [1, '1 новый пост'],
    [2, '2 новых поста'],
    [5, '5 новых постов'],
    [11, '11 новых постов'],
    [21, '21 новый пост'],
    [34, '34 новых поста'],
  ])('%i', (count, label) => {
    expect(newPostsLabel(count, false)).toBe(label);
  });

  it('says when there are more than it counted', () => {
    expect(newPostsLabel(50, true)).toBe('50+ новых постов');
  });
});
