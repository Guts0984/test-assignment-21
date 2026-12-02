import { createDb, createStorage } from '@app/db';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { parseArgs } from 'node:util';
import { tokenFactory } from './auth';
import { readEnv, type BenchEnv } from './config/env';
import type { Context } from './context';
import { assertData } from './data/assert-data';
import { generate } from './data/generate';
import { takeFailures } from './load/http';
import { pause } from './load/drivers';
import { p01 } from './processes/p01-feed-first';
import { p02 } from './processes/p02-feed-deep';
import { p03 } from './processes/p03-fanout';
import { p04 } from './processes/p04-hot-like';
import { p05 } from './processes/p05-like-notifications';
import { p06 } from './processes/p06-search';
import { p07 } from './processes/p07-photos';
import { p08 } from './processes/p08-export';
import { p09 } from './processes/p09-no-redis';
import { p10 } from './processes/p10-web';
import { exitCode, table, type Result } from './report/report';
import { settle } from './settle';
import { createStack, type Stack } from './stack';
import { coolDown, throttledMs } from './thermal';
import { planCpus } from './topology';

const PROCESSES = [p01, p02, p03, p04, p05, p06, p07, p08, p09, p10];

const log = (message: string) => process.stdout.write(`${message}\n`);

const { values: options } = parseArgs({
  options: {
    /** Comma-separated process numbers, e.g. --only 1,2. */
    only: { type: 'string' },
    /** Name of the results file in bench/results. */
    label: { type: 'string', default: 'latest' },
    /** Leave the stack running afterwards. */
    keep: { type: 'boolean', default: false },
    /** Reuse a kept stack and its data. */
    reuse: { type: 'boolean', default: false },
    pinned: { type: 'boolean', default: false },
  },
});

/** Asked inside the container: Docker Desktop's port accepts connections before the server does. */
const restartDatabase = async (stack: Stack, env: BenchEnv): Promise<void> => {
  const postgres = await stack.one('postgres');
  await stack.docker('restart', postgres);
  const ready = () =>
    stack
      .docker('exec', postgres, 'pg_isready', '-q', '-h', '127.0.0.1', '-U', env.POSTGRES_USER)
      .then(
        () => true,
        () => false,
      );
  const deadline = Date.now() + 30_000;
  while (!(await ready())) {
    if (Date.now() > deadline) throw new Error('the database did not come back');
    await pause(100);
  }
  await stack.docker('exec', postgres, 'sync');
};

const main = async (): Promise<number> => {
  const env = readEnv();
  const plan = planCpus(cpus().length, env.BENCH_CPUS);
  // Runs again on the remaining CPUs, so that load generation does not use the stack's.
  if (!options.pinned && plan.load !== undefined) {
    const again = spawnSync(
      'taskset',
      ['-c', plan.load, process.execPath, ...process.argv.slice(1), '--pinned'],
      { stdio: 'inherit' },
    );
    if (!again.error) return again.status ?? 1;
    log('taskset is not available: the load generator is not pinned');
  }
  const stack = createStack(env, plan);
  const machine = {
    cpu: cpus()[0]?.model ?? 'unknown',
    logicalCpus: plan.logical,
    memoryGb: Math.round(totalmem() / 2 ** 30),
    stackCpus: plan.stack,
    loadCpus: plan.load ?? plan.stack,
    note: plan.note,
  };
  log(`machine: ${JSON.stringify(machine)}`);
  if (!options.reuse) {
    await stack.down();
    log('building and starting the bench stack…');
    await stack.up();
  }
  const database = new URL('postgresql://127.0.0.1');
  database.username = env.POSTGRES_USER;
  database.password = env.POSTGRES_PASSWORD;
  database.port = String(stack.ports.postgres);
  database.pathname = env.POSTGRES_DB;
  const db = createDb({ connectionString: database.toString(), max: 8 });
  const context: Context = {
    env,
    port: env.BENCH_PORT,
    db,
    stack,
    storage: createStorage({
      endpoint: `http://127.0.0.1:${stack.ports.minio}`,
      bucket: env.MINIO_BUCKET,
      accessKey: env.MINIO_ROOT_USER,
      secretKey: env.MINIO_ROOT_PASSWORD,
    }),
    token: tokenFactory(env.JWT_ACCESS_SECRET),
    log,
  };
  try {
    let data: Record<string, number> | undefined;
    if (!options.reuse) {
      log('generating data…');
      const seconds = await generate(db, context.storage, () => restartDatabase(stack, env), log);
      data = await assertData(context, seconds);
    }
    const wanted = options.only?.split(',').map(Number);
    const results: Result[] = [];
    for (const [i, run] of PROCESSES.entries()) {
      if (wanted && !wanted.includes(i + 1)) continue;
      log(`process ${i + 1}…`);
      const measured = settle(context)
        .then(coolDown)
        .then(async () => {
          const before = throttledMs();
          takeFailures();
          const outcome = await run(context);
          const result = { ...outcome, details: { ...outcome.details, ...takeFailures() } };
          const after = throttledMs();
          if (before === undefined || after === undefined) return result;
          // A laptop that slows its CPU down makes a figure a lower bound, so it is recorded.
          const details = { ...result.details, 'CPU throttled by heat ms': after - before };
          return { ...result, details };
        });
      const result = await measured.catch((error: unknown): Result => ({
        id: String(i + 1),
        name: 'did not finish',
        p50: null,
        p95: null,
        budget: '—',
        pass: false,
        details: { error: error instanceof Error ? error.message : String(error) },
      }));
      results.push(result);
      log(JSON.stringify(result.details, null, 2));
      log(table([result]));
    }
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD']).toString().trim();
    mkdirSync('bench/results', { recursive: true });
    writeFileSync(
      `bench/results/${options.label}.json`,
      `${JSON.stringify(
        { label: options.label, date: new Date().toISOString(), commit, machine, data, results },
        null,
        2,
      )}\n`,
    );
    log(`\n${table(results)}\n`);
    return exitCode(results);
  } finally {
    await db.close();
    if (!options.keep && !options.reuse) await stack.down();
  }
};

main().then(
  (code) => {
    process.exit(code);
  },
  (error: unknown) => {
    log(error instanceof Error ? (error.stack ?? error.message) : String(error));
    process.exit(1);
  },
);
