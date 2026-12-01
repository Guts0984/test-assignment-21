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
): Promise<'updated' | 'avatar_unavailable'> =>
  jobs.transaction(async (tx, emit) => {
    if (input.avatarPhotoId) {
      const usable = await rows(
        tx,
        `SELECT 1 FROM photos
         WHERE id = $1 AND owner_id = $2 AND purpose = 'avatar' AND status = 'ready'`,
        [input.avatarPhotoId, userId],
      );
      if (usable.length === 0) return 'avatar_unavailable';
    }
    // The row lock of this update makes concurrent follows wait for the new privacy setting.
    await tx.query(
      `UPDATE users SET name = coalesce($2, name), bio = coalesce($3, bio),
                        is_private = coalesce($4, is_private),
                        avatar_photo_id = CASE WHEN $5 THEN $6::uuid ELSE avatar_photo_id END
       WHERE id = $1`,
      [
        userId,
        input.name ?? null,
        input.bio ?? null,
        input.isPrivate ?? null,
        input.avatarPhotoId !== undefined,
        input.avatarPhotoId ?? null,
      ],
    );
    if (input.isPrivate === false) {
      for (const followerId of await approveAllRequests(tx, userId)) {
        await approved(emit, followerId, userId);
      }
    }
    return 'updated';
  });
