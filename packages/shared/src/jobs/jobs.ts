import { z } from 'zod';
import { bigId } from '../schemas/post';
import { userId } from '../schemas/common';

export const notificationType = z.enum(['like', 'comment', 'follow', 'follow_request']);

/** Payload of every background job. A job only ever says what to look at, never what to write. */
export const JOB_SCHEMAS = {
  /** Distribute a new post to the author's followers. `after`: last follower already served. */
  fanout: z.strictObject({ postId: bigId, after: z.number().int().nonnegative().default(0) }),
  /** Put an author's older posts into a new follower's feed. */
  backfill: z.strictObject({ followerId: userId, authorId: userId }),
  /** Remove the entries of an author a reader no longer follows. */
  cleanupFeed: z.strictObject({ followerId: userId, authorId: userId }),
  /** Remove the entries of a deleted post. */
  purgePost: z.strictObject({ postId: bigId }),
  /** Make the WebP sizes of an uploaded photo. */
  photo: z.strictObject({ photoId: z.uuid() }),
  /** Build the archive of a user's data. */
  export: z.strictObject({ exportId: z.uuid() }),
  /** Refresh one notification group and tell its recipient. */
  notify: z.strictObject({
    type: notificationType,
    recipientId: userId,
    postId: bigId.nullable(),
    actorId: userId,
    /** `false`: something was taken back, so only the recipient's counts changed. */
    added: z.boolean(),
    at: z.string(),
  }),
} as const;

export type JobKind = keyof typeof JOB_SCHEMAS;
export type JobPayload<K extends JobKind> = z.output<(typeof JOB_SCHEMAS)[K]>;
export type NotificationType = z.infer<typeof notificationType>;

export const QUEUE_NAMES = ['fanout', 'feed', 'notify', 'photos', 'exports'] as const;
export type QueueName = (typeof QUEUE_NAMES)[number];

export const QUEUE_FOR: Readonly<Record<JobKind, QueueName>> = {
  fanout: 'fanout',
  backfill: 'feed',
  cleanupFeed: 'feed',
  purgePost: 'feed',
  notify: 'notify',
  photo: 'photos',
  export: 'exports',
};
