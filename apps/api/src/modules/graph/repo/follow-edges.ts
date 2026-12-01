import { rows, type Queryable } from '@app/db';

/**
 * The counters of both ends change with the edge, in the same transaction. Rows are always
 * touched in user-id order, so concurrent follows cannot deadlock.
 */
export const shiftFollowCounters = async (
  tx: Queryable,
  followerIds: readonly number[],
  followeeId: number,
  delta: 1 | -1,
): Promise<void> => {
  if (followerIds.length === 0) return;
  const ids = [...followerIds, followeeId];
  await tx.query(
    'SELECT 1 FROM user_counters WHERE user_id = ANY($1::int[]) ORDER BY user_id FOR UPDATE',
    [ids],
  );
  await tx.query(
    `UPDATE user_counters SET following_count = following_count + $2
     WHERE user_id = ANY($1::int[])`,
    [followerIds, delta],
  );
  await tx.query(
    'UPDATE user_counters SET follower_count = follower_count + $2 WHERE user_id = $1',
    [followeeId, delta * followerIds.length],
  );
};

export const addFollow = async (
  tx: Queryable,
  followerId: number,
  followeeId: number,
): Promise<boolean> => {
  const added = await rows(
    tx,
    `INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING RETURNING 1`,
    [followerId, followeeId],
  );
  if (added.length > 0) await shiftFollowCounters(tx, [followerId], followeeId, 1);
  return added.length > 0;
};

export const removeFollow = async (
  tx: Queryable,
  followerId: number,
  followeeId: number,
): Promise<boolean> => {
  const removed = await rows(
    tx,
    'DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2 RETURNING 1',
    [followerId, followeeId],
  );
  if (removed.length > 0) await shiftFollowCounters(tx, [followerId], followeeId, -1);
  return removed.length > 0;
};

export const removeRequest = async (
  tx: Queryable,
  followerId: number,
  followeeId: number,
): Promise<boolean> =>
  (
    await rows(
      tx,
      'DELETE FROM follow_requests WHERE follower_id = $1 AND followee_id = $2 RETURNING 1',
      [followerId, followeeId],
    )
  ).length > 0;

/** Going public: everybody who was waiting becomes a follower. */
export const approveAllRequests = async (tx: Queryable, followeeId: number): Promise<number[]> => {
  const added = await rows<{ follower_id: number }>(
    tx,
    `WITH waiting AS (
       DELETE FROM follow_requests WHERE followee_id = $1 RETURNING follower_id
     )
     INSERT INTO follows (follower_id, followee_id) SELECT follower_id, $1 FROM waiting
     ON CONFLICT DO NOTHING RETURNING follower_id`,
    [followeeId],
  );
  const followerIds = added.map((row) => row.follower_id);
  await shiftFollowCounters(tx, followerIds, followeeId, 1);
  return followerIds;
};
