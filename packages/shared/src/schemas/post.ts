import { z } from 'zod';
import { text } from './common';
import { pageLimit } from './paging';
import { userSummarySchema } from './profile';

export const POST_TEXT_MAX = 2200;
export const POST_PHOTOS_MAX = 4;
export const COMMENT_TEXT_MAX = 1000;

const INT8_MAX = 9_223_372_036_854_775_807n;

/** Post and comment ids are 64-bit, so they travel as strings. */
export const bigId = z
  .string()
  .regex(/^[1-9]\d{0,18}$/, 'Must be a positive integer')
  .refine((value) => /^\d+$/.test(value) && BigInt(value) <= INT8_MAX, 'Out of range');

export const createPostSchema = z
  .strictObject({
    text: text(0, POST_TEXT_MAX).default(''),
    photoIds: z
      .array(z.uuid())
      .max(POST_PHOTOS_MAX)
      .refine((ids) => new Set(ids).size === ids.length, 'The same photo is listed twice')
      .default([]),
  })
  .refine((post) => post.text.length > 0 || post.photoIds.length > 0, {
    error: 'Write something or add a photo',
    path: ['text'],
  });

export const photoRefSchema = z.strictObject({
  id: z.uuid(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export const postCardSchema = z.strictObject({
  id: z.string(),
  author: userSummarySchema,
  text: z.string(),
  publishedAt: z.string(),
  photos: z.array(photoRefSchema),
  likeCount: z.number().int().nonnegative(),
  commentCount: z.number().int().nonnegative(),
  likedByMe: z.boolean(),
});

export const postPageSchema = z.strictObject({
  items: z.array(postCardSchema),
  nextCursor: z.string().nullable(),
});

export const likeStateSchema = z.strictObject({
  liked: z.boolean(),
  likeCount: z.number().int().nonnegative(),
});

export const createCommentSchema = z.strictObject({ text: text(1, COMMENT_TEXT_MAX) });

export const commentSchema = z.strictObject({
  id: z.string(),
  author: userSummarySchema,
  text: z.string(),
  createdAt: z.string(),
});

export const commentPageSchema = z.strictObject({
  items: z.array(commentSchema),
  nextCursor: z.string().nullable(),
});

export const postPageQuery = z.strictObject({
  limit: pageLimit,
  cursor: z.string().max(64).optional(),
});

export const newPostsQuery = z.strictObject({ since: bigId.optional() });

export const newPostsSchema = z.strictObject({
  items: z.array(postCardSchema),
  /** More than fit in one answer: reload the top of the feed instead. */
  hasMore: z.boolean(),
});

export const visiblePostsSchema = z.strictObject({ ids: z.array(bigId).min(1).max(100) });

export type CreatePostInput = z.infer<typeof createPostSchema>;
export type PostCard = z.infer<typeof postCardSchema>;
export type PostPage = z.infer<typeof postPageSchema>;
export type Comment = z.infer<typeof commentSchema>;
export type LikeState = z.infer<typeof likeStateSchema>;
