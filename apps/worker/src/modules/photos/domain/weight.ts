import type { ImageKind } from '@app/shared';

/** What the file header says, before a single pixel is decoded. */
export type Header = {
  readonly kind: ImageKind;
  readonly pixels: number;
  readonly progressive: boolean;
};

/**
 * Only a baseline JPEG can be shrunk while it is read, so its memory stays small whatever its
 * size. HEIC, PNG and progressive JPEG must be decoded whole: their memory follows the pixels.
 */
export const isShrinkable = ({ kind, progressive }: Header): boolean =>
  kind === 'jpeg' && !progressive;

/** The pixel limit that applies to this picture. */
export const pixelLimit = (header: Header, maxPixels: number, unshrinkableMax: number): number =>
  isShrinkable(header) ? maxPixels : Math.min(maxPixels, unshrinkableMax);

/** Slots a photo takes in the gate: a cheap one shares the worker, a heavy one runs alone. */
export const photoWeight = (header: Header, capacity: number): number =>
  isShrinkable(header) ? 1 : capacity;
