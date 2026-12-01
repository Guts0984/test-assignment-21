import { createScratchDatabase } from '@app/db';
import { randomBytes } from 'node:crypto';
import type { TestProject } from 'vitest/node';
import { testEnvSource } from './attacker/env';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup(project: TestProject) {
  const database = await createScratchDatabase(
    testEnvSource()['DATABASE_URL'] ?? '',
    `test_api_${randomBytes(6).toString('hex')}`,
  );
  project.provide('databaseUrl', database.url);
  return database.drop;
}
