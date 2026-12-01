import { PHOTO_WIDTHS, type PhotoWidth } from '@app/shared';
import sharp from 'sharp';
import type { Picture } from './decode';

const QUALITY = 78;
// Effort 2 halves the encoding time for about 6% more bytes and -0.4 dB; effort 4 is not worth the CPU.
const EFFORT = 2;

export type Variant = { readonly width: PhotoWidth; readonly data: Buffer };

const largest = Math.max(...PHOTO_WIDTHS);

/**
 * The three WebP sizes, never enlarged. The original is decoded once, straight down to the
 * largest size (JPEG shrink-on-load keeps that cheap); the smaller sizes are made from that
 * small raw picture instead of from the full-size original. Sequential, so memory stays bounded.
 */
export const makeVariants = async (picture: Picture): Promise<Variant[]> => {
  const { data, info } = await picture
    .open()
    .resize({ width: largest, withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const raw = { width: info.width, height: info.height, channels: info.channels };
  const variants: Variant[] = [];
  for (const width of PHOTO_WIDTHS) {
    const encoded = await sharp(data, { raw })
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: QUALITY, effort: EFFORT })
      .toBuffer();
    variants.push({ width, data: encoded });
  }
  return variants;
};
