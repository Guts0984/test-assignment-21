import { sniffImage } from '@app/shared';
import sharp from 'sharp';
import type { Header } from './weight';

const ISPE = Buffer.from('ispe');

/**
 * HEIF stores each image size in an `ispe` box (type, 4 bytes version/flags, width, height).
 * Reading it gives the size without starting the wasm decoder; the largest one is the picture
 * (the others are thumbnails or tiles). 0 when there is none: the decoder then decides.
 */
export const heicPixels = (file: Buffer): number => {
  let largest = 0;
  for (
    let at = file.indexOf(ISPE);
    at >= 0 && at + 16 <= file.length;
    at = file.indexOf(ISPE, at + 4)
  ) {
    largest = Math.max(largest, file.readUInt32BE(at + 8) * file.readUInt32BE(at + 12));
  }
  return largest;
};

/** `undefined` for a file that is none of the allowed types. A broken header throws. */
export const readHeader = async (file: Buffer): Promise<Header | undefined> => {
  const kind = sniffImage(file);
  if (!kind) return undefined;
  if (kind === 'heic') return { kind, pixels: heicPixels(file), progressive: false };
  const meta = await sharp(file, { limitInputPixels: false }).metadata();
  return { kind, pixels: meta.width * meta.height, progressive: meta.isProgressive };
};
