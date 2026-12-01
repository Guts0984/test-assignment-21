import { z } from 'zod';

/** Tests read the same .env as compose; only the database URL matters here. */
export const testAdminUrl = (): string =>
  // eslint-disable-next-line no-restricted-properties -- test harness, not application code
  z.url().parse(process.env['DATABASE_URL']);
