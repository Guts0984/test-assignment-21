import { z } from 'zod';

export const exportSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(['pending', 'running', 'ready', 'failed']),
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
  sizeBytes: z.number().int().nonnegative().nullable(),
  /** Short-lived, works only for its owner. */
  downloadUrl: z.string().nullable(),
});

export const exportListSchema = z.strictObject({ items: z.array(exportSchema) });

export const exportDownloadQuery = z.strictObject({
  expires: z.string().regex(/^\d{1,12}$/),
  signature: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

export type ExportInfo = z.infer<typeof exportSchema>;
