// Entry point of the thread that decodes and renders one photo (see run-in-thread.ts).
import { parentPort, workerData } from 'node:worker_threads';
import sharp from 'sharp';
import { restrictLoaders } from './domain/decode';
import { render, type Rendered } from './domain/render';

export type ThreadInput = {
  readonly file: Uint8Array;
  readonly maxPixels: number;
  readonly sharpThreads: number;
};

const main = async ({ file, maxPixels, sharpThreads }: ThreadInput): Promise<void> => {
  // The addon is loaded again in every thread, so the main thread's settings do not carry over.
  sharp.cache(false);
  sharp.concurrency(sharpThreads);
  restrictLoaders();
  // A decoder that throws means a broken file: retrying cannot repair it.
  const outcome = await render(
    Buffer.from(file.buffer, file.byteOffset, file.length),
    maxPixels,
  ).catch((): Rendered => ({ error: 'PHOTO_UNREADABLE' }));
  parentPort?.postMessage(outcome);
};

void main(workerData as ThreadInput);
