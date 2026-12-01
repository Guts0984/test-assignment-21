import type { Context } from '../context';
import { pause, type Sample } from '../load/drivers';
import { round, summary } from '../load/stats';
import type { Result } from '../report/report';
import { feedPage, readerTokens, timing } from './shared';

const BUDGET_MS = 50;
const DEPTH = 50;
const THINK_MS = 1000;

export const p02 = async (context: Context): Promise<Result> => {
  const tokens = await readerTokens(context);
  const byDepth: Sample[][] = Array.from({ length: DEPTH }, () => []);
  let repeated = 0;
  await Promise.all(
    tokens.map(async (token) => {
      await pause(Math.random() * THINK_MS);
      const seen = new Set<string>();
      let cursor: string | undefined;
      for (let depth = 0; depth < DEPTH; depth += 1) {
        const from = performance.now();
        const { ok, body } = await feedPage(context, token, cursor);
        byDepth[depth]?.push({ ms: performance.now() - from, at: from, ok });
        for (const post of body?.items ?? []) {
          if (seen.has(post.id)) repeated += 1;
          seen.add(post.id);
        }
        cursor = body?.nextCursor ?? undefined;
        await pause(THINK_MS * (0.5 + Math.random()));
      }
    }),
  );
  const all = byDepth.flat();
  // "At any depth": the slowest tenth of the depths decides.
  const tenths = Array.from(
    { length: 10 },
    (_, i) => summary(byDepth.slice(i * 5, i * 5 + 5).flatMap((s) => s.map((x) => x.ms))).p95,
  );
  const worst = Math.max(...tenths);
  const failed = all.filter((s) => !s.ok).length;
  return {
    id: '2',
    name: 'Next pages, 50 deep',
    p50: summary(all.map((s) => s.ms)).p50,
    p95: worst,
    budget: `p95 < ${BUDGET_MS} ms at any depth`,
    pass: worst < BUDGET_MS && failed === 0 && repeated === 0,
    details: {
      ...timing('all depths', all),
      'posts repeated across pages': repeated,
      ...Object.fromEntries(
        tenths.map((p95, i) => [`pages ${i * 5 + 1}-${i * 5 + 5} p95 ms`, round(p95)]),
      ),
    },
  };
};
