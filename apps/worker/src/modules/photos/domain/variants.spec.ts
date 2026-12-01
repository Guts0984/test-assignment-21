import { PHOTO_WIDTHS } from '@app/shared';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { decode, restrictLoaders, type Picture } from './decode';
import { makeVariants } from './variants';

const MAX_PIXELS = 50_000_000;

const noisyJpeg = async (width: number, height: number, orientation?: number): Promise<Buffer> => {
  const channels = 3;
  const raw = Buffer.alloc(width * height * channels);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24;
  const image = sharp(raw, { raw: { width, height, channels } }).jpeg();
  return (orientation ? image.withMetadata({ orientation }) : image).toBuffer();
};

const pictureOf = async (file: Buffer): Promise<Picture> => {
  const picture = await decode(file, MAX_PIXELS);
  if (!picture.ok) throw new Error(`decode failed: ${picture.error}`);
  return picture.value;
};

const expectWidths = async (picture: Picture, expected: readonly number[]) => {
  const variants = await makeVariants(picture);
  expect(variants.map((v) => v.width)).toEqual([...PHOTO_WIDTHS]);
  for (const [i, variant] of variants.entries()) {
    const meta = await sharp(variant.data).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(expected[i]);
    expect(meta.height).toBe(Math.round((meta.width * picture.height) / picture.width));
    expect(meta.exif).toBeUndefined();
    expect(meta.icc).toBeUndefined();
  }
};

describe('makeVariants', () => {
  beforeAll(() => {
    restrictLoaders();
    // The assertions below read the WebP output back, which production never does.
    sharp.unblock({ operation: ['VipsForeignLoadWebpBuffer'] });
  });

  it('makes three WebP sizes from a large JPEG', async () => {
    const picture = await pictureOf(await noisyJpeg(2000, 1500));
    await expectWidths(picture, [360, 720, 1280]);
  });

  it('never enlarges a small original', async () => {
    const picture = await pictureOf(await noisyJpeg(500, 300));
    await expectWidths(picture, [360, 500, 500]);
  });

  it('stands an EXIF-rotated original upright', async () => {
    // Orientation 6 stores a 1600x800 picture that must be shown as 800x1600.
    const picture = await pictureOf(await noisyJpeg(1600, 800, 6));
    expect([picture.width, picture.height]).toEqual([800, 1600]);
    const variants = await makeVariants(picture);
    const meta = await sharp(variants[2]?.data ?? Buffer.alloc(0)).metadata();
    expect([meta.width, meta.height]).toEqual([800, 1600]);
    await expectWidths(picture, [360, 720, 800]);
  });

  it('makes three sizes from the HEIC fixture', async () => {
    const file = await readFile(
      resolve(__dirname, '../../../../../api/test/fixtures/gradient.heic'),
    );
    const picture = await pictureOf(file);
    const expected = PHOTO_WIDTHS.map((w) => Math.min(w, picture.width));
    await expectWidths(picture, expected);
  });
});
