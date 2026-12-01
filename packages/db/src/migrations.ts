import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

const MIGRATIONS = join(__dirname, '..', 'prisma', 'migrations');

/**
 * Creates a throwaway database with the real migrations applied, for tests and the bench.
 * Deployments use `prisma migrate deploy`.
 */
export const createScratchDatabase = async (adminUrl: string, name: string) => {
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error(`Unsafe database name: ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const run = async (connectionString: string, statements: readonly string[]) => {
    const client = new Client({ connectionString });
    await client.connect();
    try {
      for (const statement of statements) await client.query(statement);
    } finally {
      await client.end();
    }
  };
  await run(adminUrl, [`CREATE DATABASE ${name}`]);
  const files = readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((dir) => readFileSync(join(MIGRATIONS, dir, 'migration.sql'), 'utf8'));
  await run(url.toString(), files);
  return {
    url: url.toString(),
    drop: () => run(adminUrl, [`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`]),
  } as const;
};
