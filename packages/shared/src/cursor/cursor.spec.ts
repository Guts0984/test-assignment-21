import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor, toCursorPage } from './cursor';

describe('cursor', () => {
  it.each(['1', '9223372036854775807', '7421987654321098765'])('round-trips %s', (id) => {
    expect(decodeCursor(encodeCursor(id))).toBe(id);
  });

  it.each([
    '',
    '!!!!',
    'abc',
    'A',
    btoa('v1:0'),
    btoa('v1:-5'),
    btoa('v1:9223372036854775808'),
    btoa('v2:5'),
    btoa('v1:5; DROP TABLE posts'),
    'x'.repeat(200),
  ])('refuses %j', (cursor) => {
    expect(decodeCursor(cursor.replaceAll('=', ''))).toBeUndefined();
  });

  it('offers a next page only when there is one', () => {
    const rows = [{ id: '3' }, { id: '2' }, { id: '1' }];
    expect(toCursorPage(rows, 3).nextCursor).toBeNull();
    expect(toCursorPage(rows, 2)).toEqual({
      items: rows.slice(0, 2),
      nextCursor: encodeCursor('2'),
    });
    expect(toCursorPage([], 2)).toEqual({ items: [], nextCursor: null });
  });
});
