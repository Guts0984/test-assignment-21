import { rows } from '@app/db';
import type { LikeState } from '@app/shared';
import type { Jobs } from '../../../infra/jobs';
import { notify } from '../../notifications/repo/notify';
import { visiblePostAuthor } from '../../posts/repo/posts.repo';

const ADD =
  'INSERT INTO likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING 1';
const REMOVE = 'DELETE FROM likes WHERE post_id = $1 AND user_id = $2 RETURNING 1';

/**
 * Sets whether the viewer likes the post. The counter moves only when a row really appeared
 * or disappeared, so repeats and races change nothing twice.
 */
export const setLike = (
  jobs: Jobs,
  viewer: number,
  postId: string,
  liked: boolean,
): Promise<LikeState | undefined> =>
  jobs.transaction(async (tx, emit) => {
    const author = await visiblePostAuthor(tx, viewer, postId);
    if (author === undefined) return undefined;
    const changed = await rows(tx, liked ? ADD : REMOVE, [postId, viewer]);
    if (changed.length > 0) {
      await tx.query('UPDATE post_counters SET like_count = like_count + $2 WHERE post_id = $1', [
        postId,
        liked ? 1 : -1,
      ]);
      await notify(emit, {
        type: 'like',
        recipientId: author,
        postId,
        actorId: viewer,
        added: liked,
      });
    }
    const [counter] = await rows<{ likeCount: number }>(
      tx,
      'SELECT like_count AS "likeCount" FROM post_counters WHERE post_id = $1',
      [postId],
    );
    return { liked, likeCount: counter?.likeCount ?? 0 };
  });
