import { err, ok, sniffImage, type PhotoErrorCode, type Result } from '@app/shared';
import sharp from 'sharp';

/** libvips may open nothing but the formats uploads are allowed to be. */
export const restrictLoaders = (): void => {
  sharp.block({ operation: ['VipsForeignLoad'] });
  sharp.unblock({
    operation: ['VipsForeignLoadJpegBuffer', 'VipsForeignLoadPngBuffer'],
  });
};

/** A fresh pipeline over the decoded picture, upright and without metadata. */
export type Picture = {
  readonly open: () => sharp.Sharp;
  readonly width: number;
  readonly height: number;
};

type Failure = Result<never, PhotoErrorCode>;
const unreadable: Failure = err('PHOTO_UNREADABLE');
const tooLarge: Failure = err('PHOTO_TOO_MANY_PIXELS');

const decodeHeic = async (
  file: Buffer,
  maxPixels: number,
): Promise<Result<Picture, PhotoErrorCode>> => {
  // Loaded with the first HEIC: the decoder costs memory that other work does not need.
  const { default: libheif } = await import('libheif-js/wasm-bundle.js');
  const [image] = new libheif.HeifDecoder().decode(file);
  if (!image) return unreadable;
  const width = image.get_width();
  const height = image.get_height();
  // Checked before any pixel buffer is allocated.
  if (width * height > maxPixels) return tooLarge;
  const pixels = Buffer.alloc(width * height * 4);
  const complete = await new Promise<boolean>((resolve) => {
    image.display({ data: pixels, width, height }, (shown) => {
      resolve(shown !== null);
    });
  });
  image.free();
  if (!complete) return unreadable;
  const raw = { width, height, channels: 4 as const };
  return ok({ open: () => sharp(pixels, { raw }), width, height });
};

const decodeWithSharp = async (
  file: Buffer,
  maxPixels: number,
): Promise<Result<Picture, PhotoErrorCode>> => {
  // Reading the header costs nothing, so a decompression bomb is refused before decoding.
  const header = await sharp(file, { limitInputPixels: false }).metadata();
  if (header.width * header.height > maxPixels) return tooLarge;
  const options = { limitInputPixels: maxPixels, failOn: 'truncated' as const };
  const turned = (header.orientation ?? 1) >= 5;
  return ok({
    open: () => sharp(file, options).rotate(),
    width: turned ? header.height : header.width,
    height: turned ? header.width : header.height,
  });
};

export const decode = async (
  file: Buffer,
  maxPixels: number,
): Promise<Result<Picture, PhotoErrorCode>> => {
  const kind = sniffImage(file);
  if (!kind) return unreadable;
  return kind === 'heic' ? decodeHeic(file, maxPixels) : decodeWithSharp(file, maxPixels);
};
