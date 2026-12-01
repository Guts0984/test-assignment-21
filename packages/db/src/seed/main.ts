import { env } from '../config/env';
import { createDb } from '../pool';
import { createStorage } from '../storage';
import { seedPhotos } from './photos';
import { SEED_USER_COUNT, seedEmail } from './plan';
import { seed } from './seed';

const main = async () => {
  const storage = createStorage({
    endpoint: env.MINIO_ENDPOINT,
    bucket: env.MINIO_BUCKET,
    accessKey: env.MINIO_ROOT_USER,
    secretKey: env.MINIO_ROOT_PASSWORD,
  });
  await storage.ensureBucket();
  if (!env.SEED_ENABLED) return;
  const db = createDb({ connectionString: env.DATABASE_URL, max: 2 });
  try {
    const outcome = await seed(db.pool, {
      password: env.SEED_PASSWORD,
      argon2: { memoryCost: env.ARGON2_MEMORY_KIB, timeCost: env.ARGON2_TIME },
      nowMs: Date.now(),
    });
    const emails = Array.from({ length: SEED_USER_COUNT }, (_, i) => seedEmail(i));
    await seedPhotos(db.pool, storage, emails);
    process.stdout.write(`seed: ${outcome}\n`);
  } finally {
    await db.close();
  }
};

void main();
