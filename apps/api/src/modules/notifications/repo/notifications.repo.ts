import { rows, type Db } from '@app/db';
import type { Notification, NotificationType } from '@app/shared';
import { ACTOR_COUNT, GROUP_IS_ALIVE, HAS_UNREAD, LATEST_ACTORS } from './events.sql';

export type Position = { readonly at: string; readonly id: string };

type Row = {
  id: string;
  type: NotificationType;
  postId: string | null;
  postText: string | null;
  at: string;
  lastEventAt: Date;
  actorCount: number;
  actors: Notification['actors'];
  unread: boolean;
  asOf: string;
};

const NOW = `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** One statement whatever the page size: people and flags come from lateral subqueries. */
const LIST = `
SELECT g.id::text AS id, g.type, g.post_id::text AS "postId",
       (SELECT left(p.text, 100) FROM posts p WHERE p.id = g.post_id) AS "postText",
       g.last_event_at::text AS at, g.last_event_at AS "lastEventAt",
       counted.n AS "actorCount",
       (SELECT json_agg(json_build_object('id', u.id, 'username', u.username, 'name', u.name,
                          'avatarPhotoId', u.avatar_photo_id) ORDER BY latest.position)
        FROM unnest(${LATEST_ACTORS}) WITH ORDINALITY AS latest(actor_id, position)
        JOIN users u ON u.id = latest.actor_id) AS actors,
       (${HAS_UNREAD}) AS unread,
       ${NOW} AS "asOf"
FROM notification_groups g
CROSS JOIN LATERAL (SELECT ${ACTOR_COUNT} AS n) counted
WHERE g.recipient_id = $1
  AND ($2::timestamptz IS NULL OR (g.last_event_at, g.id) < ($2::timestamptz, $3::bigint))
  AND ${GROUP_IS_ALIVE} AND counted.n > 0
ORDER BY g.last_event_at DESC, g.id DESC
LIMIT $4`;

const toNotification = (row: Row): Notification => ({
  id: row.id,
  type: row.type,
  post: row.postId === null ? null : { id: row.postId, text: row.postText ?? '' },
  actors: row.actors,
  actorCount: row.actorCount,
  lastEventAt: row.lastEventAt.toISOString(),
  unread: row.unread,
});

export const listGroups = async (
  db: Db,
  recipient: number,
  after: Position | undefined,
  limit: number,
) => {
  const found = await rows<Row>(db.pool, LIST, [
    recipient,
    after?.at ?? null,
    after?.id ?? null,
    limit,
  ]);
  return found.map((row) => ({
    notification: toNotification(row),
    position: { at: row.at, id: row.id },
    asOf: row.asOf,
  }));
};

export const countUnread = async (db: Db, recipient: number): Promise<number> => {
  const [row] = await rows<{ count: number }>(
    db.pool,
    `SELECT count(*)::int AS count FROM notification_groups g
     WHERE g.recipient_id = $1 AND ${GROUP_IS_ALIVE} AND ${HAS_UNREAD}`,
    [recipient],
  );
  return row?.count ?? 0;
};

/** Everything up to `asOf` in these groups counts as seen. Other tabs are told. */
export const markRead = async (
  db: Db,
  recipient: number,
  ids: readonly string[],
  asOf: string,
): Promise<void> => {
  await db.pool.query(
    `WITH seen AS (
       UPDATE notification_groups
       SET read_at = greatest(coalesce(read_at, '-infinity'),
                              least($3::timestamptz, clock_timestamp()))
       WHERE recipient_id = $1 AND id = ANY($2::bigint[]) RETURNING 1
     )
     INSERT INTO notify_state (user_id, dirty_at)
     SELECT $1, clock_timestamp() WHERE EXISTS (SELECT 1 FROM seen)
     ON CONFLICT (user_id) DO UPDATE SET dirty_at = excluded.dirty_at`,
    [recipient, ids, asOf],
  );
};
