import { DATA } from '../config';
import type { Context } from '../context';
import { openLoop, pause, type Sample } from '../load/drivers';
import { round, summary } from '../load/stats';
import type { Result } from '../report/report';
import { likeRequest, likerTokens, warmUp } from './likes';
import { feedLoad } from './p01-feed-first';
import { drained, publishPost, settleMs, timing } from './shared';

const FLUSH_AT = 10_000;
const STOP_AT = 15_000;
const START_AT = 45_000;
/** The budgets must hold again from here on: one minute after Redis returned. */
const RECOVERED_AT = START_AT + 60_000;
const END = RECOVERED_AT + 20_000;

const between = (samples: readonly Sample[], from: number, to: number) =>
  samples.filter((s) => s.at >= from && s.at < to);

const p95 = (samples: readonly Sample[]) => summary(samples.map((s) => s.ms)).p95;

export const p09 = async (context: Context): Promise<Result> => {
  await drained(context);
  const tokens = await likerTokens(context);
  const postId = await publishPost(context, DATA.authors.first + 102, 'no redis');
  const fire = likeRequest(context, postId, tokens);
  await feedLoad(context, 5_000);
  await warmUp(3_000, fire);
  const redis = await context.stack.one('redis');

  const outage = (async () => {
    await pause(FLUSH_AT);
    await context.stack.docker('exec', redis, 'redis-cli', 'FLUSHALL');
    await pause(STOP_AT - FLUSH_AT);
    await context.stack.docker('stop', '--time', '1', redis);
    await pause(START_AT - STOP_AT);
    await context.stack.docker('start', redis);
  })();
  outage.catch(() => undefined);
  const [feed, likes] = await Promise.all([
    feedLoad(context, END),
    openLoop({ rate: 3_000, durationMs: END, fire }),
  ]);
  await outage;
  const settled = await settleMs(context, postId);
  const failed = [...feed, ...likes].filter((s) => !s.ok).length;
  const downFeed = p95(between(feed, STOP_AT, START_AT));
  const backFeed = p95(between(feed, RECOVERED_AT, END));
  const backLike = p95(between(likes, RECOVERED_AT, END));
  return {
    id: '9',
    name: 'FLUSHALL and Redis stopped under loads 1 and 4',
    p50: summary(between(feed, STOP_AT, START_AT).map((s) => s.ms)).p50,
    p95: downFeed,
    budget: 'no error or wrong answer; feed < 200 ms; budgets back within 60 s',
    pass: failed === 0 && downFeed < 200 && backFeed < 50 && backLike < 30 && settled >= 0,
    details: {
      ...timing('feed before', between(feed, 0, FLUSH_AT)),
      ...timing('feed without redis', between(feed, STOP_AT, START_AT)),
      ...timing('feed recovered', between(feed, RECOVERED_AT, END)),
      ...timing('likes without redis', between(likes, STOP_AT, START_AT)),
      ...timing('likes recovered', between(likes, RECOVERED_AT, END)),
      'failed or wrong answers in the whole run': failed,
      'counter exact after ms': round(settled),
    },
  };
};
