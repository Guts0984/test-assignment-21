import { describe, expect, it } from 'vitest';
import { searchQuerySchema } from './query';

const parse = (q: string) => searchQuerySchema.safeParse({ q });

describe('search query', () => {
  it('folds case, spaces and a leading @', () => {
    expect(parse('  @Anna ').data?.q).toBe('anna');
    expect(parse('Theodore   SPARROW').data?.q).toBe('theodore sparrow');
  });

  it.each(['', '   ', '@', 'a\u0000', 'x'.repeat(51)])('refuses %j', (q) => {
    expect(parse(q).success).toBe(false);
  });
});
