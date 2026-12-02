import { DATA } from '../config';

const { authors, exporter, readers, cohort, crowdFirst, starPosts, users, star } = DATA;
const lastAuthor = authors.first + authors.count - 1;
const authorPosts = authors.count * authors.postsEach;
const totalPosts = authorPosts + exporter.posts;
/** Milliseconds from 2020-01-01 for a post `secondsAgo` old, as in next_post_id(). */
const POST_ID = (secondsAgo: string, sequence: string) =>
  `(((floor(extract(epoch FROM $1::timestamptz) * 1000)::bigint - 1577836800000
     - (${secondsAgo})::bigint * 1000) << 22) | (${sequence}))`;

const SYLLABLES = [
  'ba',
  'de',
  'fi',
  'go',
  'ku',
  'la',
  'me',
  'ni',
  'po',
  'ru',
  'sa',
  'te',
  'vi',
  'zo',
  'hu',
  'cha',
] as const;
const ARRAY = `ARRAY[${SYLLABLES.map((s) => `'${s}'`).join(',')}]`;
/** Four syllables spell a number in base 16: a different word for every number below 65,536. */
const word = (number: string) =>
  [4096, 256, 16, 1].map((d) => `(${ARRAY})[1 + (${number} / ${d}) % 16]`).join(' || ');
const FIRST_NAMES = `ARRAY['Anna','Boris','Vera','Glen','Dasha','Egor','Jane','Zach','Inna',
  'Kirill','Lena','Max','Nina','Oliver','Polina','Roman','Sofia','Tim','Uliana','Fred']`;

export const USERS = `
INSERT INTO users (id, email, password_hash, username, name)
OVERRIDING SYSTEM VALUE
SELECT i, 'bench' || i || '@example.com', 'x', ${word('i')} || '_' || (i % 10),
       (${FIRST_NAMES})[1 + i % 20] || ' ' || initcap(${word('(i * 7919 % 65536)')})
FROM generate_series(1, ${users}) i`;

/** `$1` is the moment the data set describes. Post times are spread over about 23 days. */
export const POSTS = `
INSERT INTO posts (id, author_id, text, fanout)
SELECT ${POST_ID(`(${totalPosts} - k) * 20 + 60`, 'k')},
       CASE WHEN n < ${authorPosts}
            THEN ${authors.first} + (n::bigint * 7919 % ${authors.count})::int
            ELSE ${exporter.id} END,
       'Post number ' || n || '. An ordinary text of medium length about the day and the plans.',
       'pushed'
FROM (SELECT n, (n::bigint * 61 % ${totalPosts})::int AS k
      FROM generate_series(0, ${totalPosts - 1}) n) s`;

export const STAR_POSTS = `
INSERT INTO posts (id, author_id, text, fanout)
SELECT ${POST_ID('i * 20000 + 90', `${totalPosts} + i`)}, ${star}, 'Star post ' || i, 'pushed'
FROM generate_series(1, ${starPosts}) i`;

export const FOLLOWS = [
  `INSERT INTO follows (follower_id, followee_id)
   SELECT i, ${star} FROM generate_series(2, ${users}) i`,
  // Readers: 1,999 authors and the star.
  `INSERT INTO follows (follower_id, followee_id)
   SELECT ${readers.first} + r, ${authors.first} + (r * 7 + k * 8) % ${authors.count}
   FROM generate_series(0, ${readers.count - 1}) r,
        generate_series(0, ${readers.follows - 2}) k`,
  // The cohort: log-uniform between 200 and 2,000, the star included.
  `INSERT INTO follows (follower_id, followee_id)
   SELECT ${cohort.first} + c, ${authors.first} + (c * 13 + k * 8) % ${authors.count}
   FROM generate_series(0, ${cohort.count - 1}) c,
        LATERAL generate_series(0,
          floor(200 * power(10, c / ${cohort.count - 1}.0))::int - 2) k`,
  `INSERT INTO follows (follower_id, followee_id)
   SELECT i, ${authors.first} + (i * 31 + j * 8009) % ${authors.count}
   FROM generate_series(${crowdFirst}, ${users}) i, generate_series(0, 1) j`,
] as const;

