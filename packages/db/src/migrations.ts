import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

const MIGRATIONS = join(__dirname, '..', 'prisma', 'migrations');

const statements = async (connectionString: string, list: readonly string[]) => {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    for (const statement of list) await client.query(statement);
  } finally {
    await client.end();
  }
};

const migrationSql = (): string[] =>
  readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((dir) => readFileSync(join(MIGRATIONS, dir, 'migration.sql'), 'utf8'));

const safeName = (name: string): string => {
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error(`Unsafe database name: ${name}`);
  return name;
};

/**
 * Creates a throwaway database for tests and the bench: with the real migrations applied, or
 * as a copy of `template`, which is much faster. Deployments use `prisma migrate deploy`.
 */
export const createScratchDatabase = async (adminUrl: string, name: string, template?: string) => {
  const url = new URL(adminUrl);
  url.pathname = `/${safeName(name)}`;
  const from = template === undefined ? '' : ` TEMPLATE ${safeName(template)}`;
  await statements(adminUrl, [`CREATE DATABASE ${name}${from}`]);
  if (template === undefined) await statements(url.toString(), migrationSql());
  return {
    name,
    url: url.toString(),
    drop: () => statements(adminUrl, [`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`]),
  } as const;
};
