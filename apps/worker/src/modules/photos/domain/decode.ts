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
  const heif = new libheif.HeifDecoder();
  const [image] = heif.decode(file);
  if (!image) return unreadable;
  const width = image.get_width();
  const height = image.get_height();
  // Checked before any pixel is decoded.
  if (width * height > maxPixels) return tooLarge;
  // Straight to RGB: libheif's own display() asks for RGBA, which costs a third more memory
  // in the wasm heap and a second RGBA copy in JS, and a photo has no alpha anyway.
  const decoded = await libheif.heif_js_decode_image2(
    image.handle,
    libheif.heif_colorspace.heif_colorspace_RGB,
    libheif.heif_chroma.heif_chroma_interleaved_RGB,
  );
  const plane = decoded.code ? undefined : decoded.channels[0];
  if (plane) libheif.heif_image_release(decoded.image);
  image.free();
  libheif.heif_context_free(heif.decoder);
  if (!plane) return unreadable;
  // Rows may be padded; sharp wants them packed.
  const row = width * 3;
  const pixels =
    plane.stride === row
      ? Buffer.from(plane.data.buffer, plane.data.byteOffset, row * height)
      : Buffer.concat(
          Array.from({ length: height }, (_, y) =>
            plane.data.subarray(y * plane.stride, y * plane.stride + row),
          ),
        );
  const raw = { width, height, channels: 3 as const };
  return ok({ open: () => sharp(pixels, { raw }), width, height });
};

const decodeWithSharp = async (
  file: Buffer,
  maxPixels: number,
  upright: boolean,
): Promise<Result<Picture, PhotoErrorCode>> => {
  // Reading the header costs nothing, so a decompression bomb is refused before decoding.
  const header = await sharp(file, { limitInputPixels: false }).metadata();
  if (header.width * header.height > maxPixels) return tooLarge;
  const options = { limitInputPixels: maxPixels, failOn: 'truncated' as const };
  const turned = !upright && (header.orientation ?? 1) >= 5;
  return ok({
    open: () => (upright ? sharp(file, options) : sharp(file, options).rotate()),
    width: turned ? header.height : header.width,
    height: turned ? header.width : header.height,
  });
};

/** `upright`: the pixels are turned already, whatever the metadata still says. */
export const decode = async (
  file: Buffer,
  maxPixels: number,
  upright = false,
): Promise<Result<Picture, PhotoErrorCode>> => {
  const kind = sniffImage(file);
  if (!kind) return unreadable;
  return kind === 'heic' ? decodeHeic(file, maxPixels) : decodeWithSharp(file, maxPixels, upright);
};
