import { env } from '../config/env';
import { createDb } from '../pool';
import { seed } from './seed';

const main = async () => {
  if (!env.SEED_ENABLED) return;
  const db = createDb({ connectionString: env.DATABASE_URL, max: 2 });
  try {
    const outcome = await seed(db.pool, {
      password: env.SEED_PASSWORD,
      argon2: { memoryCost: env.ARGON2_MEMORY_KIB, timeCost: env.ARGON2_TIME },
      nowMs: Date.now(),
    });
    process.stdout.write(`seed: ${outcome}\n`);
  } finally {
    await db.close();
  }
};

void main();
