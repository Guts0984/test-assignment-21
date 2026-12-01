import { describe, expect, it } from 'vitest';
import { countOf, formatNumber, plural, type Forms } from './plural';

const posts: Forms = ['пост', 'поста', 'постов'];
const space = String.fromCharCode(0xa0);

describe('Russian plurals and numbers', () => {
  it.each([
    [0, 'постов'],
    [1, 'пост'],
    [2, 'поста'],
    [4, 'поста'],
    [5, 'постов'],
    [11, 'постов'],
    [12, 'постов'],
    [14, 'постов'],
    [21, 'пост'],
    [22, 'поста'],
    [25, 'постов'],
    [101, 'пост'],
    [111, 'постов'],
    [1240, 'постов'],
    [1_000_001, 'пост'],
  ])('%i → %s', (count, form) => {
    expect(plural(count, posts)).toBe(form);
  });

  it('groups digits', () => {
    expect(formatNumber(1240)).toBe(`1${space}240`);
    expect(formatNumber(999)).toBe('999');
    expect(countOf(50_000, posts)).toBe(`50${space}000 постов`);
  });
});
