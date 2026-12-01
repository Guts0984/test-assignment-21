import { PHOTO_WIDTHS, type PhotoWidth } from '@app/shared';
import type { Picture } from './decode';

const QUALITY = 78;

export type Variant = { readonly width: PhotoWidth; readonly data: Buffer };

/** The three WebP sizes, each made from the decoded original. Never enlarged. */
export const makeVariants = async (picture: Picture): Promise<Variant[]> => {
  const variants: Variant[] = [];
  for (const width of PHOTO_WIDTHS) {
    const data = await picture
      .open()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: QUALITY })
      .toBuffer();
    variants.push({ width, data });
  }
  return variants;
};
