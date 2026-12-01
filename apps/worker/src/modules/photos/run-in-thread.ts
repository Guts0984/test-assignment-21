import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Rendered } from './domain/render';
import type { ThreadInput } from './thread';

// The compiled file next to this one: threads cannot run TypeScript, so this only works from dist.
const ENTRY = join(__dirname, 'thread.js');

/**
 * Decodes and renders in a thread of its own, so the event loop stays free while the
 * synchronous wasm decoder runs, and so everything it allocated (the wasm heap never shrinks)
 * is returned to the system when the thread ends. One thread per photo: starting one costs
 * a few ms, nothing next to the decode.
 *
 * A thread that dies without an answer rejects, so the job runner retries the photo.
 */
export const renderInThread = (input: ThreadInput): Promise<Rendered> =>
  new Promise((resolve, reject) => {
    // Own bytes, moved instead of copied: the caller's buffer may be a view into a pool.
    const file = Uint8Array.from(input.file);
    const worker = new Worker(ENTRY, {
      workerData: { ...input, file },
      transferList: [file.buffer],
      resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 4 },
    });
    let answer: Rendered | undefined;
    worker.once('message', (outcome: Rendered) => {
      answer = outcome;
      void worker.terminate();
    });
    worker.once('error', reject);
    // Only when the thread is gone is its memory free again, so the gate must wait for this.
    worker.once('exit', (code) => {
      if (answer) resolve(answer);
      else reject(new Error(`photo thread exited with code ${code} without a result`));
    });
  });
