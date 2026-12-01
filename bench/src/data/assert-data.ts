import { counterMismatches, rows } from '@app/db';
import { DATA, LIMITS } from '../config';
import type { Context } from '../context';

const volumeBytes = async ({ stack }: Context) => {
  const used = async (service: string, path: string) =>
    Number(
      (await stack.docker('exec', await stack.one(service), 'du', '-sk', path)).split('\t')[0],
    ) * 1024;
  return (await used('postgres', '/var/lib/postgresql/data')) + (await used('minio', '/data'));
};

/** Fails the whole run if the data set is not what the assignment asks for, or too big. */
export const assertData = async (context: Context, seconds: number) => {
  const count = async (sql: string) => {
    const [row] = await rows<{ n: number }>(context.db.pool, `SELECT (${sql})::int AS n`);
    return row?.n ?? 0;
  };
  const { star, readers, cohort, exporter } = DATA;
  const bytes = await volumeBytes(context);
  const facts = {
    users: await count('SELECT count(*) FROM users'),
    posts: await count('SELECT count(*) FROM posts'),
    starFollowers: await count(`SELECT count(*) FROM follows WHERE followee_id = ${star}`),
    readerFollowsMin: await count(
      `SELECT min(n) FROM (SELECT count(*) AS n FROM follows WHERE follower_id BETWEEN
       ${readers.first} AND ${readers.first + readers.count - 1} GROUP BY follower_id) f`,
    ),
    cohortFollowsMin: await count(
      `SELECT min(n) FROM (SELECT count(*) AS n FROM follows WHERE follower_id BETWEEN
       ${cohort.first} AND ${cohort.first + cohort.count - 1} GROUP BY follower_id) f`,
    ),
    exporterPosts: await count(`SELECT count(*) FROM posts WHERE author_id = ${exporter.id}`),
    exporterLikes: await count(`SELECT count(*) FROM likes WHERE user_id = ${exporter.id}`),
    seconds: Math.round(seconds * 10) / 10,
    megabytes: Math.round(bytes / 1e6),
  };
  const wrong = [
    facts.users >= 50_000 || 'fewer than 50,000 users',
    facts.posts >= 100_000 || 'fewer than 100,000 posts',
    facts.starFollowers >= 50_000 || 'the star lacks 50,000 followers',
    facts.readerFollowsMin >= 2_000 || 'a reader follows fewer than 2,000',
    facts.cohortFollowsMin >= 200 || 'an ordinary user follows fewer than 200',
    facts.exporterPosts >= 20_000 || 'the export subject lacks posts',
    facts.exporterLikes >= 50_000 || 'the export subject lacks likes',
    seconds <= LIMITS.seconds || `generation took longer than ${LIMITS.seconds} s`,
    bytes <= LIMITS.bytes || 'more than 1 GB on disk',
    (await counterMismatches(context.db.pool)).length === 0 || 'counters do not match',
  ].filter((problem): problem is string => typeof problem === 'string');
  context.log(`data: ${JSON.stringify(facts)}`);
  if (wrong.length > 0) throw new Error(`bench data: ${wrong.join('; ')}`);
  return facts;
};
