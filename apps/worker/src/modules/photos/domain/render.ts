import type { PhotoErrorCode } from '@app/shared';
import { decode } from './decode';
import { makeVariants, type Variant } from './variants';

export type Rendered =
  | { readonly error: PhotoErrorCode }
  | { readonly width: number; readonly height: number; readonly variants: Variant[] };

export const render = async (file: Buffer, maxPixels: number): Promise<Rendered> => {
  const picture = await decode(file, maxPixels);
  if (!picture.ok) return { error: picture.error };
  const { width, height } = picture.value;
  return { width, height, variants: await makeVariants(picture.value) };
};
