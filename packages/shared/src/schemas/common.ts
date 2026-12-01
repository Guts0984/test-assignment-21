import { z } from 'zod';

/** Text that Postgres can store as is: no NUL bytes, no unpaired surrogates. */
export const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine(
      (v) => !v.includes('\u0000') && !/\p{Surrogate}/u.test(v),
      'Contains invalid characters',
    );

const INT4_MAX = 2_147_483_647;

/** A user id taken from a URL. */
export const userIdParam = z
  .string()
  .regex(/^[1-9]\d{0,9}$/, 'Must be a positive integer')
  .transform(Number)
  .pipe(z.number().int().max(INT4_MAX));

export const userId = z.number().int().positive().max(INT4_MAX);

export const statusOk = z.strictObject({ status: z.literal('ok') });
