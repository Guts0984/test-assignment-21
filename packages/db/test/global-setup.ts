import { randomBytes } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import type { TestProject } from 'vitest/node';
import { createScratchDatabase } from '../src/migrations';
import { testAdminUrl } from './env';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup(project: TestProject) {
  loadEnvFile('../../.env');
  const database = await createScratchDatabase(
    testAdminUrl(),
    `test_db_${randomBytes(6).toString('hex')}`,
  );
  project.provide('databaseUrl', database.url);
  return database.drop;
}
