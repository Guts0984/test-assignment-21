import { z } from 'zod';
import { text, userId } from './common';

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const password = z.string().min(8).max(128);
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, '3-30 characters: latin letters, digits, underscore');
/**
 * Invisible, filler and direction-changing characters, which let one name pass for another. The
 * joiners U+200C and U+200D stay allowed: Persian names and combined emoji are written with them.
 */
const DECEPTIVE =
  /[\u00AD\u061C\u115F\u1160\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\u2800\u3164\uFEFF\uFFA0]|\u034F/u;
/** Nothing a person could see: only whitespace, controls and invisible characters. */
const NOTHING_VISIBLE = /^[\p{Z}\p{C}]*$/u;
export const displayName = text(1, 60)
  .refine((value) => !DECEPTIVE.test(value), 'Contains invisible characters')
  .refine((value) => !NOTHING_VISIBLE.test(value), 'Must contain visible characters');

export const registerSchema = z.strictObject({ email, password, username, name: displayName });
export const registerResponse = z.strictObject({ status: z.literal('accepted') });

/** Login accepts any non-empty password so that rules changes never lock anyone out. */
export const loginSchema = z.strictObject({ email, password: z.string().min(1).max(128) });

export const meSchema = z.strictObject({
  id: userId,
  email: z.string(),
  username: z.string(),
  name: z.string(),
  bio: z.string(),
  isPrivate: z.boolean(),
  avatarPhotoId: z.uuid().nullable(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type Me = z.infer<typeof meSchema>;
