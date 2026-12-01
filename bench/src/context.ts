import type { Db, Storage } from '@app/db';
import type { BenchEnv } from './config/env';
import type { Stack } from './stack';

export type Context = {
  readonly env: BenchEnv;
  readonly port: number;
  readonly db: Db;
  readonly storage: Storage;
  readonly stack: Stack;
  /** An access token for any bench user, signed with the bench stack's secret. */
  readonly token: (userId: number) => Promise<string>;
  readonly log: (message: string) => void;
};
