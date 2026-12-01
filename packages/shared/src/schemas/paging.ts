import { z } from 'zod';

export const PAGE_SIZE_DEFAULT = 20;
export const PAGE_SIZE_MAX = 50;

export const pageLimit = z
  .string()
  .regex(/^[1-9]\d?$/, `Must be between 1 and ${PAGE_SIZE_MAX}`)
  .transform(Number)
  .pipe(z.number().max(PAGE_SIZE_MAX))
  .optional()
  .transform((value) => value ?? PAGE_SIZE_DEFAULT);

/** Lists ordered by an integer id: the cursor is the last id of the previous page. */
export const idCursorQuery = z.strictObject({
  limit: pageLimit,
  cursor: z
    .string()
    .regex(/^[1-9]\d{0,8}$/, 'Unknown cursor')
    .transform(Number)
    .optional()
    .transform((value) => value ?? 0),
});
