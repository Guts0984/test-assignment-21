import { rows } from '@app/db';
import { DATA } from '../config';
import type { Context } from '../context';
import { pause, type Sample } from '../load/drivers';
import { parse, send } from '../load/http';
import { round, summary } from '../load/stats';

export type FeedBody = { items: { id: string }[]; nextCursor: string | null };

export const readerId = (index: number): number => DATA.readers.first + index;

export const readerTokens = (context: Context): Promise<string[]> =>
  Promise.all(Array.from({ length: DATA.readers.count }, (_, i) => context.token(readerId(i))));

/** A page is right when it has 20 posts, newest first, none twice. */
export const pageIsRight = (body: FeedBody): boolean =>
  body.items.length === 20 &&
  body.items.every((post, i) => i === 0 || BigInt(post.id) < BigInt(body.items[i - 1]?.id ?? 0));

export const feedPage = async (context: Context, token: string, cursor?: string) => {
  const reply = await send({
    port: context.port,
    method: 'GET',
    path: `/api/feed${cursor ? `?cursor=${cursor}` : ''}`,
    token,
  });
  if (reply.status !== 200) return { ok: false, body: undefined };
  const body = parse<FeedBody>(reply);
  return { ok: pageIsRight(body), body };
};

/** Waits until the workers have nothing left to do, so one process cannot slow the next. */
export const drained = async (context: Context, timeoutMs = 180_000): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const [row] = await rows<{ open: number }>(
      context.db.pool,
      `SELECT count(*)::int AS open FROM outbox WHERE done_at IS NULL AND failed_at IS NULL`,
    );
    if (row?.open === 0) return;
    if (Date.now() > deadline) throw new Error(`${row?.open} jobs still open`);
    await pause(500);
  }
};

export const publishPost = async (context: Context, author: number, text: string) => {
  const reply = await send({
    port: context.port,
    method: 'POST',
    path: '/api/posts',
    token: await context.token(author),
    json: { text },
    timeoutMs: 20_000,
  });
  if (reply.status !== 201) throw new Error(`publish failed: ${reply.status}`);
  return parse<{ id: string }>(reply).id;
};

/** Stored counter and a recount of one post's likes. */
export const likeState = async (context: Context, postId: string) => {
  const reply = await send({
    port: context.port,
    method: 'GET',
    path: `/api/posts/${postId}`,
    token: await context.token(DATA.crowdFirst),
  });
  const [row] = await rows<{ n: number }>(
    context.db.pool,
    'SELECT count(*)::int AS n FROM likes WHERE post_id = $1',
    [postId],
  );
  return {
    shown: reply.status === 200 ? parse<{ likeCount: number }>(reply).likeCount : -1,
    actual: row?.n ?? -2,
  };
};

/** How long after the last write the shown counter matched the table; -1 if it never did. */
export const settleMs = async (context: Context, postId: string): Promise<number> => {
  const from = performance.now();
  while (performance.now() - from < 30_000) {
    const { shown, actual } = await likeState(context, postId);
    if (shown === actual) return performance.now() - from;
    await pause(100);
  }
  return -1;
};

export const timing = (prefix: string, samples: readonly Sample[]) => {
  const s = summary(samples.map((sample) => sample.ms));
  return {
    [`${prefix} requests`]: s.n,
    [`${prefix} p50 ms`]: round(s.p50),
    [`${prefix} p95 ms`]: round(s.p95),
    [`${prefix} max ms`]: round(s.max),
    [`${prefix} failed`]: samples.filter((sample) => !sample.ok).length,
  };
};
