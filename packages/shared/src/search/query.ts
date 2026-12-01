import { z } from 'zod';
import { text } from '../schemas/common';
import { userSummarySchema } from '../schemas/profile';

export const SEARCH_LIMIT = 10;
/** Below this length one wrong letter would match almost anyone. */
export const TYPO_MIN_LENGTH = 3;

/** The form in which names, nicks and queries are compared. */
export const foldName = (value: string): string =>
  value.toLowerCase().replaceAll('ё', 'е').replace(/\s+/g, ' ').trim();

export const searchQuerySchema = z.strictObject({
  q: text(1, 50)
    .transform((value) => foldName(value.replace(/^@/, '')))
    .pipe(z.string().min(1, 'Type at least one letter')),
});

export const searchResultSchema = z.strictObject({ items: z.array(userSummarySchema) });
