import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TestApp } from './app';
import { testEnvSource } from './env';

const WORKER_DIR = join(__dirname, '..', '..', '..', 'worker');

/** The node flags of the worker's start script, so memory is measured as deployed. */
const startFlags = (): string[] => {
  const { scripts } = JSON.parse(readFileSync(join(WORKER_DIR, 'package.json'), 'utf8')) as {
    scripts: { start: string };
  };
  return scripts.start.split(' ').slice(1);
};

/** Real worker processes, as compose runs them, sharing the application's database and Redis. */
export const workerFarm = (app: TestApp, overrides: Readonly<Record<string, string>> = {}) => {
  const running = new Set<ChildProcess>();
  let log = '';

  const start = async (): Promise<ChildProcess> => {
    // The environment below is the whole one the worker gets, so node is named by path.
    const child = spawn(process.execPath, startFlags(), {
      cwd: WORKER_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...testEnvSource(),
        NODE_ENV: 'test',
        DATABASE_URL: app.env.DATABASE_URL,
        REDIS_URL: app.env.REDIS_URL,
        REDIS_KEY_PREFIX: app.env.REDIS_KEY_PREFIX,
        OUTBOX_POLL_MS: '100',
        OUTBOX_REDISPATCH_MS: '500',
        OUTBOX_LEASE_SEC: '2',
        ...overrides,
      },
    });
    running.add(child);
    child.on('exit', () => running.delete(child));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`worker did not start:\n${log}`));
      }, 20_000);
      const watch = (chunk: Buffer) => {
        log += chunk.toString();
        if (log.includes('ready (test)')) {
          clearTimeout(timer);
          resolve();
        }
      };
      log = '';
      child.stdout.on('data', watch);
      child.stderr.on('data', watch);
      child.once('exit', (code) => {
        reject(new Error(`worker exited ${String(code)}:\n${log}`));
      });
    });
    return child;
  };

  const kill = async (child: ChildProcess, signal: NodeJS.Signals) => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const gone = new Promise((resolve) => child.once('exit', resolve));
    child.kill(signal);
    await gone;
  };

  return {
    start,
    /** No chance to clean up, like the machine losing power. */
    kill9: (child: ChildProcess) => kill(child, 'SIGKILL'),
    stopAll: () => Promise.all([...running].map((child) => kill(child, 'SIGTERM'))),
  };
};
