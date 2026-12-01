import { canSeeProfileSql, followsSql, rows, type Db } from '@app/db';
import type { Profile, UpdateProfileInput } from '@app/shared';
import type { Jobs } from '../../../infra/jobs';
import { approveAllRequests } from '../../graph/repo/follow-edges';
import { approved } from '../../graph/repo/follow-jobs';

export const findProfile = async (
  db: Db,
  viewer: number,
  username: string,
): Promise<Profile | undefined> => {
  const [profile] = await rows<Profile>(
    db.pool,
    `SELECT u.id, u.username, u.name, u.avatar_photo_id AS "avatarPhotoId", u.bio,
            u.is_private AS "isPrivate",
            c.follower_count AS "followerCount", c.following_count AS "followingCount",
            u.id = $1 AS "isSelf",
            CASE
              WHEN ${followsSql('$1::int', 'u.id')} THEN 'following'
              WHEN EXISTS (SELECT 1 FROM follow_requests r
                           WHERE r.follower_id = $1 AND r.followee_id = u.id) THEN 'requested'
              ELSE 'none'
            END AS "followState",
            ${followsSql('u.id', '$1::int')} AS "followsYou"
     FROM users u JOIN user_counters c ON c.user_id = u.id
     WHERE u.username = $2 AND ${canSeeProfileSql('$1::int', 'u.id')}`,
    [viewer, username],
  );
  return profile;
};

export const updateProfile = (
  jobs: Jobs,
  userId: number,
  input: UpdateProfileInput,
): Promise<void> =>
  jobs.transaction(async (tx, emit) => {
    // The row lock of this update makes concurrent follows wait for the new privacy setting.
    await tx.query(
      `UPDATE users SET name = coalesce($2, name), bio = coalesce($3, bio),
                        is_private = coalesce($4, is_private)
       WHERE id = $1`,
      [userId, input.name ?? null, input.bio ?? null, input.isPrivate ?? null],
    );
    if (input.isPrivate !== false) return;
    for (const followerId of await approveAllRequests(tx, userId)) {
      await approved(emit, followerId, userId);
    }
  });
