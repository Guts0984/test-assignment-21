import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv as parseDotenv } from 'node:util';

/** The same `.env` that compose reads. */
export const testEnvSource = (): Record<string, string | undefined> =>
  parseDotenv(readFileSync(join(__dirname, '..', '..', '..', '..', '.env'), 'utf8'));
