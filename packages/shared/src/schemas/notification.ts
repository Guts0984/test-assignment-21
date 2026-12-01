import { z } from 'zod';
import { notificationType } from '../jobs/jobs';
import { bigId } from './post';
import { userSummarySchema } from './profile';

export const NOTIFICATION_ACTORS_SHOWN = 3;

export const notificationSchema = z.strictObject({
  id: z.string(),
  type: notificationType,
  post: z.strictObject({ id: z.string(), text: z.string() }).nullable(),
  /** The most recent people in the group. */
  actors: z.array(userSummarySchema).max(NOTIFICATION_ACTORS_SHOWN),
  actorCount: z.number().int().positive(),
  lastEventAt: z.string(),
  unread: z.boolean(),
});

export const notificationPageSchema = z.strictObject({
  items: z.array(notificationSchema),
  nextCursor: z.string().nullable(),
  unreadCount: z.number().int().nonnegative(),
  /** Pass back when marking these as read: later events stay unread. */
  asOf: z.string(),
});

export const unreadCountSchema = z.strictObject({ count: z.number().int().nonnegative() });

export const markReadSchema = z.strictObject({
  ids: z.array(bigId).min(1).max(100),
  asOf: z.iso.datetime(),
});

export type Notification = z.infer<typeof notificationSchema>;
export type NotificationPage = z.infer<typeof notificationPageSchema>;
