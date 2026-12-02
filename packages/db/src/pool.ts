import { PrismaPg } from '@prisma/adapter-pg';
import { Pool, type PoolClient } from 'pg';
import type { PrismaClient } from './generated/client';

export type PoolOptions = {
  readonly connectionString: string;
  readonly max: number;
  /** A statement running longer is cancelled, so that it cannot hold a connection for long. */
  readonly statementTimeoutMs?: number;
  /** Commits do not wait for the disk. Only for work that is repeated if its commit is lost. */
  readonly relaxedCommit?: boolean;
  /** Called once per SQL statement sent, by Prisma and raw queries alike. */
  readonly onQuery?: (sql: string) => void;
};

const observe = (client: PoolClient, onQuery: (sql: string) => void) => {
  const send = client.query.bind(client) as (...args: unknown[]) => unknown;
  const observed = (...args: unknown[]) => {
    const [first] = args;
    const text = typeof first === 'string' ? first : (first as { text?: string }).text;
    onQuery(text ?? '');
    return send(...args);
  };
  Object.assign(client, { query: observed });
};

const CONNECT_TIMEOUT_MS = 5_000;
/** Ends a transaction whose process has stopped in the middle: it may hold locks. */
const IDLE_IN_TRANSACTION_MS = 10_000;

export const createDb = ({
  connectionString,
  max,
  statementTimeoutMs,
  relaxedCommit = false,
  onQuery,
}: PoolOptions) => {
  const pool = new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_MS,
    ...(relaxedCommit ? { options: '-c synchronous_commit=off' } : {}),
    ...(statementTimeoutMs === undefined ? {} : { statement_timeout: statementTimeoutMs }),
  });
  // An idle connection dropped by the server must not crash the process; the pool replaces it.
  pool.on('error', () => {
    // Nothing to do: the next query gets a fresh connection or a real error.
  });
  if (onQuery) {
    pool.on('connect', (client) => {
      observe(client, onQuery);
    });
  }
  let prisma: PrismaClient | undefined;
  return {
    pool,
    /** Loaded on first use: it costs tens of megabytes that the worker does not need. */
    get prisma(): PrismaClient {
      prisma ??= openPrisma(pool);
      return prisma;
    },
    close: async () => {
      await prisma?.$disconnect();
      await pool.end();
    },
  } as const;
};

const openPrisma = (pool: Pool): PrismaClient => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- deliberately lazy
  const client = require('./generated/client') as typeof import('./generated/client');
  return new client.PrismaClient({
    adapter: new PrismaPg(pool, { disposeExternalPool: false }),
  });
};

export type Db = ReturnType<typeof createDb>;
