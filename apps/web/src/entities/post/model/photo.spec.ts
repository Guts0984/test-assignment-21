import { describe, expect, it } from 'vitest';
import { photoSrcSet } from './photo';

describe('photo srcset', () => {
  it('offers the three sizes with their real widths', () => {
    expect(photoSrcSet('a', 3000)).toBe(
      '/api/media/photos/a/360 360w, /api/media/photos/a/720 720w, /api/media/photos/a/1280 1280w',
    );
    expect(photoSrcSet('a', 500)).toContain('/720 500w');
  });
});
