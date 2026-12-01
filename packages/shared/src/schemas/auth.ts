import { z } from 'zod';
import { text, userId } from './common';

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const password = z.string().min(8).max(128);
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, '3-30 characters: latin letters, digits, underscore');
export const displayName = text(1, 60);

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
