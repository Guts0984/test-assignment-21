import { rows, type Db } from '@app/db';
import type { JobPayload } from '@app/shared';

const groupKey = (event: JobPayload<'notify'>): string => {
  if (event.type === 'follow') return event.at.slice(0, 10);
  return event.type === 'follow_request' ? 'pending' : (event.postId ?? '');
};

/**
 * Makes sure the group exists, moves it to the time of its latest event and marks the
 * recipient for a socket message. Running it again, or out of order, changes nothing: the
 * time only moves forward and no person is stored or counted here.
 */
export const notify = (db: Db) => async (event: JobPayload<'notify'>) => {
  if (event.added) {
    await db.pool.query(
      `INSERT INTO notification_groups (recipient_id, type, group_key, post_id, last_event_at)
       SELECT $1, $2, $3, $4::bigint,
         -- One job stands for all likes of a second, so the newest like gives the time.
         coalesce(
           (SELECT created_at FROM likes
            WHERE $2 = 'like' AND post_id = $4::bigint AND user_id <> $1
            ORDER BY created_at DESC LIMIT 1),
           least($5::timestamptz, clock_timestamp()))
       WHERE $4::bigint IS NULL OR EXISTS (
         SELECT 1 FROM posts WHERE id = $4::bigint AND author_id = $1 AND deleted_at IS NULL)
       ON CONFLICT (recipient_id, type, group_key) DO UPDATE
       SET last_event_at = greatest(notification_groups.last_event_at, excluded.last_event_at)`,
      [event.recipientId, event.type, groupKey(event), event.postId, event.at],
    );
  }
  await rows(
    db.pool,
    `INSERT INTO notify_state (user_id, dirty_at) VALUES ($1, clock_timestamp())
     ON CONFLICT (user_id) DO UPDATE SET dirty_at = excluded.dirty_at
     WHERE notify_state.dirty_at IS NULL`,
    [event.recipientId],
  );
};