export const FEED_ENTRIES = [
  // The readers' complete history: what fan-out would have left behind.
  `INSERT INTO feed_entries (user_id, post_id, author_id)
   SELECT f.follower_id, p.id, p.author_id
   FROM follows f JOIN posts p ON p.author_id = f.followee_id
   WHERE f.follower_id BETWEEN ${readers.first} AND ${readers.first + readers.count - 1}
   ORDER BY 1, 2`,
  // The cohort: their newer posts only, to stay within the disk budget.
  `INSERT INTO feed_entries (user_id, post_id, author_id)
   SELECT f.follower_id, p.id, p.author_id
   FROM follows f JOIN posts p ON p.author_id = f.followee_id
   WHERE f.follower_id BETWEEN ${cohort.first} AND ${cohort.first + cohort.count - 1}
     AND p.id > (SELECT id FROM posts ORDER BY id DESC OFFSET 10000 LIMIT 1)
   ORDER BY 1, 2`,
  `INSERT INTO feed_entries (user_id, post_id, author_id)
   SELECT author_id, id, author_id FROM posts`,
] as const;

export const ENGAGEMENT = [
  // Ten likes on each of the 30,000 newest posts.
  `INSERT INTO likes (post_id, user_id)
   SELECT p.id, ${crowdFirst} + (p.row * 97 + j * 331) % ${users - crowdFirst}
   FROM (SELECT id, row_number() OVER (ORDER BY id DESC)::int AS row
         FROM posts ORDER BY id DESC LIMIT 30000) p,
        generate_series(0, 9) j
   ORDER BY 1, 2`,
  `INSERT INTO likes (post_id, user_id)
   SELECT id, ${exporter.id} FROM posts ORDER BY id LIMIT ${exporter.likes}`,
  `INSERT INTO comments (post_id, author_id, text)
   SELECT id, ${exporter.id}, 'A comment on the post' FROM posts ORDER BY id DESC LIMIT 2000`,
  // Photos on every fifth of the 20,000 newest posts of ordinary authors.
  `INSERT INTO photos (owner_id, purpose, status, post_id, position, original_key, width, height)
   SELECT author_id, 'post', 'ready', id, 0, 'bench', 1280, 960
   FROM (SELECT id, author_id, row_number() OVER (ORDER BY id DESC) AS row FROM posts
         WHERE author_id BETWEEN ${authors.first} AND ${lastAuthor}) p
   WHERE row <= 20000 AND row % 5 = 0`,
] as const;

export const COUNTERS = [
  // Loaded with triggers off, so the search tables are built in one pass.
  `SELECT refresh_search(NULL)`,
  // Its unique index is built later, so the few keys a word spells twice are removed here.
  `DELETE FROM search_keys a USING search_keys b
   WHERE a.key = b.key AND a.word = b.word AND a.ctid < b.ctid`,
  `INSERT INTO post_counters (post_id, like_count, comment_count)
   SELECT p.id, coalesce(l.n, 0), coalesce(c.n, 0)
   FROM posts p
   LEFT JOIN (SELECT post_id, count(*) AS n FROM likes GROUP BY 1) l ON l.post_id = p.id
   LEFT JOIN (SELECT post_id, count(*) AS n FROM comments GROUP BY 1) c ON c.post_id = p.id`,
  `INSERT INTO user_counters (user_id, follower_count, following_count)
   SELECT u.id, coalesce(a.n, 0), coalesce(b.n, 0)
   FROM users u
   LEFT JOIN (SELECT followee_id, count(*) AS n FROM follows GROUP BY 1) a ON a.followee_id = u.id
   LEFT JOIN (SELECT follower_id, count(*) AS n FROM follows GROUP BY 1) b ON b.follower_id = u.id`,
  `SELECT setval(pg_get_serial_sequence('users', 'id'), ${users})`,
] as const;
