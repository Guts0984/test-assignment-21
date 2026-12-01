import { canSeeProfileSql, rows, type Db } from '@app/db';
import { SEARCH_LIMIT, TYPO_MIN_LENGTH, type UserSummary } from '@app/shared';

/** The keys hold 6 letters; one fewer is looked up, so a deleted letter still fits in them. */
const KEY_PREFIX = 5;
/** Sorts after every character, so [p, p + this) is the range of everything starting with p. */
const LAST = String.fromCodePoint(0x10ffff);

/**
 * Ranks the candidates by popularity first and only then looks at the people, one by one, until
 * enough of them may be shown: a short prefix can have thousands of candidates, and only a
 * handful are ever read.
 */
const ranked = (candidates: string) => `
WITH found AS MATERIALIZED (${candidates}),
ordered AS MATERIALIZED (
  SELECT f.user_id
  FROM found f JOIN user_counters c ON c.user_id = f.user_id
  WHERE f.user_id <> $1
  ORDER BY c.follower_count DESC, f.user_id
)
SELECT shown.id, shown.username, shown.name, shown."avatarPhotoId"
FROM ordered o
CROSS JOIN LATERAL (
  SELECT u.id, u.username, u.name, u.avatar_photo_id AS "avatarPhotoId"
  FROM users u
  WHERE u.id = o.user_id AND ${canSeeProfileSql('$1::int', 'u.id')}
) shown
LIMIT $3`;

/** The nick, the name or a word of the name starts with the query: a range of the index. */
const BY_PREFIX = ranked(`
  SELECT DISTINCT user_id FROM search_words
  WHERE word ~>=~ $2 AND word ~<~ ($2 || '${LAST}')`);

/**
 * One letter away, in two steps. First the words that share a one-deletion form with the query
 * and, checked exactly, are within one edit of it. They are few, and knowing that the second
 * step is planned for them and not for a guess of how many there might be.
 */
const NEAR_WORDS = `
SELECT k.word, levenshtein_less_equal(k.word, $1, 1) <= 1 AS whole
FROM (
  SELECT DISTINCT k.word
  FROM one_deletions(left($1, ${KEY_PREFIX})) AS q(form)
  JOIN search_keys k ON k.key ~>=~ q.form AND k.key ~<~ (q.form || '${LAST}')
) k
WHERE levenshtein_less_equal(k.word, $1, 1) <= 1
   OR levenshtein_less_equal(left(k.word, char_length($1) - 1), $1, 1) <= 1
   OR levenshtein_less_equal(left(k.word, char_length($1)), $1, 1) <= 1
   OR levenshtein_less_equal(left(k.word, char_length($1) + 1), $1, 1) <= 1
LIMIT 2000`;

const BY_WORDS = ranked(`
  SELECT DISTINCT user_id FROM search_words
  WHERE word = ANY($5::text[]) AND NOT user_id = ANY($4::int[]) AND $2::text <> ''`);

/**
 * Exact beginnings come first, so the costlier search for typos runs only when they do not
 * fill the answer.
 */
export const searchUsers = async (db: Db, viewer: number, query: string) => {
  const found = await rows<UserSummary>(db.pool, BY_PREFIX, [viewer, query, SEARCH_LIMIT]);
  if (found.length >= SEARCH_LIMIT || query.length < TYPO_MIN_LENGTH) return found;
  const near = await rows<{ word: string; whole: boolean }>(db.pool, NEAR_WORDS, [query]);
  // Words that are the query with one slip come before words that only begin like it.
  for (const whole of [true, false]) {
    const words = near.filter((row) => row.whole === whole).map((row) => row.word);
    if (words.length === 0) continue;
    found.push(
      ...(await rows<UserSummary>(db.pool, BY_WORDS, [
        viewer,
        query,
        SEARCH_LIMIT - found.length,
        found.map((user) => user.id),
        words,
      ])),
    );
    if (found.length >= SEARCH_LIMIT) break;
  }
  return found;
};
