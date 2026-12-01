import { decodeCursor } from '@app/shared';
import { fail } from './http/fail';

/** The id a cursor points after; no cursor means "from the newest". */
export const readCursor = (cursor: string | undefined): string | undefined => {
  if (cursor === undefined) return undefined;
  const id = decodeCursor(cursor);
  if (id === undefined) {
    throw fail('VALIDATION_FAILED', 'Unknown cursor', [
      { path: 'cursor', message: 'Unknown cursor' },
    ]);
  }
  return id;
};
