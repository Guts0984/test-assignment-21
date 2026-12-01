import type { Context } from '../context';
import { closedLoop } from '../load/drivers';
import { summary } from '../load/stats';
import type { Result } from '../report/report';
import { feedPage, readerTokens, timing } from './shared';

const BUDGET_MS = 50;
const WARM_MS = 10_000;
const MEASURE_MS = 30_000;
const SATURATE_MS = 10_000;

export const feedLoad = async (context: Context, durationMs: number, thinkMs = 1000) => {
  const tokens = await readerTokens(context);
  return closedLoop({
    users: tokens.length,
    durationMs,
    thinkMs,
    run: async (user) => (await feedPage(context, tokens[user] ?? '')).ok,
  });
};

export const p01 = async (context: Context): Promise<Result> => {
  await feedLoad(context, WARM_MS);
  const samples = await feedLoad(context, MEASURE_MS);
  // Information only: what the same readers get with no pause between pages.
  const flatOut = await feedLoad(context, SATURATE_MS, 0);
  const { p50, p95 } = summary(samples.map((s) => s.ms));
  const failed = samples.filter((s) => !s.ok).length;
  return {
    id: '1',
    name: 'First feed page, 200 readers × 2,000 follows',
    p50,
    p95,
    budget: `p95 < ${BUDGET_MS} ms`,
    pass: p95 < BUDGET_MS && failed === 0,
    details: {
      ...timing('paced', samples),
      ...timing('no think time', flatOut),
      'no think time pages per second': Math.round(flatOut.length / (SATURATE_MS / 1000)),
    },
  };
};
