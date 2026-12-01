import { PHOTO_WIDTHS } from '@app/shared/limits';

export const photoUrl = (id: string, width: number): string => `/api/media/photos/${id}/${width}`;

/** The browser picks the width that fits the screen. A small original has fewer pixels. */
export const photoSrcSet = (id: string, originalWidth: number): string =>
  PHOTO_WIDTHS.map((width) => `${photoUrl(id, width)} ${Math.min(width, originalWidth)}w`).join(
    ', ',
  );

/** The card is at most 600 px wide and has 16 px gutters on phones. */
export const PHOTO_SIZES = '(max-width: 632px) calc(100vw - 32px), 600px';
