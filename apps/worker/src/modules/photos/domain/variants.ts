import { PHOTO_WIDTHS, type PhotoWidth } from '@app/shared';
import sharp from 'sharp';
import type { Picture } from './decode';

const QUALITY = 78;
// The fastest: 40% less encoding time than effort 2 for about 7% more bytes.
const EFFORT = 0;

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
