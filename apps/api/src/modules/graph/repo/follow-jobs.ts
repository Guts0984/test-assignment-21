import { rows, type Queryable } from '@app/db';
import type { Emit } from '../../../infra/jobs';
import { notify } from '../../notifications/repo/notify';

/** Posts a new follower sees at once; the job brings the older ones. */
export const BACKFILL_NOW = 100;

const toFollower =
  (type: 'follow' | 'follow_request') =>
  (emit: Emit, followerId: number, followeeId: number, added: boolean) =>
    notify(emit, { type, recipientId: followeeId, postId: null, actorId: followerId, added });

export const requested = toFollower('follow_request');
const followNotice = toFollower('follow');

/** A request that became a follow: only the feed needs work, nobody needs telling. */
export const approved = (emit: Emit, followerId: number, authorId: number) =>
  emit('backfill', { followerId, authorId });

/**
 * The newest posts enter the feed with the follow itself. The job repeats the work after the
 * commit, which also catches a post that was published while this ran.
 */
export const followed = async (
  tx: Queryable,
  emit: Emit,
  followerId: number,
  authorId: number,
  announce: boolean,
) => {
  await rows(
    tx,
    `INSERT INTO feed_entries (user_id, post_id, author_id)
     SELECT $1, id, author_id FROM posts
     WHERE author_id = $2 AND deleted_at IS NULL
     ORDER BY id DESC LIMIT $3
     ON CONFLICT DO NOTHING`,
    [followerId, authorId, BACKFILL_NOW],
  );
  await approved(emit, followerId, authorId);
  if (announce) await followNotice(emit, followerId, authorId, true);
};

export const unfollowed = async (emit: Emit, followerId: number, authorId: number) => {
  await emit('cleanupFeed', { followerId, authorId });
  await followNotice(emit, followerId, authorId, false);
};
