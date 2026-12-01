import { z } from 'zod';

/** Widths of the three WebP sizes the worker makes. */
export const PHOTO_WIDTHS = [360, 720, 1280] as const;
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];

export const PHOTO_PURPOSES = ['post', 'avatar'] as const;

export const PHOTO_ERROR_CODES = [
  'PHOTO_UNREADABLE',
  'PHOTO_TOO_MANY_PIXELS',
  'PHOTO_PROCESSING_FAILED',
] as const;
export type PhotoErrorCode = (typeof PHOTO_ERROR_CODES)[number];

export const photoStatusSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(['processing', 'ready', 'failed']),
  errorCode: z.enum(PHOTO_ERROR_CODES).nullable(),
});

export const photoUploadQuery = z.strictObject({ purpose: z.enum(PHOTO_PURPOSES) });

export const photoSizeParam = z.enum(['360', '720', '1280']);

export const originalKey = (photoId: string): string => `originals/${photoId}`;
export const variantKey = (photoId: string, width: PhotoWidth): string =>
  `photos/${photoId}/${width}.webp`;

export type ImageKind = 'jpeg' | 'png' | 'heic';

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);
/** Bytes needed to decide, with room for the HEIF brand list. */
export const SNIFF_BYTES = 64;

const ascii = (bytes: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...bytes.subarray(from, to));

const startsWith = (bytes: Uint8Array, signature: readonly number[]) =>
  signature.every((byte, i) => bytes[i] === byte);

const isHeic = (bytes: Uint8Array): boolean => {
  if (ascii(bytes, 4, 8) !== 'ftyp') return false;
  const boxSize = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0);
  if (boxSize < 16 || boxSize % 4 !== 0) return false;
  const end = Math.min(boxSize, bytes.length);
  // Major brand, then the compatible brands after the 4-byte minor version.
  const brands = [ascii(bytes, 8, 12)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(ascii(bytes, at, at + 4));
  // AVIF shares the container and the generic brands, and is not accepted.
  return !brands.some((b) => b.startsWith('avi')) && brands.some((b) => HEIC_BRANDS.has(b));
};

/** The type by content. File names and Content-Type headers are claims, not evidence. */
export const sniffImage = (head: Uint8Array): ImageKind | undefined => {
  if (head.length < 12) return undefined;
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  return isHeic(head) ? 'heic' : undefined;
};
