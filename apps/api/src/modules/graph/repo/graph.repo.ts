import { canSeeProfileSql, rows, withTx, type Db, type Queryable } from '@app/db';
import { err, ok, type FollowState, type Result, type UserSummary } from '@app/shared';
import { addFollow, removeFollow, removeRequest } from './follow-edges';

type Target = { readonly isPrivate: boolean; readonly blocked: boolean };

/**
 * Serializes everything that changes the relation of two people, and keeps a privacy switch
 * of either from running in the middle of it.
 */
const lockRelation = async (
  tx: Queryable,
  me: number,
  other: number,
): Promise<Target | undefined> => {
  await tx.query('SELECT lock_user_pair($1, $2)', [me, other]);
  await tx.query('SELECT 1 FROM users WHERE id = ANY($1::int[]) ORDER BY id FOR SHARE', [
    [me, other],
  ]);
  // A new statement after the locks, so it sees whatever committed while we waited.
  const [target] = await rows<Target>(
    tx,
    `SELECT u.is_private AS "isPrivate",
            NOT ${canSeeProfileSql('$1::int', 'u.id')} AS blocked
     FROM users u WHERE u.id = $2`,
    [me, other],
  );
  return target;
};

export type RelationError = 'not_found' | 'self';

export const follow = (
  db: Db,
  me: number,
  other: number,
): Promise<Result<FollowState, RelationError>> =>
  withTx(db.pool, async (tx) => {
    if (me === other) return err('self' as const);
    const target = await lockRelation(tx, me, other);
    if (!target || target.blocked) return err('not_found' as const);
    const already = await rows(
      tx,
      'SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = $2',
      [me, other],
    );
    if (already.length > 0) return ok('following' as const);
    if (target.isPrivate) {
      await tx.query(
        `INSERT INTO follow_requests (follower_id, followee_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [me, other],
      );
      return ok('requested' as const);
    }
    await removeRequest(tx, me, other);
    await addFollow(tx, me, other);
    return ok('following' as const);
  });

/** Unfollows or withdraws a request. Repeating it changes nothing. */
export const unfollow = (db: Db, me: number, other: number): Promise<void> =>
  withTx(db.pool, async (tx) => {
    await lockRelation(tx, me, other);
    await removeFollow(tx, me, other);
    await removeRequest(tx, me, other);
  });

export const block = (db: Db, me: number, other: number): Promise<Result<void, RelationError>> =>
  withTx(db.pool, async (tx) => {
    if (me === other) return err('self' as const);
    const target = await lockRelation(tx, me, other);
    if (!target) return err('not_found' as const);
    await tx.query(
      'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [me, other],
    );
    for (const [a, b] of [
      [me, other],
      [other, me],
    ] as const) {
      await removeFollow(tx, a, b);
      await removeRequest(tx, a, b);
    }
    return ok(undefined);
  });

export const unblock = async (db: Db, me: number, other: number): Promise<void> => {
  await db.prisma.blocks.deleteMany({ where: { blocker_id: me, blocked_id: other } });
};

export const acceptRequest = (db: Db, me: number, followerId: number): Promise<boolean> =>
  withTx(db.pool, async (tx) => {
    await lockRelation(tx, me, followerId);
    if (!(await removeRequest(tx, followerId, me))) return false;
    await addFollow(tx, followerId, me);
    return true;
  });

export const rejectRequest = (db: Db, me: number, followerId: number): Promise<boolean> =>
  withTx(db.pool, async (tx) => {
    await lockRelation(tx, me, followerId);
    return removeRequest(tx, followerId, me);
  });

type ListRow = UserSummary & { position: string };

const SUMMARY = `u.id, u.username, u.name, u.avatar_photo_id AS "avatarPhotoId"`;

const toPage = (found: readonly ListRow[], limit: number) => ({
  items: found.slice(0, limit).map(({ position: _, ...user }) => user),
  nextCursor: found.length > limit ? (found[limit - 1]?.position ?? null) : null,
});

/** People waiting for approval, in id order. */
export const listRequests = async (db: Db, me: number, after: number, limit: number) =>
  toPage(
    await rows<ListRow>(
      db.pool,
      `SELECT ${SUMMARY}, u.id::text AS position
       FROM follow_requests r JOIN users u ON u.id = r.follower_id
       WHERE r.followee_id = $1 AND r.follower_id > $2
       ORDER BY r.follower_id LIMIT $3`,
      [me, after, limit + 1],
    ),
    limit,
  );

export const listBlocked = async (db: Db, me: number, after: number, limit: number) =>
  toPage(
    await rows<ListRow>(
      db.pool,
      `SELECT ${SUMMARY}, u.id::text AS position
       FROM blocks b JOIN users u ON u.id = b.blocked_id
       WHERE b.blocker_id = $1 AND b.blocked_id > $2
       ORDER BY b.blocked_id LIMIT $3`,
      [me, after, limit + 1],
    ),
    limit,
  );
