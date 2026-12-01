import { z } from 'zod';
import { userId } from '../schemas/common';

/**
 * Socket messages are hints: ids and the receiver's own state, never content. Whatever they
 * point at is fetched over REST, where visibility is checked.
 */
export const REALTIME_EVENTS = {
  /** A followed author published. */
  'feed.new': z.strictObject({ postId: z.string(), authorId: userId }),
  /** Posts of this author may no longer be visible: check the ones on screen. */
  'feed.stale': z.strictObject({ authorId: userId }),
  'post.removed': z.strictObject({ postId: z.string() }),
  /** The receiver's own like, for their other tabs. */
  'like.changed': z.strictObject({
    postId: z.string(),
    liked: z.boolean(),
    likeCount: z.number().int().nonnegative(),
  }),
  'notifications.changed': z.strictObject({}),
  'photo.updated': z.strictObject({
    photoId: z.string(),
    status: z.enum(['processing', 'ready', 'failed']),
  }),
  'export.updated': z.strictObject({ exportId: z.string() }),
  /** `degraded`: messages from other processes are being lost, so poll. */
  'realtime.status': z.strictObject({ degraded: z.boolean() }),
} as const;

export type RealtimeEvent = keyof typeof REALTIME_EVENTS;
export type RealtimePayload<E extends RealtimeEvent> = z.infer<(typeof REALTIME_EVENTS)[E]>;

export const SOCKET_PATH = '/socket.io';
export const userRoom = (id: number): string => `user:${id}`;
export const socketAdapterKey = (keyPrefix: string): string => `${keyPrefix}:socket.io`;
