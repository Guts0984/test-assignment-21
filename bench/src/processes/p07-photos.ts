import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { DATA } from '../config';
import type { Context } from '../context';
import { pause } from '../load/drivers';
import { parse, send } from '../load/http';
import { round, summary } from '../load/stats';
import { restartWorker, watchWorkerMemory } from '../memory';
import type { Result } from '../report/report';
import { coolDown } from '../thermal';
import { drained } from './shared';

const UPLOADS = 20;
const SIZE = 10 * 1024 * 1024;
const BUDGET_MS = 3_000;
const MEMORY_MB = 300;

/** A 4000 × 3000 camera-like JPEG of exactly 10 MB: detail enough to be expensive. */
const bigPhoto = async (): Promise<Buffer> => {
  const width = 4000;
  const height = 3000;
  const raw = Buffer.alloc(width * height * 3);
  const noise = randomBytes(1 << 20);
  for (let i = 0; i < raw.length; i += 1) {
    const x = (i / 3) % width;
    const y = i / 3 / width;
    raw[i] = ((x / 16 + y / 12 + (i % 3) * 60) % 200) + ((noise[i % noise.length] ?? 0) % 48);
  }
  for (let quality = 92; quality > 40; quality -= 3) {
    const jpeg = await sharp(raw, { raw: { width, height, channels: 3 } })
      .jpeg({ quality })
      .toBuffer();
    if (jpeg.length <= SIZE) {
      // Bytes after the end of the image are ignored, and bring the file to the limit.
      return Buffer.concat([jpeg, Buffer.alloc(SIZE - jpeg.length)]);
    }
  }
  throw new Error('could not fit the photo into 10 MB');
};

const uploadAndWait = async (context: Context, user: number, photo: Buffer) => {
  const token = await context.token(user);
  const from = performance.now();
  const reply = await send({
    port: context.port,
    method: 'POST',
    path: '/api/photos?purpose=post',
    token,
    raw: photo,
    timeoutMs: 60_000,
  });
  if (reply.status !== 202) {
    context.log(`  upload refused: ${reply.status} ${reply.body.toString().slice(0, 200)}`);
    return { ms: Infinity, acceptedMs: Infinity, ok: false };
  }
  const acceptedMs = performance.now() - from;
  const { id } = parse<{ id: string }>(reply);
  for (;;) {
    const state = await send({
      port: context.port,
      method: 'GET',
      path: `/api/photos/${id}`,
      token,
    });
    const status = state.status === 200 ? parse<{ status: string }>(state).status : 'error';
    if (status !== 'processing') {
      return { ms: performance.now() - from, acceptedMs, ok: status === 'ready' };
    }
    if (performance.now() - from > 60_000) return { ms: Infinity, acceptedMs, ok: false };
    await pause(50);
  }
};

export const p07 = async (context: Context): Promise<Result> => {
  await drained(context);
  const photo = await bigPhoto();
  await restartWorker(context.stack);
  // One upload first, so that the workers' code and connections are warm.
  await uploadAndWait(context, DATA.crowdFirst + 100, photo);
  // Making the test photo is heavy work of the load generator, on the same cooling.
  await coolDown();
  const memory = await watchWorkerMemory(context.stack);
  const runs = await Promise.all(
    Array.from({ length: UPLOADS }, (_, i) => uploadAndWait(context, DATA.crowdFirst + i, photo)),
  );
  const peak = await memory.stop();
  const { p50, p95, max } = summary(runs.map((r) => r.ms));
  const failed = runs.filter((r) => !r.ok).length;
  return {
    id: '7',
    name: '20 simultaneous 10 MB uploads → ready',
    p50,
    p95,
    budget: `ready < 3 s; worker peak < ${MEMORY_MB} MB`,
    pass: p95 < BUDGET_MS && peak < MEMORY_MB && failed === 0,
    details: {
      'file bytes': photo.length,
      uploads: runs.length,
      failed,
      'uploads accepted p50 ms': round(summary(runs.map((r) => r.acceptedMs)).p50),
      'uploads accepted max ms': round(summary(runs.map((r) => r.acceptedMs)).max),
      'slowest ready ms': round(max),
      'worker peak MB': round(peak),
    },
  };
};
