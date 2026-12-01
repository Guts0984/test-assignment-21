import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from 'zod';

/** Tests read the same .env as compose; only the database URL matters here. */
export const testAdminUrl = (): string =>
  // eslint-disable-next-line no-restricted-properties -- test harness, not application code
  z.url().parse(process.env['DATABASE_URL']);

export const testStorageOptions = () => {
  const source = parseEnv(readFileSync('../../.env', 'utf8'));
  return {
    endpoint: z.url().parse(source['MINIO_ENDPOINT']),
    bucket: z.string().parse(source['MINIO_BUCKET']),
    accessKey: z.string().parse(source['MINIO_ROOT_USER']),
    secretKey: z.string().parse(source['MINIO_ROOT_PASSWORD']),
  };
};
