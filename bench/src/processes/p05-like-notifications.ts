import { rows } from '@app/db';
import { SOCKET_PATH } from '@app/shared';
import { io } from 'socket.io-client';
import { DATA } from '../config';
import type { Context } from '../context';
import { openLoop, pause } from '../load/drivers';
import { parse, send } from '../load/http';
import { round, summary } from '../load/stats';
import type { Result } from '../report/report';
import { drained, publishPost, timing } from './shared';

const LIKES = 10_000;
const DURATION_MS = 60_000;
const MIN_GAP_MS = 1_000;

export const p05 = async (context: Context): Promise<Result> => {
  await drained(context);
  const author = DATA.authors.first + 101;
  const postId = await publishPost(context, author, 'liked by ten thousand');
  const tokens = await Promise.all(
    Array.from({ length: LIKES }, (_, i) => context.token(DATA.crowdFirst + i)),
  );
  const token = await context.token(author);
  const received: number[] = [];
  const socket = io(`http://127.0.0.1:${context.port}`, {
    path: SOCKET_PATH,
    transports: ['websocket'],
    extraHeaders: { cookie: `at=${token}` },
  });
  socket.on('notifications.changed', () => received.push(performance.now()));
  await new Promise<void>((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
  });

  const samples = await openLoop({
    rate: (LIKES * 1000) / DURATION_MS,
    durationMs: DURATION_MS,
    fire: async (i) =>
      (
        await send({
          port: context.port,
          method: 'PUT',
          path: `/api/posts/${postId}/like`,
          token: tokens[i] ?? '',
        })
      ).status === 200,
  });
  const lastLike = performance.now();
  await drained(context);
  const caughtUpMs = performance.now() - lastLike;
  await pause(2_500);
  socket.close();

  const [stored] = await rows<{ groups: number; all: number }>(
    context.db.pool,
    `SELECT count(*) FILTER (WHERE post_id = $2)::int AS groups, count(*)::int AS all
     FROM notification_groups WHERE recipient_id = $1`,
    [author, postId],
  );
  const reply = await send({
    port: context.port,
    method: 'GET',
    path: '/api/notifications',
    token,
  });
  const listed = parse<{ items: { actorCount: number; post: { id: string } | null }[] }>(reply);
  const group = listed.items.filter((item) => item.post?.id === postId);
  const gaps = received.slice(1).map((at, i) => at - (received[i] ?? 0));
  const minGap = gaps.length > 0 ? Math.min(...gaps) : Infinity;
  const latency = summary(samples.map((s) => s.ms));
  const failed = samples.filter((s) => !s.ok).length;
  return {
    id: '5',
    name: '10,000 likes in a minute → one notification',
    p50: latency.p50,
    p95: latency.p95,
    budget: '1 grouped notification; not 10,000 rows; socket ≤ 1/s',
    pass:
      failed === 0 &&
      stored?.groups === 1 &&
      stored.all < 10 &&
      group.length === 1 &&
      group[0]?.actorCount === LIKES &&
      received.length > 0 &&
      minGap >= MIN_GAP_MS,
    details: {
      ...timing('like', samples),
      'notification rows for the post': stored?.groups ?? -1,
      'notification rows of the author': stored?.all ?? -1,
      'people in the group': group[0]?.actorCount ?? -1,
      'socket messages': received.length,
      'smallest gap between messages ms': round(minGap),
      'jobs finished after last like ms': round(caughtUpMs),
    },
  };
};
