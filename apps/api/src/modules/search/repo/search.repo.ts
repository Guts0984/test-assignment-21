import { canSeeProfileSql, rows, type Db } from '@app/db';
import { SEARCH_LIMIT, TYPO_MIN_LENGTH, type UserSummary } from '@app/shared';

const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&');

const FOLDED_NAME = `translate(lower(u.name), 'ё', 'е')`;

/**
 * A candidate matches when a word of the name, or the nick, starts with the query; or, for
 * longer queries, when such a beginning is one letter away from it.
 */
const SEARCH = `
WITH matches AS (
  SELECT u.id,
         min(CASE
               WHEN word LIKE $3 THEN 0
               WHEN char_length($2) >= ${TYPO_MIN_LENGTH} AND (
                      levenshtein_less_equal(left(word, char_length($2) - 1), $2, 1) <= 1
                   OR levenshtein_less_equal(left(word, char_length($2)), $2, 1) <= 1
                   OR levenshtein_less_equal(left(word, char_length($2) + 1), $2, 1) <= 1) THEN 1
             END) AS rank
  FROM users u
  CROSS JOIN LATERAL unnest(
    array[u.username, ${FOLDED_NAME}] || regexp_split_to_array(${FOLDED_NAME}, ' ')
  ) AS word
  WHERE u.id <> $1
  GROUP BY u.id
)
SELECT u.id, u.username, u.name, u.avatar_photo_id AS "avatarPhotoId"
FROM matches m
JOIN users u ON u.id = m.id
JOIN user_counters c ON c.user_id = u.id
WHERE m.rank IS NOT NULL AND ${canSeeProfileSql('$1::int', 'u.id')}
ORDER BY m.rank, c.follower_count DESC, u.username
LIMIT ${SEARCH_LIMIT}`;

export const searchUsers = (db: Db, viewer: number, query: string) =>
  rows<UserSummary>(db.pool, SEARCH, [viewer, query, `${escapeLike(query)}%`]);
