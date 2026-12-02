import { monitorEventLoopDelay } from 'node:perf_hooks';
import { DATA } from '../config';
import type { Context } from '../context';
import { openLoop, pause } from '../load/drivers';
import { round, summary } from '../load/stats';
import type { Result } from '../report/report';
import { likeRequest, likerTokens, warmUp } from './likes';
import { drained, publishPost, settleMs, timing } from './shared';

const RATE = 3_000;
const BUDGET_MS = 30;
const SETTLE_BUDGET_MS = 2_000;

export const p04 = async (context: Context): Promise<Result> => {
  await drained(context);
  const tokens = await likerTokens(context);
  const postId = await publishPost(context, DATA.authors.first + 100, 'hot post');
  const fire = likeRequest(context, postId, tokens);
  await warmUp(RATE, fire);
  // How late the load generator itself runs: that delay is part of every figure below.
  const lateness = monitorEventLoopDelay({ resolution: 1 });
  lateness.enable();
  const steady = await openLoop({ rate: RATE, durationMs: 30_000, fire });
  lateness.disable();
  const settled = await settleMs(context, postId);

  // The same load while one API copy dies without warning and comes back.
  const [victim] = await context.stack.containers('api');
  const killer = (async () => {
    await pause(5_000);
    await context.stack.docker('kill', '--signal', 'KILL', victim ?? '');
    await pause(5_000);
    await context.stack.docker('start', victim ?? '');
  })();
  killer.catch(() => undefined);
  const killed = await openLoop({ rate: RATE, durationMs: 20_000, fire });
  await killer;
  const settledAfterKill = await settleMs(context, postId);

  const calm = summary(steady.map((s) => s.ms));
  const rough = summary(killed.map((s) => s.ms));
  const failed = [...steady, ...killed].filter((s) => !s.ok).length;
  const exact = (ms: number) => ms >= 0 && ms <= SETTLE_BUDGET_MS;
  return {
    id: '4',
    name: '3,000 likes and unlikes per second on one post',
    p50: calm.p50,
    p95: calm.p95,
    budget: `p95 < ${BUDGET_MS} ms, also during kill -9; exact count; no timeouts`,
    pass:
      calm.p95 < BUDGET_MS &&
      rough.p95 < BUDGET_MS &&
      failed === 0 &&
      exact(settled) &&
      exact(settledAfterKill),
    details: {
      ...timing('steady', steady),
      'load generator lateness p50 ms': round(lateness.percentile(50) / 1e6),
      'load generator lateness p95 ms': round(lateness.percentile(95) / 1e6),
      ...timing('kill -9 of an api copy', killed),
      'counter exact after ms': round(settled),
      'counter exact after kill ms': round(settledAfterKill),
    },
  };
};
