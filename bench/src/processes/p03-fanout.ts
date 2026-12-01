import { rows } from '@app/db';
import { DATA } from '../config';
import type { Context } from '../context';
import { pause } from '../load/drivers';
import { round, summary } from '../load/stats';
import type { Result } from '../report/report';
import { drained, publishPost } from './shared';

const NORMAL_BUDGET_MS = 1_000;
const STAR_BUDGET_MS = 5_000;
const ROUNDS = 5;
const NORMAL_AUTHORS = 50;

/** Followers whose feed does not contain the post, by the rule the feed itself reads by. */
const missing = async (context: Context, postIds: readonly string[]) => {
  const [row] = await rows<{ n: number }>(
    context.db.pool,
    `SELECT count(*)::int AS n
     FROM posts p JOIN follows f ON f.followee_id = p.author_id
     WHERE p.id = ANY($1::bigint[]) AND p.fanout = 'pushed' AND NOT EXISTS (
       SELECT 1 FROM feed_entries e WHERE e.user_id = f.follower_id AND e.post_id = p.id)`,
    [postIds],
  );
  return row?.n ?? -1;
};

/** One round: everybody publishes at once; the time runs until each post is distributed. */
const publishRound = async (context: Context, round_: number) => {
  const authors = [
    DATA.star,
    ...Array.from({ length: NORMAL_AUTHORS }, (_, i) => DATA.authors.first + i),
  ];
  const began = new Map<string, number>();
  const done = new Map<string, number>();
  const state = { published: false };
  const publishing = Promise.all(
    authors.map(async (author) => {
      const from = performance.now();
      const id = await publishPost(context, author, `fan-out ${round_}`);
      began.set(id, from);
      return { id, author };
    }),
  ).then((posts) => {
    state.published = true;
    return posts;
  });
  const deadline = performance.now() + 120_000;
  while (!state.published || done.size < authors.length) {
    const open = [...began.keys()].filter((id) => !done.has(id));
    if (open.length > 0) {
      // Distributed: entries written for every follower, or nothing to write (read side).
      const finished = await rows<{ id: string }>(
        context.db.pool,
        `SELECT id::text AS id FROM posts WHERE id = ANY($1::bigint[]) AND fanout <> 'pending'`,
        [open],
      );
      const now = performance.now();
      for (const { id } of finished) done.set(id, now - (began.get(id) ?? now));
    }
    if (performance.now() > deadline) throw new Error('fan-out did not finish');
    await pause(10);
  }
  const posts = await publishing;
  return posts.map((post) => ({ ...post, ms: done.get(post.id) ?? Infinity }));
};

export const p03 = async (context: Context): Promise<Result> => {
  await drained(context);
  // One round unmeasured, to warm connections and caches.
  await publishRound(context, 0);
  await drained(context);
  const all: { id: string; author: number; ms: number }[] = [];
  for (let i = 1; i <= ROUNDS; i += 1) {
    all.push(...(await publishRound(context, i)));
    await drained(context);
  }
  const normal = summary(all.filter((p) => p.author !== DATA.star).map((p) => p.ms));
  const star = summary(all.filter((p) => p.author === DATA.star).map((p) => p.ms));
  const lacking = await missing(
    context,
    all.map((p) => p.id),
  );
  return {
    id: '3',
    name: 'Post reaches followers (50 authors + the 50k author at once)',
    p50: normal.p50,
    p95: normal.p95,
    budget: `others p95 < 1 s; 50k author < 5 s`,
    pass: normal.p95 < NORMAL_BUDGET_MS && star.max < STAR_BUDGET_MS && lacking === 0,
    details: {
      'ordinary posts': normal.n,
      'ordinary p95 ms': round(normal.p95),
      'ordinary max ms': round(normal.max),
      '50k author p50 ms': round(star.p50),
      '50k author slowest ms': round(star.max),
      'followers lacking a post': lacking,
    },
  };
};
