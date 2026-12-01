import { z } from 'zod';
import { displayName } from './auth';
import { text, userId } from './common';

export const userSummarySchema = z.strictObject({
  id: userId,
  username: z.string(),
  name: z.string(),
  avatarPhotoId: z.uuid().nullable(),
});

export const followState = z.enum(['none', 'requested', 'following']);

export const profileSchema = userSummarySchema.extend({
  bio: z.string(),
  isPrivate: z.boolean(),
  followerCount: z.number().int().nonnegative(),
  followingCount: z.number().int().nonnegative(),
  isSelf: z.boolean(),
  followState,
  followsYou: z.boolean(),
});

export const updateProfileSchema = z
  .strictObject({
    name: displayName.optional(),
    bio: text(0, 300).optional(),
    isPrivate: z.boolean().optional(),
    /** An uploaded, processed photo of purpose `avatar`; `null` removes the avatar. */
    avatarPhotoId: z.uuid().nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');

export const followResultSchema = z.strictObject({ followState });

export const userListSchema = z.strictObject({
  items: z.array(userSummarySchema),
  nextCursor: z.string().nullable(),
});

export type UserSummary = z.infer<typeof userSummarySchema>;
export type FollowState = z.infer<typeof followState>;
export type Profile = z.infer<typeof profileSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
