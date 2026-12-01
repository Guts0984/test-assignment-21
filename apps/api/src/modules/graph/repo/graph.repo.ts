import { canSeeProfileSql, rows, type Db, type Queryable } from '@app/db';
import { err, ok, type FollowState, type Result, type UserSummary } from '@app/shared';
import type { Jobs } from '../../../infra/jobs';
import { followed, requested, unfollowed } from './follow-jobs';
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
  jobs: Jobs,
  me: number,
  other: number,
): Promise<Result<FollowState, RelationError>> =>
  jobs.transaction(async (tx, emit) => {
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
      const created = await rows(
        tx,
        `INSERT INTO follow_requests (follower_id, followee_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING RETURNING 1`,
        [me, other],
      );
      if (created.length > 0) await requested(emit, me, other, true);
      return ok('requested' as const);
    }
    await removeRequest(tx, me, other);
    if (await addFollow(tx, me, other)) await followed(tx, emit, me, other, true);
    return ok('following' as const);
  });

/** Unfollows or withdraws a request. Repeating it changes nothing. */
export const unfollow = (jobs: Jobs, me: number, other: number): Promise<void> =>
  jobs.transaction(async (tx, emit) => {
    await lockRelation(tx, me, other);
    if (await removeFollow(tx, me, other)) await unfollowed(emit, me, other);
    if (await removeRequest(tx, me, other)) await requested(emit, me, other, false);
  });

export const block = (
  jobs: Jobs,
  me: number,
  other: number,
): Promise<Result<void, RelationError>> =>
  jobs.transaction(async (tx, emit) => {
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
      if (await removeFollow(tx, a, b)) await unfollowed(emit, a, b);
      await removeRequest(tx, a, b);
    }
    // Both sides' notification counts can change with a block.
    await unfollowed(emit, me, other);
    await requested(emit, me, other, false);
    await requested(emit, other, me, false);
    return ok(undefined);
  });

export const unblock = async (db: Db, me: number, other: number): Promise<void> => {
  await db.prisma.blocks.deleteMany({ where: { blocker_id: me, blocked_id: other } });
};

export const acceptRequest = (jobs: Jobs, me: number, followerId: number): Promise<boolean> =>
  jobs.transaction(async (tx, emit) => {
    await lockRelation(tx, me, followerId);
    if (!(await removeRequest(tx, followerId, me))) return false;
    if (await addFollow(tx, followerId, me)) await followed(tx, emit, followerId, me, false);
    await requested(emit, followerId, me, false);
    return true;
  });

export const rejectRequest = (jobs: Jobs, me: number, followerId: number): Promise<boolean> =>
  jobs.transaction(async (tx, emit) => {
    await lockRelation(tx, me, followerId);
    if (!(await removeRequest(tx, followerId, me))) return false;
    await requested(emit, followerId, me, false);
    return true;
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
