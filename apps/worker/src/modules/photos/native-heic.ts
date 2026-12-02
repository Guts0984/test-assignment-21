import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const TOOL = '/usr/bin/heif-convert';
const TIMEOUT_MS = 20_000;
const QUALITY = '92';

const run = promisify(execFile);

/** Installed in the worker image. Elsewhere the slower wasm decoder does the work. */
export const hasNativeHeic = existsSync(TOOL);

/**
 * Decodes in a process of its own, whose memory is gone when it ends. The result is already
 * upright. Throws for a file that cannot be decoded.
 */
export const heicToJpeg = async (file: Buffer): Promise<Buffer> => {
  const dir = await mkdtemp(join(tmpdir(), 'heic-'));
  try {
    const source = join(dir, 'in.heic');
    const target = join(dir, 'out.jpg');
    await writeFile(source, file);
    await run(TOOL, ['-q', QUALITY, source, target], {
      timeout: TIMEOUT_MS,
      killSignal: 'SIGKILL',
    });
    // A file with several pictures is written as out-1.jpg, out-2.jpg…
    return await readFile(existsSync(target) ? target : join(dir, 'out-1.jpg'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};
