import { describe, expect, it } from 'vitest';
import { countOf, formatNumber, plural, type Forms } from './plural';

const posts: Forms = ['post', 'posts'];

describe('plurals and numbers', () => {
  it.each([
    [0, 'posts'],
    [1, 'post'],
    [2, 'posts'],
    [11, 'posts'],
    [21, 'posts'],
    [101, 'posts'],
    [1_000_001, 'posts'],
  ])('%i → %s', (count, form) => {
    expect(plural(count, posts)).toBe(form);
  });

  it('groups digits', () => {
    expect(formatNumber(1240)).toBe('1,240');
    expect(formatNumber(999)).toBe('999');
    expect(countOf(50_000, posts)).toBe('50,000 posts');
  });
});
