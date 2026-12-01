import { DATA } from '../config';
import type { Context } from '../context';
import { pause } from '../load/drivers';
import { parse, send } from '../load/http';
import { round, summary } from '../load/stats';
import { restartWorker, watchWorkerMemory } from '../memory';
import type { Result } from '../report/report';
import { feedLoad } from './p01-feed-first';
import { drained, timing } from './shared';

const MEMORY_MB = 200;
const GROWTH = 0.2;
const WINDOW_MS = 30_000;

type Export = { status: string; sizeBytes: number | null };

/** Requests one export after another until told to stop; at least one finishes. */
const exportRepeatedly = async (context: Context, busy: { on: boolean }) => {
  const token = await context.token(DATA.exporter.id);
  const call = (method: string) =>
    send({ port: context.port, method, path: '/api/exports', token, timeoutMs: 30_000 });
  const times: number[] = [];
  let bytes = 0;
  do {
    const from = performance.now();
    if ((await call('POST')).status !== 202) throw new Error('export refused');
    for (;;) {
      await pause(200);
      const [latest] = parse<{ items: Export[] }>(await call('GET')).items;
      if (latest?.status === 'failed') throw new Error('export failed');
      if (latest?.status === 'ready') {
        bytes = latest.sizeBytes ?? 0;
        break;
      }
      if (performance.now() - from > 120_000) throw new Error('export took too long');
    }
    times.push(performance.now() - from);
  } while (busy.on);
  return { times, bytes };
};

export const p08 = async (context: Context): Promise<Result> => {
  await drained(context);
  await restartWorker(context.stack);
  await feedLoad(context, 5_000);
  const quiet = await feedLoad(context, WINDOW_MS);
  const memory = await watchWorkerMemory(context.stack);
  const busy = { on: true };
  const exporting = exportRepeatedly(context, busy);
  // Reported when awaited below; without this an early failure would end the whole run.
  exporting.catch(() => undefined);
  const during = await feedLoad(context, WINDOW_MS);
  busy.on = false;
  const { times, bytes } = await exporting;
  const peak = await memory.stop();
  const before = summary(quiet.map((s) => s.ms)).p95;
  const after = summary(during.map((s) => s.ms));
  const growth = (after.p95 - before) / before;
  const failed = [...quiet, ...during].filter((s) => !s.ok).length;
  return {
    id: '8',
    name: 'Export of 20,000 posts and 50,000 likes (feed p95 during it)',
    p50: after.p50,
    p95: after.p95,
    budget: 'worker < 200 MB; feed p95 grows ≤ 20 %',
    pass: peak < MEMORY_MB && growth <= GROWTH && failed === 0,
    details: {
      ...timing('feed alone', quiet),
      ...timing('feed during export', during),
      'feed p95 growth %': round(growth * 100),
      'worker peak MB': round(peak),
      exports: times.length,
      'export p50 ms': round(summary(times).p50),
      'archive bytes': bytes,
    },
  };
};
