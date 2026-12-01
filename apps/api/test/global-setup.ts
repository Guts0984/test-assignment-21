import { createScratchDatabase, createStorage } from '@app/db';
import { randomBytes } from 'node:crypto';
import type { TestProject } from 'vitest/node';
import { testEnvSource } from './attacker/env';

declare module 'vitest' {
  export interface ProvidedContext {
    database: { adminUrl: string; template: string };
  }
}

export default async function setup(project: TestProject) {
  // A template only: every application under test clones it into its own database, so that
  // the workers of one test never pick up the jobs of another.
  const adminUrl = testEnvSource()['DATABASE_URL'] ?? '';
  const database = await createScratchDatabase(
    adminUrl,
    `test_api_${randomBytes(6).toString('hex')}`,
  );
  project.provide('database', { adminUrl, template: database.name });
  const source = testEnvSource();
  await createStorage({
    endpoint: source['MINIO_ENDPOINT'] ?? '',
    bucket: source['MINIO_BUCKET'] ?? '',
    accessKey: source['MINIO_ROOT_USER'] ?? '',
    secretKey: source['MINIO_ROOT_PASSWORD'] ?? '',
  }).ensureBucket();
  return database.drop;
}
