import type { Storage } from '@app/db';
import type { Response } from 'express';
import { pipeline } from 'node:stream/promises';
import type { Env } from '../../config/env.schema';

const PRESIGN_SEC = 60;
/** The internal nginx location that fetches from MinIO. */
export const ACCEL_PREFIX = '/_storage';

/**
 * Sends a stored file after the caller has passed the permission check. Behind nginx only a
 * header goes back and the proxy moves the bytes; without it they are piped through.
 */
export const sendObject = async (
  response: Response,
  { env, storage }: { readonly env: Env; readonly storage: Storage },
  key: string,
): Promise<void> => {
  if (env.MEDIA_ACCEL) {
    const url = new URL(await storage.presign(key, PRESIGN_SEC));
    response.setHeader('X-Accel-Redirect', `${ACCEL_PREFIX}${url.pathname}${url.search}`);
    response.end();
    return;
  }
  const [size, body] = await Promise.all([storage.size(key), storage.get(key)]);
  response.setHeader('Content-Length', size);
  await pipeline(body, response);
};
