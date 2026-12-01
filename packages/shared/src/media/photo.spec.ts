import { describe, expect, it } from 'vitest';
import { sniffImage } from './photo';

const bytes = (text: string, ...prefix: number[]) =>
  Uint8Array.from([...prefix, ...Buffer.from(text, 'latin1')]);

const ftyp = (major: string, compatible: string[]) => {
  const size = 16 + compatible.length * 4;
  return bytes(`ftyp${major}\0\0\0\0${compatible.join('')}`, 0, 0, 0, size);
};

describe('sniffImage', () => {
  it('recognizes the three accepted types', () => {
    expect(sniffImage(bytes('JFIF-and-more', 0xff, 0xd8, 0xff, 0xe0))).toBe('jpeg');
    expect(sniffImage(bytes('PNG\r\n\x1a\nIHDR', 0x89))).toBe('png');
    expect(sniffImage(ftyp('heic', ['mif1', 'heic']))).toBe('heic');
    expect(sniffImage(ftyp('mif1', ['mif1', 'heic']))).toBe('heic');
  });

  it.each([
    ['empty', new Uint8Array()],
    ['too short', Uint8Array.from([0xff, 0xd8, 0xff])],
    ['SVG', bytes('<svg xmlns="http://www.w3.org/2000/svg">')],
    ['SVG with XML header', bytes('<?xml version="1.0"?><svg/>')],
    ['HTML', bytes('<!doctype html><script>alert(1)</script>')],
    ['PHP', bytes('<?php system($_GET["c"]); ?>')],
    ['GIF', bytes('GIF89a-and-some-more-bytes')],
    ['WebP', bytes('RIFF\0\0\0\0WEBPVP8 ')],
    ['PDF', bytes('%PDF-1.7 and some more bytes')],
    ['AVIF', ftyp('avif', ['avif', 'mif1'])],
    ['MP4', ftyp('isom', ['isom', 'mp41'])],
    ['JPEG signature at the wrong place', bytes('xxxxxxxxxxxx', 0x20, 0xff, 0xd8, 0xff)],
    ['ftyp with an absurd size', bytes('ftypheic\0\0\0\0heic', 0xff, 0xff, 0xff, 0xff)],
  ])('refuses %s', (_, head) => {
    expect(sniffImage(head)).toBeUndefined();
  });
});
